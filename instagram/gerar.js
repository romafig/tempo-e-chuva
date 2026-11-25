// Gera as imagens do Instagram (@tempoechuva) com os alertas severos de chuva e granizo do dia nas capitais.
//
//   node instagram/gerar.js            gera o post de hoje (se já foi gerado hoje, não faz nada)
//   node instagram/gerar.js --forcar   refaz o post de hoje
//   node instagram/gerar.js --data 2026-11-26   gera para outro dia (com os avisos já publicados pelo INMET)
//
// Regras:
// - Só avisos de chuva do INMET (Tempestade, Chuvas Intensas, Acumulado de Chuva, granizo) com nível Perigo
//   ou Grande Perigo (laranja/vermelho). Perigo Potencial (amarelo) fica de fora.
// - Só as 27 capitais. Um card por capital (o aviso mais grave do dia), mais a capa. Máximo 10 imagens (carrossel).
// - Sem duplicação: cada par aviso + capital + nível entra uma vez só (instagram/publicados.json). Um aviso de
//   vários dias aparece no primeiro dia; se o INMET subir o nível, vira post novo.
// - Dados sempre ao vivo da API do INMET; se ela falhar, usa o atual.json do coletor se tiver menos de 3 h.
//
// Saída: instagram/posts/AAAA-MM-DD/01-capa.png, 02-<capital>.png..., legenda.txt
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('../server/lugares');

const DIR = __dirname;
const ROOT = path.dirname(DIR);
const POSTS = path.join(DIR, 'posts');
const REG = path.join(DIR, 'publicados.json');
const LOG = path.join(DIR, 'gerar.log');
const API = 'https://apiprevmet3.inmet.gov.br/avisos/ativos';
const MAX_CARDS = 9;

const CAPITAL = { ro: '1100205', ac: '1200401', am: '1302603', rr: '1400100', pa: '1501402', ap: '1600303', to: '1721000', ma: '2111300', pi: '2211001', ce: '2304400',
  rn: '2408102', pb: '2507507', pe: '2611606', al: '2704302', se: '2800308', ba: '2927408', mg: '3106200', es: '3205309', rj: '3304557', sp: '3550308',
  pr: '4106902', sc: '4205407', rs: '4314902', ms: '5002704', mt: '5103403', go: '5208707', df: '5300108' };
const COR = { 2: { bg: '#F07A1F', fg: '#1F1000', nome: 'Perigo', acao: 'Prepare-se' }, 3: { bg: '#D32F2F', fg: '#FFFFFF', nome: 'Grande Perigo', acao: 'Proteja-se' } };
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const args = process.argv.slice(2);
const FORCAR = args.includes('--forcar');
const iData = args.indexOf('--data');

