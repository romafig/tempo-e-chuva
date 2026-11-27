// Gera as imagens do Instagram (@tempoechuva) com os alertas severos do dia nas capitais: chuva e granizo (pasta do dia)
// e onda de calor / baixa umidade (subpasta calor/, com arte própria: termômetro, sol e destaque laranja).
//
//   node instagram/gerar.js            gera o post de hoje (se já foi gerado hoje, não faz nada)
//   node instagram/gerar.js --forcar   refaz o post de hoje
//   node instagram/gerar.js --data 2026-11-26   gera para outro dia (com os avisos já publicados pelo INMET)
//   node instagram/gerar.js --previa PASTA --avisos teste.json   só para conferir o desenho (nada é marcado como publicado)
//
// Regras:
// - Avisos do INMET de chuva (Tempestade, Chuvas Intensas, Acumulado de Chuva, granizo) e de calor/tempo seco
//   (Onda de Calor, Baixa Umidade) com nível Perigo
//   ou Grande Perigo (laranja/vermelho). Perigo Potencial (amarelo) fica de fora.
// - Só as 27 capitais. Um card por capital (o aviso mais grave do dia), mais a capa. Máximo 10 imagens (carrossel).
// - Sem duplicação: cada par aviso + capital + nível entra uma vez só (instagram/publicados.json). Um aviso de
//   vários dias aparece no primeiro dia; se o INMET subir o nível, vira post novo.
// - Dados sempre ao vivo da API do INMET; se ela falhar, usa o atual.json do coletor se tiver menos de 3 h.
//
// - Carrossel por estado: chuva a partir de Perigo (--nivel-estado); calor/tempo seco só com Grande Perigo.
//
// Saída: instagram/posts/AAAA-MM-DD/01-capa.png, 02-<capital>.png..., legenda.txt (e o mesmo em calor/ quando houver)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('../server/lugares');
const SITE = 'tempoechuva.com.br';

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
const COR_NOME = { 2: 'laranja', 3: 'vermelho' };
// grupos de post: chuva (pasta do dia) e calor/tempo seco (subpasta calor/). Cada um com cor de destaque, textos e hashtags.
const GRUPOS = {
  chuva: { k: 'chuva', sub: '', filtro: (a) => a.chuva, acento: '#0EA5E9', rot: '#0284C7', faixa: '#7DD3FC', emoji: '🌧️',
    tags: ['#alerta', '#chuva', '#tempestade', '#inmet', '#previsaodotempo', '#tempoechuva'],
    manchete: (itens) => itens.some((i) => medidas(i.a).granizo) ? 'Tempestade e granizo' : itens.some((i) => /tempestade/i.test(i.a.tipo)) ? 'Tempestade' : 'Chuva forte',
    cabeca: (itens) => itens.some((i) => medidas(i.a).granizo) ? 'DE TEMPESTADE E GRANIZO' : 'DE CHUVA FORTE',
    fazer: 'não se abrigue debaixo de árvores, não estacione perto de torres e placas, evite áreas alagadas e, se possível, desligue aparelhos da tomada.',
    fazerEstado: 'fique longe de árvores, torres e placas, evite rios e áreas alagadas, não atravesse ruas alagadas e desligue aparelhos da tomada.',
    vazio: 'chuva, tempestade ou granizo' },
  calor: { k: 'calor', sub: 'calor', filtro: (a) => /calor|umidade/i.test(a.tipo), acento: '#EA580C', rot: '#C2410C', faixa: '#FDBA74', emoji: '🌡️',
    tags: ['#alerta', '#calor', '#ondadecalor', '#temposeco', '#baixaumidade', '#inmet', '#previsaodotempo', '#tempoechuva'],
    manchete: (itens) => { const c = itens.some((i) => /calor/i.test(i.a.tipo)), s = itens.some((i) => /umidade/i.test(i.a.tipo)); return c && s ? 'Calor e tempo seco' : c ? 'Onda de calor' : 'Tempo seco'; },
    cabeca: (itens) => { const c = itens.some((i) => /calor/i.test(i.a.tipo)), s = itens.some((i) => /umidade/i.test(i.a.tipo)); return c && s ? 'DE CALOR E TEMPO SECO' : c ? 'DE ONDA DE CALOR' : 'DE TEMPO SECO'; },
    fazer: 'beba água ao longo do dia, evite sol e esforço físico entre 10h e 16h, cuide de crianças, idosos e animais, umidifique o ambiente e não faça queimadas.',
    fazerEstado: 'beba água ao longo do dia, evite sol e esforço físico entre 10h e 16h, cuide de crianças, idosos e animais, umidifique o ambiente e não faça queimadas.',
    vazio: 'onda de calor ou baixa umidade' }
};
let GR = GRUPOS.chuva;
const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const args = process.argv.slice(2);
const FORCAR = args.includes('--forcar');
const iData = args.indexOf('--data');
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
// --previa PASTA: gera só para olhar, em outra pasta, sem marcar nada como publicado
const PREVIA = arg('--previa');
// nível mínimo para o post por estado (2 = Perigo/laranja e Grande Perigo/vermelho, padrão; 3 = só vermelho). Textos e cores seguem o nível real de cada aviso.
const NIVEL_ESTADO = Number(arg('--nivel-estado')) || 2;
const MAX_CIDADES = 8;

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
  // --avisos ARQ (só junto com --previa): testa o desenho com um JSON no formato da API, sem publicar nada
  if (PREVIA && arg('--avisos')) return { j: JSON.parse(fs.readFileSync(arg('--avisos'), 'utf8')), fonte: 'arquivo de teste ' + path.basename(arg('--avisos')), em: new Date().toISOString() };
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
  // calor e tempo seco (textos do INMET: "Temperatura 5ºC acima da média por período de 3 a 5 dias", "Umidade relativa do ar variando entre 20% e 12%")
  let temp = null, dur = null, umid = null;
  if ((m = /(\d+)\s*[º°o]?\s*C acima da m[ée]dia/i.exec(t))) temp = '+' + m[1] + ' °C';
  if ((m = /per[ií]odo de (\d+) a (\d+) dias/i.exec(t))) dur = m[1] + ' a ' + m[2] + ' dias';
  else if ((m = /per[ií]odo (?:maior|superior) (?:que|a) (\d+) dias/i.exec(t))) dur = 'mais de ' + m[1] + ' dias';
  if ((m = /entre (\d+)\s*% e (\d+)\s*%/i.exec(t))) umid = Math.min(m[1], m[2]) + '–' + Math.max(m[1], m[2]) + '%';
  else if ((m = /abaixo de (\d+)\s*%/i.exec(t))) umid = 'abaixo de ' + m[1] + '%';
  return { chuva, vento, granizo: /granizo/i.test(t + ' ' + a.tipo), temp, dur, umid };
}
// números que entram nos quadrinhos do card
function dadosCard(a) {
  const m = medidas(a);
  if (GR.k === 'calor') return [m.temp && ['Acima da média', m.temp], m.dur && ['Duração', m.dur], m.umid && ['Umidade do ar', m.umid]].filter(Boolean);
  return [m.chuva && ['Chuva', m.chuva], m.vento && ['Vento', m.vento], m.granizo && ['Granizo', 'possível']].filter(Boolean);
}
function titulo(a) {
  if (/calor/i.test(a.tipo)) return 'Onda de calor';
  if (/umidade/i.test(a.tipo)) return a.lv >= 3 ? 'Umidade muito baixa' : 'Baixa umidade';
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
  '<path d="M12 2.5S5.4 9.9 5.4 14.6a6.6 6.6 0 0 0 13.2 0C18.6 9.9 12 2.5 12 2.5z" stroke="#0A0A0A" stroke-width="' + w + '"/>' +
  '<path d="M12 14.6v-3.4" stroke="#0A0A0A" stroke-width="' + w + '"/><path d="M12 14.6l2.9 1.7" stroke="#0EA5E9" stroke-width="' + w + '"/>' +
  '<circle cx="12" cy="14.6" r="1.15" fill="#0A0A0A"/></svg>';
// ícones no mesmo traço da logo (linha única, pontas redondas, detalhe azul)
function icone(a, s) {
  const abre = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">';
  // onda de calor: termômetro com sol
  if (/calor/i.test(a.tipo)) return abre + '<path d="M9 14.2V5a2 2 0 0 1 4 0v9.2a4 4 0 1 1-4 0z" stroke="#0A0A0A"/><path d="M11 9v7.4" stroke="#EA580C"/><circle cx="11" cy="17.6" r="1.6" fill="#EA580C" stroke="none"/>' +
    '<circle cx="18.5" cy="5.5" r="2" stroke="#EA580C"/><path d="M18.5 1.6v.8M18.5 8.6v.8M14.6 5.5h.8M21.6 5.5h.8M15.7 2.7l.6.6M20.7 7.7l.6.6M21.3 2.7l-.6.6" stroke="#EA580C"/></svg>';
  // tempo seco: sol e gota riscada
  if (/umidade/i.test(a.tipo)) return abre + '<circle cx="8" cy="8" r="3.2" stroke="#EA580C"/><path d="M8 1.8v1.2M8 13v1.2M1.8 8h1.2M13 8h1.2M3.6 3.6l.9.9M11.5 11.5l.9.9M12.4 3.6l-.9.9M4.5 11.5l-.9.9" stroke="#EA580C"/>' +
    '<path d="M17 10.5s-3.6 4-3.6 6.6a3.6 3.6 0 0 0 7.2 0c0-2.6-3.6-6.6-3.6-6.6z" stroke="#0A0A0A"/><path d="M13.4 21.8l7.4-9.4" stroke="#0A0A0A"/></svg>';
  const g = medidas(a).granizo, temp = /tempestade/i.test(a.tipo);
  const nuvem = '<path d="M5.2 15.6A5.6 5.6 0 1 1 15.3 8.6h1.3a3.9 3.9 0 0 1 1.2 7.6" stroke="#0A0A0A"/>';
  let det = '';
  if (temp) det += '<path d="M12.6 11.5 10 16h3.6L11 20.5" stroke="#0EA5E9"/>';
  if (g) det += '<circle cx="6.6" cy="19.2" r=".9" fill="#0A0A0A" stroke="none"/><circle cx="16.4" cy="19.2" r=".9" fill="#0A0A0A" stroke="none"/><circle cx="8.4" cy="22.2" r=".9" fill="#0A0A0A" stroke="none"/><circle cx="14.6" cy="22.2" r=".9" fill="#0A0A0A" stroke="none"/>';
  if (!temp) det += '<path d="M8 16.5 7 20M12 16.5 11 20M16 16.5 15 20" stroke="' + (g ? '#0A0A0A' : '#0EA5E9') + '"/>';
  return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + nuvem + det + '</svg>';
}

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800;900&display=block');
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1350px;background:#fff;color:#0A0A0A;font-family:Archivo,Inter,Arial,sans-serif;overflow:hidden}
.pg{position:relative;width:1080px;height:1350px;padding:72px 80px 64px;display:flex;flex-direction:column}
.grade{position:absolute;inset:0;background-image:linear-gradient(rgba(10,10,10,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(10,10,10,.05) 1px,transparent 1px);background-size:60px 60px;-webkit-mask-image:radial-gradient(ellipse at 80% 20%,#000 0,transparent 70%)}
.halo{position:absolute;right:-360px;top:-380px;width:1100px;height:1100px;border-radius:50%;opacity:.22}
.top{position:relative;display:flex;align-items:center;justify-content:space-between}
.marca{display:flex;align-items:center;gap:14px;font-size:34px;font-weight:800;letter-spacing:-.5px}
.marca i{font-style:normal;font-weight:500;opacity:.55}
.data{font-size:24px;font-weight:600;letter-spacing:3px;text-transform:uppercase;opacity:.6}
.nivel{display:inline-flex;align-items:center;gap:14px;align-self:flex-start;padding:14px 26px 14px 20px;border-radius:999px;font-size:28px;font-weight:800;letter-spacing:2px;text-transform:uppercase}
.nivel b{width:16px;height:16px;border-radius:50%;background:currentColor}
.nivel span{font-weight:500;letter-spacing:0;text-transform:none;opacity:.8}
.rot{font-size:26px;font-weight:600;letter-spacing:4px;text-transform:uppercase;color:var(--rot,#0284C7)}
.rodape{position:relative;margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;padding-top:28px;border-top:1px solid rgba(10,10,10,.14);font-size:23px;color:rgba(10,10,10,.6)}

.indice{display:flex;flex-direction:column;gap:7px;padding:14px 18px;border:1px solid rgba(10,10,10,.14);border-radius:16px;background:rgba(255,255,255,.85);font-size:18px;font-weight:500}
.indice div{display:flex;align-items:center;gap:10px;white-space:nowrap}
.indice i{width:14px;height:14px;border-radius:50%;flex:0 0 14px}
.indice .t{font-size:14px;font-weight:700;letter-spacing:2px;text-transform:uppercase;opacity:.5;margin-bottom:2px}
.rodape b{color:#0A0A0A;font-weight:700}
`;

function pagina(corpo, cor) {
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>' + CSS + '</style></head><body><div class="pg">' +
    '<style>:root{--rot:' + GR.rot + '}</style><div class="grade"></div><div class="halo" style="background:radial-gradient(circle,' + cor + ' 0,' + cor + '66 22%,transparent 62%)"></div>' + corpo + '</div></body></html>';
}
// índice fixo das cores do INMET; o nível do post fica destacado
const NIVEIS = [[1, '#F2C21B', 'Amarelo', 'Perigo Potencial'], [2, '#F07A1F', 'Laranja', 'Perigo'], [3, '#D32F2F', 'Vermelho', 'Grande Perigo']];
function indice(lvs) {
  return '<div class="indice"><div class="t">Níveis INMET</div>' + NIVEIS.map((n) => '<div style="opacity:' + (lvs.includes(n[0]) ? 1 : .55) + '">' +
    '<i style="background:' + n[1] + '"></i><b style="font-weight:' + (lvs.includes(n[0]) ? 800 : 600) + '">' + n[2] + '</b> · ' + n[3] + '</div>').join('') + '</div>';
}
function topo(dia, lvs) {
  return '<div class="top" style="align-items:flex-start"><div class="marca" style="margin-top:8px">' + GOTA(52, 2) + '<div>Tempo <i>e</i> Chuva</div></div>' + indice(lvs) + '</div>';
}
// faixa com o link do site (da cidade, no card; do site, na capa), logo acima do rodapé
const faixa = (rotulo, caminho) => '<div style="position:relative;display:flex;align-items:center;justify-content:space-between;gap:20px;background:#0A0A0A;color:#fff;border-radius:22px;padding:22px 30px;margin-bottom:26px">' +
  '<div style="font-size:21px;letter-spacing:3px;text-transform:uppercase;font-weight:700;color:' + GR.faixa + ';white-space:nowrap">' + rotulo + ' →</div>' +
  '<div style="font-size:' + (caminho.length > 40 ? 18 : caminho.length > 33 ? 20 : caminho.length > 27 ? 22 : caminho.length > 22 ? 26 : caminho.length > 16 ? 30 : 34) + 'px;font-weight:800;letter-spacing:-.5px;white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis">' + SITE + '<span style="color:' + GR.faixa + '">' + esc(caminho) + '</span></div></div>';
const rodape = (dia, link) => '<div style="margin-top:auto">' + (link || '') + rodapeBase(dia) + '</div>';
const rodapeBase = (dia) => '<div class="rodape"><div><b>' + pad(dia.d) + '/' + pad(dia.mo + 1) + '/' + dia.y + '</b> · Fonte: <b>INMET</b> · Defesa Civil <b>199</b> · Bombeiros <b>193</b></div><div><b>@tempoechuva</b></div></div>';

function card(item, dia) {
  const a = item.a, c = COR[a.lv], cap = item.cap;
  const dados = dadosCard(a);
  const nomeTam = cap.nome.length > 20 ? 76 : cap.nome.length > 14 ? 92 : cap.nome.length > 10 ? 112 : 132;
  const corpo = topo(dia, [a.lv]) +
    '<div style="position:relative;margin-top:24px;display:flex;justify-content:space-between;align-items:flex-start">' +
      '<div class="nivel" style="background:' + c.bg + ';color:' + c.fg + '"><b></b>' + c.nome + ' <span>· ' + c.acao + '</span></div>' +
      '<div style="margin-top:-30px;margin-right:-14px">' + icone(a, 190) + '</div></div>' +
    '<div class="rot" style="position:relative;margin-top:18px">Alerta · ' + esc(titulo(a)) + '</div>' +
    '<div style="position:relative;margin-top:14px;font-size:' + nomeTam + 'px;line-height:.95;font-weight:900;letter-spacing:-3px">' + esc(cap.nome) +
      '<span style="font-weight:500;opacity:.4;letter-spacing:-1px"> ' + cap.sigla + '</span></div>' +
    '<div style="position:relative;margin-top:26px;font-size:34px;font-weight:500;opacity:.85">' + esc(periodo(a, dia)) + '</div>' +
    '<div style="position:relative;margin-top:36px;display:grid;grid-template-columns:repeat(' + Math.max(dados.length, 1) + ',1fr);gap:16px">' +
      dados.map((d) => '<div style="border:1px solid rgba(10,10,10,.14);border-radius:22px;padding:24px 26px;background:#F7F8FA">' +
        '<div style="font-size:21px;letter-spacing:3px;text-transform:uppercase;opacity:.55;font-weight:600">' + d[0] + '</div>' +
        '<div style="margin-top:10px;white-space:nowrap;font-size:' + (dados.some((x) => x[1].length > 9) ? 34 : 40) + 'px;font-weight:800;letter-spacing:-1px">' + esc(d[1]) + '</div></div>').join('') +
    '</div>' +
    '<div style="position:relative;margin-top:32px">' +
      '<div style="font-size:22px;letter-spacing:3px;text-transform:uppercase;opacity:.55;font-weight:600;margin-bottom:16px">O que fazer</div>' +
      dicas(a).map((t) => '<div style="display:flex;gap:18px;margin-top:14px;font-size:27px;line-height:1.3;font-weight:500;color:rgba(10,10,10,.88)">' +
        '<div style="flex:0 0 10px;height:10px;margin-top:13px;border-radius:50%;background:' + GR.acento + '"></div>' +
        '<div style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(t) + '</div></div>').join('') +
    '</div>' + rodape(dia, faixa('Seu bairro', cap.url));
  return pagina(corpo, c.bg);
}

function capa(itens, dia) {
  const pior = Math.max(...itens.map((i) => i.a.lv));
  const c = COR[pior];
  const granizo = itens.some((i) => medidas(i.a).granizo);
  const temp = itens.some((i) => /tempestade/i.test(i.a.tipo));
  const manchete = GR.manchete(itens);
  const base = itens.find((i) => i.a.lv === pior).a;
  const n = itens.length;
  const lista = itens.slice(0, MAX_CARDS);
  const corpo = topo(dia, [...new Set(itens.map((i) => i.a.lv))]) +
    '<div style="position:relative;margin-top:14px;display:flex;justify-content:space-between;align-items:flex-start">' +
      '<div class="nivel" style="background:' + c.bg + ';color:' + c.fg + '"><b></b>Alerta ' + c.nome + '</div>' +
      '<div style="margin-top:-24px;margin-right:-14px">' + icone(GR.k === 'calor' ? (itens.find((i) => /calor/i.test(i.a.tipo)) || itens[0]).a : Object.assign({}, base, { tipo: temp ? 'Tempestade' : base.tipo, riscos: granizo ? 'granizo' : '' }), 220) + '</div></div>' +
    '<div class="rot" style="position:relative;margin-top:-6px">' + SEMANA[dia.wd] + ', ' + dia.d + ' de ' + MES[dia.mo] + '</div>' +
    '<div style="position:relative;margin-top:16px;font-size:' + (manchete.length > 16 ? 104 : 124) + 'px;line-height:.92;font-weight:900;letter-spacing:-4px">' + manchete + '</div>' +
    '<div style="position:relative;margin-top:22px;font-size:36px;font-weight:500;opacity:.8">' + (n === 1 ? 'Alerta para 1 capital hoje' : 'Alerta para ' + n + ' capitais hoje') + '</div>' +
    '<div style="position:relative;margin-top:46px;display:grid;grid-template-columns:' + (lista.length > 4 ? '1fr 1fr' : '1fr') + ';gap:14px 18px">' +
      lista.map((i) => '<div style="display:flex;align-items:center;gap:18px;border:1px solid rgba(10,10,10,.14);border-radius:20px;padding:' + (lista.length > 4 ? '20px 22px' : '24px 28px') + ';background:#F7F8FA">' +
        '<div style="flex:0 0 18px;height:18px;border-radius:50%;background:' + COR[i.a.lv].bg + '"></div>' +
        '<div style="flex:1;font-size:' + (lista.length > 4 ? 30 : 38) + 'px;font-weight:800;letter-spacing:-.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(i.cap.nome) + ' <span style="font-weight:500;opacity:.45">' + i.cap.sigla + '</span></div>' +
        (lista.length > 4 ? '' : '<div style="font-size:24px;opacity:.6;font-weight:500">' + esc(titulo(i.a)) + '</div>') + '</div>').join('') +
    '</div>' +
    (n > lista.length ? '<div style="position:relative;margin-top:16px;font-size:24px;opacity:.6">+ ' + (n - lista.length) + ' capitais na legenda</div>' : '') +
    '<div style="position:relative;margin-top:30px;font-size:26px;opacity:.6;font-weight:500">Arraste para ver cada capital →</div>' + rodape(dia, faixa('Sua cidade e bairro', ''));
  return pagina(corpo, c.bg);
}

/* ---------- Grande Perigo por estado: mapa + cidades ---------- */

let TOPO = null, DEC = null;
// mesmo decodificador de server/lugares.js: geometria TopoJSON -> anéis [[lon,lat]...]
function decodificador(t) {
  const sc = t.transform.scale, tr = t.transform.translate;
  const arcs = t.arcs.map((a) => { let x = 0, y = 0; return a.map((p) => { x += p[0]; y += p[1]; return [x * sc[0] + tr[0], y * sc[1] + tr[1]]; }); });
  const ring = (idx) => { const out = []; idx.forEach((i) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; a.forEach((p, k) => { if (k > 0 || !out.length) out.push(p); }); }); return out; };
  return (g) => g.type === 'Polygon' ? g.arcs.map(ring) : g.type === 'MultiPolygon' ? [].concat(...g.arcs.map((p) => p.map(ring))) : [];
}
// SVG do estado: municípios em alerta em vermelho, o resto cinza claro
function mapaEstado(ufCod, ids, w, h, cor) {
  if (!TOPO) { TOPO = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'brasil-municipios.topojson'), 'utf8')); DEC = decodificador(TOPO); }
  const muns = TOPO.objects.mun.geometries.filter((g) => g.properties && g.properties.uf === ufCod).map((g) => ({ id: String(g.properties.id), r: DEC(g) }));
  const est = TOPO.objects.estados.geometries.find((g) => g.properties && String(g.properties.uf) === ufCod);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  muns.forEach((m) => m.r.forEach((r) => r.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); })));
  const kx = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  const s = Math.min((w - 8) / ((x1 - x0) * kx), (h - 8) / (y1 - y0));
  const ox = (w - (x1 - x0) * kx * s) / 2, oy = (h - (y1 - y0) * s) / 2;
  const d = (rings) => rings.map((r) => {
    let out = '', px = null, py = null;
    r.forEach(([x, y], k) => {
      const X = ox + (x - x0) * kx * s, Y = oy + (y1 - y) * s;
      if (k && Math.abs(X - px) + Math.abs(Y - py) < 1.2 && k < r.length - 1) return;
      out += (out ? 'L' : 'M') + X.toFixed(1) + ' ' + Y.toFixed(1); px = X; py = Y;
    });
    return out + 'Z';
  }).join('');
  return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
    muns.map((m) => '<path d="' + d(m.r) + '" fill="' + (ids.has(m.id) ? (ids.get(m.id) || cor) : '#E9ECEF') + '" stroke="#fff" stroke-width="' + (muns.length > 400 ? .5 : .9) + '"/>').join('') +
    (est ? '<path d="' + d(DEC(est)) + '" fill="none" stroke="#0A0A0A" stroke-width="2.5" stroke-linejoin="round"/>' : '') + '</svg>';
}

// imagem de abertura do estado
function cardEstado(e, dia) {
  const a = e.principal, c = COR[a.lv], n = e.cidades.length;
  const nomes = e.cidades.slice(0, 6).map((x) => x.m.nome);
  const corpo = topo(dia, [a.lv]) +
    '<div style="position:relative;margin-top:24px;display:flex;justify-content:space-between;align-items:center;gap:24px">' +
      '<div class="nivel" style="flex:0 0 auto;white-space:nowrap;background:' + c.bg + ';color:' + c.fg + '"><b></b>' + c.nome + ' <span>· ' + c.acao + '</span></div>' +
      '<div style="font-size:' + (periodo(a, dia).length > 34 ? 25 : 30) + 'px;line-height:1.25;font-weight:600;opacity:.75;text-align:right">' + esc(periodo(a, dia)) + '</div></div>' +
    '<div class="rot" style="position:relative;margin-top:30px">Alerta ' + COR_NOME[a.lv] + ' · ' + esc(titulo(a)) + '</div>' +
    '<div style="position:relative;margin-top:12px;font-size:' + (e.estado.length > 16 ? 84 : 104) + 'px;line-height:.95;font-weight:900;letter-spacing:-3px">' + esc(e.estado) + '</div>' +
    '<div style="position:relative;margin-top:16px;font-size:34px;font-weight:500"><b style="font-weight:800;color:' + c.bg + '">' + n + (n === 1 ? ' cidade' : ' cidades') + '</b> em ' + c.nome + '</div>' +
    '<div style="position:relative;margin-top:22px;display:flex;justify-content:center;border:1px solid rgba(10,10,10,.12);border-radius:24px;background:#FAFBFC;padding:16px">' +
      mapaEstado(e.ufCod, new Map(e.cidades.map((x) => [x.m.id, COR[x.a.lv].bg])), 880, 440, c.bg) + '</div>' +
    '<div style="position:relative;margin-top:22px;font-size:27px;line-height:1.35;font-weight:500;color:rgba(10,10,10,.8)">' +
      nomes.map((t) => '<b style="font-weight:800;color:#0A0A0A">' + esc(t) + '</b>').join(' · ') + (n > nomes.length ? ' <span style="opacity:.7">e mais ' + (n - nomes.length) + '</span>' : '') + '</div>' +
    rodape(dia, faixa('Sua cidade', '/chuva/' + e.sigla.toLowerCase()));
  return pagina(corpo, c.bg);
}

function legendaEstado(e, dia) {
  const a = e.principal, m = medidas(a), uf = e.sigla.toLowerCase();
  let nomes = e.cidades.map((x) => x.m.nome), lista = '';
  for (let i = 0; i < nomes.length; i++) {
    const prox = (lista ? lista + ', ' : '') + nomes[i];
    if (prox.length > 1100) { lista += ' e mais ' + (nomes.length - i); break; }
    lista = prox;
  }
  const tags = ['#alerta' + COR_NOME[a.lv], '#' + L.slug(COR[a.lv].nome).replace(/-/g, '')].concat(GR.tags.filter((t) => !/previsao/.test(t)), ['#defesacivil', '#' + L.slug(e.estado).replace(/-/g, '')]);
  if (m.granizo) tags.push('#granizo');
  if (/tempestade/i.test(a.tipo)) tags.push('#tempestade');
  e.cidades.slice(0, 4).forEach((x) => tags.push('#' + L.slug(x.m.nome).replace(/-/g, '')));
  return (a.lv === 3 ? '🔴 ' : '🟠 ') + COR[a.lv].nome.toUpperCase() + ' ' + PREP[uf] + ' ' + e.estado.toUpperCase() + ' — ' + pad(dia.d) + '/' + pad(dia.mo + 1) + '\n\n' +
    'O INMET emitiu alerta ' + COR_NOME[a.lv] + ' (' + COR[a.lv].nome + ') de ' + titulo(a).toLowerCase() + ' para ' + e.cidades.length + (e.cidades.length === 1 ? ' cidade' : ' cidades') + '. ' + periodo(a, dia) + '.' +
    (m.chuva ? '\nChuva ' + m.chuva + (m.vento ? ', vento ' + m.vento : '') + (m.granizo ? ', granizo possível' : '') + '.' : '') + medidasCalor(m) + '\n\n' +
    '📍 Cidades: ' + lista + '.\n\n' +
    '⚠️ ' + COR[a.lv].acao + ': ' + GR.fazerEstado + '\n\n' +
    'Emergência: Defesa Civil 199 · Bombeiros 193\n' +
    'Fonte: avisos oficiais do INMET.\n' + GR.emoji + ' Veja a sua cidade e o seu bairro ao vivo: ' + SITE + '/chuva/' + uf + ' (link na bio)\n\n' + tags.join(' ') + '\n';
}

// agrupa os avisos de Grande Perigo por estado (todas as cidades, não só capitais), sem repetir o que já saiu
function estadosEmVermelho(lista, G, reg, dia, nivel) {
  const porUf = {};
  lista.filter((a) => a.lv >= (nivel || NIVEL_ESTADO)).forEach((a) => a.idSet.forEach((id) => {
    const m = G.byId[id];
    if (!m) return;
    const k = 'e:' + a.aviso + ':' + id + ':' + a.lv;
    if (reg[k] && reg[k] !== dia.iso) return;
    const e = porUf[m.sigla] = porUf[m.sigla] || { sigla: m.sigla, estado: m.estado, ufCod: m.uf, mapa: {} };
    const x = e.mapa[id] = e.mapa[id] || { m, a, chaves: [] };
    x.chaves.push(k);
    if (a.lv > x.a.lv || (a.lv === x.a.lv && medidas(a).granizo && !medidas(x.a).granizo)) x.a = a;
  }));
  // capital primeiro, depois as mais populosas (Censo 2022 do IBGE, data/populacao-2022.json)
  const capIds = new Set(Object.values(CAPITAL));
  let pop = {};
  try { pop = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'populacao-2022.json'), 'utf8')); } catch (e) { log('sem data/populacao-2022.json; ordem por bairros'); }
  const tam = (m) => (capIds.has(m.id) ? 1e9 : 0) + (pop[m.id] || (m.B ? m.B.length : 0));
  return Object.values(porUf).map((e) => {
    e.cidades = Object.values(e.mapa).sort((x, y) => tam(y.m) - tam(x.m) || x.m.nome.localeCompare(y.m.nome, 'pt-BR'));
    // aviso que cobre mais cidades do estado vira o da manchete
    const cont = {};
    e.cidades.forEach((x) => { cont[x.a.aviso] = (cont[x.a.aviso] || 0) + 1; });
    const lvAv = {}; e.cidades.forEach((x) => { lvAv[x.a.aviso] = x.a.lv; });
    const top = Object.keys(cont).sort((p, q) => lvAv[q] - lvAv[p] || cont[q] - cont[p])[0];
    e.principal = e.cidades.find((x) => x.a.aviso === top).a;
    return e;
  }).sort((p, q) => q.cidades.length - p.cidades.length);
}
const PREP = { ro: 'EM', ac: 'NO', am: 'NO', rr: 'EM', pa: 'NO', ap: 'NO', to: 'NO', ma: 'NO', pi: 'NO', ce: 'NO', rn: 'NO', pb: 'NA', pe: 'EM', al: 'EM', se: 'EM',
  ba: 'NA', mg: 'EM', es: 'NO', rj: 'NO', sp: 'EM', pr: 'NO', sc: 'EM', rs: 'NO', ms: 'EM', mt: 'EM', go: 'EM', df: 'NO' };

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
  // o Edge sem janela às vezes trava; tenta até 3 vezes, com perfil novo a cada falha
  for (let t = 1; t <= 3; t++) {
    try {
      execFileSync(navegador(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
        '--user-data-dir=' + perfil + (t > 1 ? '-' + t : ''), '--force-device-scale-factor=1', '--window-size=1080,1350', '--virtual-time-budget=10000',
        '--screenshot=' + png, 'file:///' + tmp.replace(/\\/g, '/')], { stdio: 'ignore', timeout: 60000 });
      if (fs.existsSync(png)) break;
    } catch (e) {
      log('navegador falhou em ' + path.basename(png) + ' (tentativa ' + t + '): ' + e.message);
      if (t === 3) throw e;
    }
  }
  fs.unlinkSync(tmp);
  if (!fs.existsSync(png)) throw new Error('o navegador não gerou ' + png);
}

// frase com os números de calor e umidade (vazia nos avisos de chuva)
const medidasCalor = (m) => [m.temp && ' Temperatura ' + m.temp + ' acima da média' + (m.dur ? ' por ' + m.dur : '') + '.', m.umid && ' Umidade do ar ' + m.umid + '.'].filter(Boolean).join('');

function legenda(itens, dia) {
  const pior = Math.max(...itens.map((i) => i.a.lv));
  const granizo = itens.some((i) => medidas(i.a).granizo);
  const tags = new Set(GR.tags);
  if (granizo) tags.add('#granizo');
  itens.forEach((i) => tags.add('#' + L.slug(i.cap.nome).replace(/-/g, '')));
  const linhas = itens.map((i) => {
    const m = medidas(i.a);
    return (i.a.lv === 3 ? '🔴' : '🟠') + ' ' + i.cap.nome + ' (' + i.cap.sigla + '): ' + titulo(i.a).toLowerCase() + ', ' + COR[i.a.lv].nome +
      '. ' + periodo(i.a, dia) + '.' + (m.chuva ? ' Chuva ' + m.chuva + (m.vento ? ', vento ' + m.vento : '') + '.' : '') + medidasCalor(m) +
      '\n👉 Bairro por bairro: ' + SITE + i.cap.url;
  });
  return (pior === 3 ? '🔴' : '🟠') + ' ALERTA ' + GR.cabeca(itens) + ' NAS CAPITAIS — ' + pad(dia.d) + '/' + pad(dia.mo + 1) + '\n\n' +
    linhas.join('\n\n') + '\n\n' +
    'O que fazer: ' + GR.fazer + '\n\n' +
    'Emergência: Defesa Civil 199 · Bombeiros 193\n' +
    'Fonte: avisos oficiais do INMET.\n' + GR.emoji + ' Veja a sua cidade e o seu bairro ao vivo: ' + SITE + ' (link na bio)\n\n' +
    [...tags].join(' ') + '\n';
}

async function main() {
  const dia = diaBR(iData >= 0 ? args[iData + 1] : null);
  const pasta = PREVIA ? path.resolve(PREVIA) : path.join(POSTS, dia.iso);
  const pronto = path.join(pasta, 'pronto.json');
  if (fs.existsSync(pronto) && !FORCAR && !PREVIA) { log(dia.iso + ': já gerado, nada a fazer'); return; }

  const { j, fonte } = await buscarAvisos();
  const todos = L.lerAvisos(j).filter((a) => a.lv >= 2 && a.t0 < dia.t1 && a.t1 > dia.t0);
  let reg = {};
  try { reg = JSON.parse(fs.readFileSync(REG, 'utf8')); } catch (e) { /* primeiro uso */ }
  const G = L.lugares();

  fs.mkdirSync(pasta, { recursive: true });
  fs.readdirSync(pasta).forEach((f) => {
    const p = path.join(pasta, f);
    if (/^vermelho-/.test(f) || f === 'calor') fs.rmSync(p, { recursive: true, force: true });
    else if (/\.(png|txt|json)$/.test(f)) fs.unlinkSync(p);
  });
  const perfil = path.join(os.tmpdir(), 'tec-insta-perfil');
  const imagens = [];
  const resumo = {};

  // um conjunto de posts por grupo: chuva na pasta do dia; calor e tempo seco na subpasta calor/
  // (calor: carrossel por estado só com Grande Perigo, porque baixa umidade costuma cobrir centenas de cidades)
  [[GRUPOS.chuva, NIVEL_ESTADO], [GRUPOS.calor, 3]].forEach(([gr, nivelEstado]) => {
    GR = gr;
    const lista = todos.filter(gr.filtro);
    const base = gr.sub ? path.join(pasta, gr.sub) : pasta;
    const pre = gr.sub ? gr.sub + '/' : '';

    const itens = [];
    Object.keys(CAPITAL).forEach((uf) => {
      const cap = G.byId[CAPITAL[uf]];
      if (!cap) return;
      const meus = lista.filter((a) => a.idSet.has(cap.id)).sort((x, y) => y.lv - x.lv || /tempestade|granizo|calor/i.test(y.tipo) - /tempestade|granizo|calor/i.test(x.tipo) || x.t0 - y.t0);
      // já postado (em outro dia) com o mesmo aviso e nível? então não repete
      const novos = meus.filter((a) => { const k = a.aviso + ':' + cap.id + ':' + a.lv; return !reg[k] || reg[k] === dia.iso; });
      if (novos.length) itens.push({ cap, a: novos[0], chaves: novos.map((a) => a.aviso + ':' + cap.id + ':' + a.lv) });
    });
    // mais graves primeiro; empate: granizo/tempestade, depois população aproximada pela ordem de capital grande
    const GRANDES = ['3550308', '3304557', '3106200', '5300108', '2927408', '2304400', '4106902', '1302603', '2611606', '4314902'];
    const rank = (id) => { const i = GRANDES.indexOf(id); return i < 0 ? 99 : i; };
    itens.sort((x, y) => y.a.lv - x.a.lv || medidas(y.a).granizo - medidas(x.a).granizo || rank(x.cap.id) - rank(y.cap.id) || x.cap.nome.localeCompare(y.cap.nome, 'pt-BR'));

    const estados = estadosEmVermelho(lista, G, reg, dia, nivelEstado);
    if (gr.sub && !itens.length && !estados.length) { resumo[gr.k] = { capitais: [], vermelho: [] }; return; }
    fs.mkdirSync(base, { recursive: true });

    // 1) carrossel das capitais (Perigo e Grande Perigo)
    if (itens.length) {
      foto(capa(itens, dia), path.join(base, '01-capa.png'), perfil); imagens.push(pre + '01-capa.png');
      itens.slice(0, MAX_CARDS).forEach((it, k) => {
        const nome = pad(k + 2) + '-' + L.slug(it.cap.nome) + '.png';
        foto(card(it, dia), path.join(base, nome), perfil); imagens.push(pre + nome);
      });
      fs.writeFileSync(path.join(base, 'legenda.txt'), legenda(itens, dia));
    } else {
      fs.writeFileSync(path.join(base, 'SEM-ALERTAS.txt'), 'Nenhum alerta novo de Perigo ou Grande Perigo (' + gr.vazio + ') nas capitais em ' + dia.iso + '.\nFonte: ' + fonte + '\n' +
        (estados.length ? 'Há alerta vermelho em estados: veja as pastas vermelho-*.\n' : ''));
    }

    // 2) um carrossel por estado: mapa do estado + as maiores cidades
    estados.forEach((e) => {
      const sub = 'vermelho-' + e.sigla.toLowerCase();
      const p = path.join(base, sub);
      fs.mkdirSync(p, { recursive: true });
      foto(cardEstado(e, dia), path.join(p, '01-' + L.slug(e.estado) + '.png'), perfil); imagens.push(pre + sub + '/01-' + L.slug(e.estado) + '.png');
      e.cidades.slice(0, MAX_CIDADES).forEach((x, k) => {
        const nome = pad(k + 2) + '-' + L.slug(x.m.nome) + '.png';
        foto(card({ cap: x.m, a: x.a }, dia), path.join(p, nome), perfil); imagens.push(pre + sub + '/' + nome);
      });
      fs.writeFileSync(path.join(p, 'legenda.txt'), legendaEstado(e, dia));
    });

    if (!PREVIA) {
      itens.forEach((it) => it.chaves.forEach((k) => { reg[k] = reg[k] || dia.iso; }));
      estados.forEach((e) => e.cidades.forEach((x) => x.chaves.forEach((k) => { reg[k] = reg[k] || dia.iso; })));
    }
    resumo[gr.k] = {
      capitais: itens.map((i) => ({ capital: i.cap.nome, uf: i.cap.sigla, aviso: i.a.aviso, tipo: i.a.tipo, nivel: COR[i.a.lv].nome })),
      vermelho: estados.map((e) => ({ estado: e.estado, cidades: e.cidades.length, aviso: e.principal.aviso, tipo: e.principal.tipo }))
    };
  });
  GR = GRUPOS.chuva;

  if (!PREVIA) {
    // limpa registros com mais de 30 dias
    const lim = new Date(dia.t0 - 30 * 86400000).toISOString().slice(0, 10);
    Object.keys(reg).forEach((k) => { if (reg[k] < lim) delete reg[k]; });
    fs.writeFileSync(REG, JSON.stringify(reg, null, 1));
  }
  fs.writeFileSync(pronto, JSON.stringify({ geradoEm: new Date().toISOString(), fonte, imagens,
    capitais: resumo.chuva.capitais, vermelho: resumo.chuva.vermelho, calor: resumo.calor }, null, 2));
  const txt = (r) => 'capitais: ' + (r.capitais.map((i) => i.capital).join(', ') || 'nenhuma') + ' — estados: ' + (r.vermelho.map((e) => e.estado + ' (' + e.cidades + ')').join(', ') || 'nenhum');
  log(dia.iso + (PREVIA ? ' (prévia)' : '') + ': ' + imagens.length + ' imagens — chuva ' + txt(resumo.chuva) + ' — calor/seco ' + txt(resumo.calor) + ' — ' + fonte);
}

main().catch((e) => { log('ERRO: ' + (e && e.stack || e)); process.exit(1); });