function log(...m) {
  const linha = new Date().toISOString() + ' ' + m.join(' ');
  console.log(linha);
  try { fs.appendFileSync(LOG, linha + '\n'); } catch (e) { /* sem log em disco */ }
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pad = (n) => String(n).padStart(2, '0');

// dia em Brasília: [início, fim) em ms UTC
function diaBR(iso) {
  let y, mo, d;
  if (iso) { [y, mo, d] = iso.split('-').map(Number); mo -= 1; } else { const p = L.brt(Date.now()); y = p.y; mo = p.mo; d = p.d; }
  const t0 = Date.UTC(y, mo, d, 3, 0);
  return { t0, t1: t0 + 86400000, iso: y + '-' + pad(mo + 1) + '-' + pad(d), y, mo, d, wd: new Date(Date.UTC(y, mo, d)).getUTCDay() };
}

async function buscarAvisos() {
  try {
    const r = await fetch(API, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(40000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!Array.isArray(j.hoje)) throw new Error('resposta sem "hoje"');
    return { j, fonte: 'API do INMET', em: new Date().toISOString() };
  } catch (e) {
    log('API do INMET falhou (' + e.message + '), tentando o atual.json do coletor');
    const f = path.join(ROOT, 'data', 'avisos', 'atual.json');
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    const em = j.coletadoEm || fs.statSync(f).mtime.toISOString();
    if (Date.now() - Date.parse(em) > 3 * 3600000) throw new Error('atual.json velho demais (' + em + '); sem dados reais recentes, nada gerado');
    return { j, fonte: 'coletor (' + em + ')', em };
  }
}

// números do texto de riscos do INMET
function medidas(a) {
  const t = a.riscos || '';
  let chuva = null, vento = null;
  let m = /entre (\d+) e (\d+) mm\/h/i.exec(t); if (m) chuva = m[1] + '–' + m[2] + ' mm/h';
  if (!chuva && (m = /superior a (\d+) mm\/h/i.exec(t))) chuva = 'acima de ' + m[1] + ' mm/h';
  if (!chuva && (m = /(\d+) e (\d+) mm\/dia/i.exec(t))) chuva = m[1] + '–' + m[2] + ' mm/dia';
  if (!chuva && (m = /superior a (\d+) mm\/dia/i.exec(t))) chuva = 'acima de ' + m[1] + ' mm/dia';
  if ((m = /\((\d+)\s*-\s*(\d+) km\/h\)/i.exec(t))) vento = m[1] + '–' + m[2] + ' km/h';
  else if ((m = /superior(?:es)? a (\d+) km\/h/i.exec(t))) vento = 'acima de ' + m[1] + ' km/h';
  return { chuva, vento, granizo: /granizo/i.test(t + ' ' + a.tipo) };
}
function titulo(a) {
  const g = medidas(a).granizo;
  if (/tempestade/i.test(a.tipo)) return g ? 'Tempestade com granizo' : 'Tempestade';
  if (/acumulado/i.test(a.tipo)) return 'Acumulado de chuva';
  if (/granizo/i.test(a.tipo)) return 'Granizo';
  return g ? 'Chuva forte e granizo' : 'Chuva forte';
}
// instruções do INMET encurtadas para o card
function dicas(a) {
  return a.instrucoes
    .filter((s) => !/defesa civil|corpo de bombeiros/i.test(s))
    .map((s) => s.replace(/^Em caso de [^:]+:\s*\(?/i, '').replace(/\)\s*\.?\s*$/, '').replace(/\s*\.\s*$/, '').trim())
    .flatMap((s) => s.split(/\s+e (?=não )/i))
    .map((s) => s.replace(/,?\s*pois .*$/i, '').replace(/ve[ií]culos próximos a/i, 'perto de').trim())
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .filter(Boolean).slice(0, 4);
}
function periodo(a, dia) {
  const hm = (ms) => { const p = L.brt(ms); return pad(p.h) + 'h' + (p.mi ? pad(p.mi) : ''); };
  const dd = (ms) => { const p = L.brt(ms); return pad(p.d) + '/' + pad(p.mo + 1); };
  const ini = a.t0 <= dia.t0 ? 'desde 0h' : 'a partir das ' + hm(a.t0);
  const fim = a.t1 >= dia.t1 - 60000 && a.t1 <= dia.t1 + 60000 ? 'até o fim do dia' : a.t1 > dia.t1 ? 'até ' + dd(a.t1) + ', ' + hm(a.t1) : 'até ' + hm(a.t1);
  if (ini === 'desde 0h' && fim === 'até o fim do dia') return 'Hoje, o dia todo';
  return 'Hoje, ' + ini + ' ' + fim;
}

/* ---------- desenho ---------- */

const GOTA = (s, w) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M12 2.5S5.4 9.9 5.4 14.6a6.6 6.6 0 0 0 13.2 0C18.6 9.9 12 2.5 12 2.5z" stroke="#fff" stroke-width="' + w + '"/>' +
  '<path d="M12 14.6v-3.4" stroke="#fff" stroke-width="' + w + '"/><path d="M12 14.6l2.9 1.7" stroke="#38BDF8" stroke-width="' + w + '"/>' +
  '<circle cx="12" cy="14.6" r="1.15" fill="#fff"/></svg>';
// ícones no mesmo traço da logo (linha única, pontas redondas, detalhe azul)
function icone(a, s) {
  const g = medidas(a).granizo, temp = /tempestade/i.test(a.tipo);
  const nuvem = '<path d="M5.2 15.6A5.6 5.6 0 1 1 15.3 8.6h1.3a3.9 3.9 0 0 1 1.2 7.6" stroke="#fff"/>';
  let det = '';
  if (temp) det += '<path d="M12.6 11.5 10 16h3.6L11 20.5" stroke="#38BDF8"/>';
  if (g) det += '<circle cx="6.6" cy="19.2" r=".9" fill="#fff" stroke="none"/><circle cx="16.4" cy="19.2" r=".9" fill="#fff" stroke="none"/><circle cx="8.4" cy="22.2" r=".9" fill="#fff" stroke="none"/><circle cx="14.6" cy="22.2" r=".9" fill="#fff" stroke="none"/>';
  if (!temp) det += '<path d="M8 16.5 7 20M12 16.5 11 20M16 16.5 15 20" stroke="' + (g ? '#fff' : '#38BDF8') + '"/>';
  return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + nuvem + det + '</svg>';
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&display=block');
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1350px;background:#000;color:#fff;font-family:Archivo,Inter,Arial,sans-serif;overflow:hidden}
.pg{position:relative;width:1080px;height:1350px;padding:72px 80px 64px;display:flex;flex-direction:column}
.grade{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:60px 60px;-webkit-mask-image:radial-gradient(ellipse at 80% 20%,#000 0,transparent 70%)}
.halo{position:absolute;right:-360px;top:-380px;width:1100px;height:1100px;border-radius:50%;opacity:.42}
.top{position:relative;display:flex;align-items:center;justify-content:space-between}
.marca{display:flex;align-items:center;gap:14px;font-size:34px;font-weight:800;letter-spacing:-.5px}
.marca i{font-style:normal;font-weight:500;opacity:.55}
.data{font-size:24px;font-weight:600;letter-spacing:3px;text-transform:uppercase;opacity:.6}
.nivel{display:inline-flex;align-items:center;gap:14px;align-self:flex-start;padding:14px 26px 14px 20px;border-radius:999px;font-size:28px;font-weight:800;letter-spacing:2px;text-transform:uppercase}
.nivel b{width:16px;height:16px;border-radius:50%;background:currentColor}
.nivel span{font-weight:500;letter-spacing:0;text-transform:none;opacity:.8}
.rot{font-size:26px;font-weight:600;letter-spacing:4px;text-transform:uppercase;color:#38BDF8}
.rodape{position:relative;margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;padding-top:28px;border-top:1px solid rgba(255,255,255,.14);font-size:24px;color:rgba(255,255,255,.6)}
.rodape b{color:#fff;font-weight:700}
`;

function pagina(corpo, cor) {
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>' + CSS + '</style></head><body><div class="pg">' +
    '<div class="grade"></div><div class="halo" style="background:radial-gradient(circle,' + cor + ' 0,' + cor + '66 22%,transparent 62%)"></div>' + corpo + '</div></body></html>';
}
function topo(dia) {
  return '<div class="top"><div class="marca">' + GOTA(52, 2) + '<div>Tempo <i>e</i> Chuva</div></div><div class="data">' + pad(dia.d) + '.' + pad(dia.mo + 1) + '.' + dia.y + '</div></div>';
}
const rodape = '<div class="rodape"><div>Fonte: <b>INMET</b> · Defesa Civil <b>199</b> · Bombeiros <b>193</b></div><div><b>@tempoechuva</b></div></div>';

function card(item, dia) {
  const a = item.a, c = COR[a.lv], m = medidas(a), cap = item.cap;
  const dados = [m.chuva && ['Chuva', m.chuva], m.vento && ['Vento', m.vento], m.granizo && ['Granizo', 'possível']].filter(Boolean);
  const nomeTam = cap.nome.length > 14 ? 92 : cap.nome.length > 10 ? 112 : 132;
  const corpo = topo(dia) +
    '<div style="position:relative;margin-top:84px;display:flex;justify-content:space-between;align-items:flex-start">' +
      '<div class="nivel" style="background:' + c.bg + ';color:' + c.fg + '"><b></b>' + c.nome + ' <span>· ' + c.acao + '</span></div>' +
      '<div style="margin-top:-30px;margin-right:-14px">' + icone(a, 190) + '</div></div>' +
    '<div class="rot" style="position:relative;margin-top:18px">Alerta · ' + esc(titulo(a)) + '</div>' +
    '<div style="position:relative;margin-top:14px;font-size:' + nomeTam + 'px;line-height:.95;font-weight:900;letter-spacing:-3px">' + esc(cap.nome) +
      '<span style="font-weight:500;opacity:.4;letter-spacing:-1px"> ' + cap.sigla + '</span></div>' +
    '<div style="position:relative;margin-top:26px;font-size:34px;font-weight:500;opacity:.85">' + esc(periodo(a, dia)) + '</div>' +
    '<div style="position:relative;margin-top:48px;display:grid;grid-template-columns:repeat(' + Math.max(dados.length, 1) + ',1fr);gap:16px">' +
      dados.map((d) => '<div style="border:1px solid rgba(255,255,255,.16);border-radius:22px;padding:24px 26px;background:rgba(255,255,255,.03)">' +
        '<div style="font-size:21px;letter-spacing:3px;text-transform:uppercase;opacity:.55;font-weight:600">' + d[0] + '</div>' +
        '<div style="margin-top:10px;white-space:nowrap;font-size:' + (dados.some((x) => x[1].length > 9) ? 34 : 40) + 'px;font-weight:800;letter-spacing:-1px">' + esc(d[1]) + '</div></div>').join('') +
    '</div>' +
    '<div style="position:relative;margin-top:44px">' +
      '<div style="font-size:22px;letter-spacing:3px;text-transform:uppercase;opacity:.55;font-weight:600;margin-bottom:16px">O que fazer</div>' +
      dicas(a).map((t) => '<div style="display:flex;gap:18px;margin-top:14px;font-size:27px;line-height:1.3;font-weight:500;color:rgba(255,255,255,.9)">' +
        '<div style="flex:0 0 10px;height:10px;margin-top:13px;border-radius:50%;background:#38BDF8"></div>' +
        '<div style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(t) + '</div></div>').join('') +
    '</div>' + rodape;
  return pagina(corpo, c.bg);
}

function capa(itens, dia) {
  const pior = Math.max(...itens.map((i) => i.a.lv));
  const c = COR[pior];
  const granizo = itens.some((i) => medidas(i.a).granizo);
  const temp = itens.some((i) => /tempestade/i.test(i.a.tipo));
  const manchete = granizo ? 'Tempestade e granizo' : temp ? 'Tempestade' : 'Chuva forte';
  const base = itens.find((i) => i.a.lv === pior).a;
  const n = itens.length;
  const lista = itens.slice(0, MAX_CARDS);
  const corpo = topo(dia) +
    '<div style="position:relative;margin-top:70px;display:flex;justify-content:space-between;align-items:flex-start">' +
      '<div class="nivel" style="background:' + c.bg + ';color:' + c.fg + '"><b></b>Alerta ' + c.nome + '</div>' +
      '<div style="margin-top:-24px;margin-right:-14px">' + icone(Object.assign({}, base, { tipo: temp ? 'Tempestade' : base.tipo, riscos: granizo ? 'granizo' : '' }), 220) + '</div></div>' +
    '<div class="rot" style="position:relative;margin-top:-6px">' + SEMANA[dia.wd] + ', ' + dia.d + ' de ' + MES[dia.mo] + '</div>' +
    '<div style="position:relative;margin-top:16px;font-size:' + (manchete.length > 16 ? 104 : 124) + 'px;line-height:.92;font-weight:900;letter-spacing:-4px">' + manchete + '</div>' +
    '<div style="position:relative;margin-top:22px;font-size:36px;font-weight:500;opacity:.8">' + (n === 1 ? 'Alerta para 1 capital hoje' : 'Alerta para ' + n + ' capitais hoje') + '</div>' +
    '<div style="position:relative;margin-top:46px;display:grid;grid-template-columns:' + (lista.length > 4 ? '1fr 1fr' : '1fr') + ';gap:14px 18px">' +
      lista.map((i) => '<div style="display:flex;align-items:center;gap:18px;border:1px solid rgba(255,255,255,.16);border-radius:20px;padding:' + (lista.length > 4 ? '20px 22px' : '24px 28px') + ';background:rgba(255,255,255,.03)">' +
        '<div style="flex:0 0 18px;height:18px;border-radius:50%;background:' + COR[i.a.lv].bg + '"></div>' +
        '<div style="flex:1;font-size:' + (lista.length > 4 ? 30 : 38) + 'px;font-weight:800;letter-spacing:-.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(i.cap.nome) + ' <span style="font-weight:500;opacity:.45">' + i.cap.sigla + '</span></div>' +
        (lista.length > 4 ? '' : '<div style="font-size:24px;opacity:.6;font-weight:500">' + esc(titulo(i.a)) + '</div>') + '</div>').join('') +
    '</div>' +
    (n > lista.length ? '<div style="position:relative;margin-top:16px;font-size:24px;opacity:.6">+ ' + (n - lista.length) + ' capitais na legenda</div>' : '') +
    '<div style="position:relative;margin-top:34px;font-size:26px;opacity:.6;font-weight:500">Arraste para ver cada capital →</div>' + rodape;
  return pagina(corpo, c.bg);
}

function navegador() {
  const c = [
    process.env.NAVEGADOR,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  const f = c.find((p) => fs.existsSync(p));
  if (!f) throw new Error('Edge/Chrome não encontrado (defina NAVEGADOR)');
  return f;
}
function foto(html, png, perfil) {
  const tmp = path.join(os.tmpdir(), 'tec-insta-' + process.pid + '-' + path.basename(png, '.png') + '.html');
  fs.writeFileSync(tmp, html);
  try { fs.unlinkSync(png); } catch (e) { /* não existia */ }
  execFileSync(navegador(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + perfil, '--force-device-scale-factor=1', '--window-size=1080,1350', '--virtual-time-budget=10000',
    '--screenshot=' + png, 'file:///' + tmp.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 90000 });
  fs.unlinkSync(tmp);
  if (!fs.existsSync(png)) throw new Error('o navegador não gerou ' + png);
}

function legenda(itens, dia) {
  const pior = Math.max(...itens.map((i) => i.a.lv));
  const granizo = itens.some((i) => medidas(i.a).granizo);
  const tags = new Set(['#alerta', '#chuva', '#tempestade', '#inmet', '#previsaodotempo', '#tempoechuva']);
  if (granizo) tags.add('#granizo');
  itens.forEach((i) => tags.add('#' + L.slug(i.cap.nome).replace(/-/g, '')));
  const linhas = itens.map((i) => {
    const m = medidas(i.a);
    return (i.a.lv === 3 ? '🔴' : '🟠') + ' ' + i.cap.nome + ' (' + i.cap.sigla + '): ' + titulo(i.a).toLowerCase() + ', ' + COR[i.a.lv].nome +
      '. ' + periodo(i.a, dia) + '.' + (m.chuva ? ' Chuva ' + m.chuva + (m.vento ? ', vento ' + m.vento : '') + '.' : '');
  });
  return (pior === 3 ? '🔴' : '🟠') + ' ALERTA ' + (granizo ? 'DE TEMPESTADE E GRANIZO' : 'DE CHUVA FORTE') + ' NAS CAPITAIS — ' + pad(dia.d) + '/' + pad(dia.mo + 1) + '\n\n' +
    linhas.join('\n') + '\n\n' +
    'O que fazer: não se abrigue debaixo de árvores, não estacione perto de torres e placas, evite áreas alagadas e, se possível, desligue aparelhos da tomada.\n\n' +
    'Emergência: Defesa Civil 199 · Bombeiros 193\n' +
    'Fonte: avisos oficiais do INMET. Acompanhe ao vivo, cidade por cidade e bairro por bairro, no Tempo e Chuva (link na bio).\n\n' +
    [...tags].join(' ') + '\n';
}

async function main() {
  const dia = diaBR(iData >= 0 ? args[iData + 1] : null);
  const pasta = path.join(POSTS, dia.iso);
  const pronto = path.join(pasta, 'pronto.json');
  if (fs.existsSync(pronto) && !FORCAR) { log(dia.iso + ': já gerado, nada a fazer'); return; }

  const { j, fonte } = await buscarAvisos();
  const lista = L.lerAvisos(j).filter((a) => a.lv >= 2 && a.t0 < dia.t1 && a.t1 > dia.t0);
  let reg = {};
  try { reg = JSON.parse(fs.readFileSync(REG, 'utf8')); } catch (e) { /* primeiro uso */ }
  const G = L.lugares();

  const itens = [];
  Object.keys(CAPITAL).forEach((uf) => {
    const cap = G.byId[CAPITAL[uf]];
    if (!cap) return;
    const meus = lista.filter((a) => a.idSet.has(cap.id)).sort((x, y) => y.lv - x.lv || /tempestade|granizo/i.test(y.tipo) - /tempestade|granizo/i.test(x.tipo) || x.t0 - y.t0);
    // já postado (em outro dia) com o mesmo aviso e nível? então não repete
    const novos = meus.filter((a) => { const k = a.aviso + ':' + cap.id + ':' + a.lv; return !reg[k] || reg[k] === dia.iso; });
    if (novos.length) itens.push({ cap, a: novos[0], chaves: novos.map((a) => a.aviso + ':' + cap.id + ':' + a.lv) });
  });
  // mais graves primeiro; empate: granizo/tempestade, depois população aproximada pela ordem de capital grande
  const GRANDES = ['3550308', '3304557', '3106200', '5300108', '2927408', '2304400', '4106902', '1302603', '2611606', '4314902'];
  const rank = (id) => { const i = GRANDES.indexOf(id); return i < 0 ? 99 : i; };
  itens.sort((x, y) => y.a.lv - x.a.lv || medidas(y.a).granizo - medidas(x.a).granizo || rank(x.cap.id) - rank(y.cap.id) || x.cap.nome.localeCompare(y.cap.nome, 'pt-BR'));

  fs.mkdirSync(pasta, { recursive: true });
  fs.readdirSync(pasta).filter((f) => /\.(png|txt|json)$/.test(f)).forEach((f) => fs.unlinkSync(path.join(pasta, f)));
  if (!itens.length) {
    fs.writeFileSync(path.join(pasta, 'SEM-ALERTAS.txt'), 'Nenhum alerta novo de Perigo ou Grande Perigo (chuva, tempestade ou granizo) nas capitais em ' + dia.iso + '.\nFonte: ' + fonte + '\n');
    fs.writeFileSync(pronto, JSON.stringify({ geradoEm: new Date().toISOString(), fonte, imagens: [] }, null, 2));
    log(dia.iso + ': sem alertas severos novos nas capitais (' + fonte + ')');
    return;
  }

  const perfil = path.join(os.tmpdir(), 'tec-insta-perfil');
  const imagens = [];
  foto(capa(itens, dia), path.join(pasta, '01-capa.png'), perfil); imagens.push('01-capa.png');
  itens.slice(0, MAX_CARDS).forEach((it, k) => {
    const nome = pad(k + 2) + '-' + L.slug(it.cap.nome) + '.png';
    foto(card(it, dia), path.join(pasta, nome), perfil); imagens.push(nome);
  });
  fs.writeFileSync(path.join(pasta, 'legenda.txt'), legenda(itens, dia));

  itens.forEach((it) => it.chaves.forEach((k) => { reg[k] = reg[k] || dia.iso; }));
  // limpa registros com mais de 30 dias
  const lim = new Date(dia.t0 - 30 * 86400000).toISOString().slice(0, 10);
  Object.keys(reg).forEach((k) => { if (reg[k] < lim) delete reg[k]; });
  fs.writeFileSync(REG, JSON.stringify(reg, null, 1));
  fs.writeFileSync(pronto, JSON.stringify({ geradoEm: new Date().toISOString(), fonte, imagens,
    capitais: itens.map((i) => ({ capital: i.cap.nome, uf: i.cap.sigla, aviso: i.a.aviso, tipo: i.a.tipo, nivel: COR[i.a.lv].nome })) }, null, 2));
  log(dia.iso + ': ' + imagens.length + ' imagens (' + itens.map((i) => i.cap.nome).join(', ') + ') — ' + fonte);
}

main().catch((e) => { log('ERRO: ' + (e && e.stack || e)); process.exit(1); });
