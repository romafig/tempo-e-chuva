// Anunciantes e central do dono do site.
//
// Público:
//   /anuncie            formatos, audiência real e formulário (com logo); o pedido cai no CRM da central
//   /proposta/TOKEN     proposta para o anunciante pagar por Pix ou cartão (Mercado Pago Checkout Pro)
//   /privacidade        o que o site registra (inclusive IP por 90 dias) e para quê
//   POST /api/anuncie           recebe o formulário
//   POST /api/pagamento/mp      aviso de pagamento do Mercado Pago (confere a assinatura e consulta o pagamento)
//
// Central (só do dono, num endereço escondido que não aparece em link, sitemap nem robots.txt):
//   CAMINHO             visão geral: visitas, origem, buscas, páginas, cidades, aparelhos, leads e caixa
//   CAMINHO/visitas     cada visita com IP, local aproximado, origem, termo, página e aparelho (+ CSV)
//   CAMINHO/crm         pedidos de anunciantes: etapas, valor, período, notas, link de pagamento, WhatsApp
//   CAMINHO/financeiro  receitas e despesas, recebido/a receber, meses, desempenho de cada anúncio
//
// Para criar o acesso (uma vez, no servidor):   node server/central.js --senha
//   pergunta a senha, guarda só o hash (scrypt) em data/central/conta.json e mostra o endereço da central.
// Variáveis: CENTRAL_DIR, CENTRAL_CAMINHO (troca o endereço), MP_ACCESS_TOKEN e MP_WEBHOOK_SECRET
// (Mercado Pago; sem eles, a proposta mostra contato e o pagamento é marcado à mão), SITE_WHATSAPP (só
// números, com DDI, para o botão de contato da proposta), SITE_CONTATO (e-mail mostrado em /privacidade).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const P = require('./paginas');
const V = require('./visitas');
const GEO = require('./geoip');
const L = require('./lugares');
const A = require('./anuncios');

const ROOT = path.dirname(__dirname);
const DIR = process.env.CENTRAL_DIR || path.join(ROOT, 'data', 'central');
const esc = P.esc;
const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hojeBR = () => V.dia(Date.now());
const novoId = (n) => crypto.randomBytes(n || 6).toString('hex');

// ---------- arquivos ----------
function ler(nome, padrao) { try { return JSON.parse(fs.readFileSync(path.join(DIR, nome), 'utf8')); } catch (e) { return padrao; } }
function salvar(nome, dados) {
  fs.mkdirSync(DIR, { recursive: true });
  const f = path.join(DIR, nome);
  fs.writeFileSync(f + '.tmp', JSON.stringify(dados, null, 1));
  fs.renameSync(f + '.tmp', f);
}
const leads = () => ler('leads.json', []);
const lancs = () => ler('financeiro.json', []);
function conta() { return ler('conta.json', null); }
function caminho() {
  const c = conta();
  const p = process.env.CENTRAL_CAMINHO || (c && c.caminho) || '';
  return p && /^\/[a-zA-Z0-9_-]{6,}$/.test(p) ? p : '';
}

// ---------- senha e sessão ----------
function hashSenha(senha, sal) { return crypto.scryptSync(String(senha), sal, 64, { N: 16384, r: 8, p: 1 }).toString('hex'); }
const normEmail = (s) => String(s || '').trim().toLowerCase();
// cria ou troca o acesso (e-mail + senha). Guarda só o hash da senha; o endereço da central é mantido.
function definirSenha(senha, email) {
  if (String(senha).length < 10) throw new Error('use pelo menos 10 caracteres');
  const antiga = conta() || {};
  const em = normEmail(email || antiga.email);
  if (!/^\S+@\S+\.\S+$/.test(em)) throw new Error('informe um e-mail válido');
  const sal = novoId(16);
  const c = { caminho: antiga.caminho || '/central-' + novoId(5), email: em, sal: sal, hash: hashSenha(senha, sal), criado: antiga.criado || new Date().toISOString(), trocado: new Date().toISOString() };
  salvar('conta.json', c);
  SESSOES.clear();
  return c;
}
function senhaConfere(senha, email) {
  const c = conta();
  if (!c || !c.hash) return false;
  const a = Buffer.from(hashSenha(senha, c.sal), 'hex'), b = Buffer.from(c.hash, 'hex');
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  // e-mail também precisa bater (comparado em tempo constante)
  const e1 = crypto.createHash('sha256').update(normEmail(email)).digest(), e2 = crypto.createHash('sha256').update(normEmail(c.email)).digest();
  return ok && crypto.timingSafeEqual(e1, e2) && !!c.email;
}

const SESSOES = new Map(); // token -> { exp, csrf }
const DURACAO = 12 * 3600000;
const FALHAS = new Map(); // ip -> { n, t }
const seguro = (req) => req.headers['x-forwarded-proto'] === 'https' || /^https:/.test(process.env.SITE_URL || '') || !!(req.socket && req.socket.encrypted);
const nomeCookie = (req) => (seguro(req) ? '__Host-acs' : 'acs');
function cookies(req) { const o = {}; String(req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }); return o; }
function sessao(req) {
  const t = cookies(req)[nomeCookie(req)];
  if (!t) return null;
  const s = SESSOES.get(t);
  if (!s || s.exp < Date.now()) { SESSOES.delete(t); return null; }
  s.exp = Date.now() + DURACAO;
  return Object.assign({ token: t }, s);
}
function bloqueado(ip) { const f = FALHAS.get(ip); return f && f.n >= 5 && Date.now() - f.t < 15 * 60000; }
function falhou(ip) { const f = FALHAS.get(ip) || { n: 0, t: Date.now() }; if (Date.now() - f.t > 15 * 60000) { f.n = 0; } f.n++; f.t = Date.now(); FALHAS.set(ip, f); if (FALHAS.size > 10000) FALHAS.clear(); }

// ---------- respostas ----------
const SEG = { 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store', 'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" };
function html(res, status, corpo, extra) { const b = Buffer.from(corpo); res.writeHead(status, Object.assign({ 'content-type': 'text/html; charset=utf-8', 'content-length': b.length }, SEG, extra || {})); res.end(b); }
function ir(res, para, extra) { res.writeHead(303, Object.assign({ location: para }, SEG, extra || {})); res.end(); }
function jsonR(res, status, o) { const b = Buffer.from(JSON.stringify(o)); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': b.length }); res.end(b); }
function corpoTexto(req, limite) {
  return new Promise((ok, falha) => {
    let n = 0; const partes = [];
    req.on('data', (c) => { n += c.length; if (n > limite) { falha(new Error('grande demais')); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes).toString('utf8')));
    req.on('error', falha);
  });
}
async function formulario(req) { const txt = await corpoTexto(req, 64 * 1024); const o = {}; new URLSearchParams(txt).forEach((v, k) => { o[k] = v; }); return o; }
// pedido vindo do próprio site: o navegador avisa por Sec-Fetch-Site; sem ele, confere Origin/Referer ("null" não vale)
const mesmaOrigem = (req, base) => {
  const sfs = req.headers['sec-fetch-site'];
  if (sfs) return sfs === 'same-origin';
  const o = req.headers.origin && req.headers.origin !== 'null' ? req.headers.origin : req.headers.referer || '';
  if (!o) return false;
  try { return new URL(o).host === new URL(base).host; } catch (e) { return false; }
};
const num = (s) => { const t = String(s || '').replace(/[^\d,.-]/g, ''); const v = /,\d{1,2}$/.test(t) ? parseFloat(t.replace(/\./g, '').replace(',', '.')) : parseFloat(t.replace(/,/g, '')); return isFinite(v) ? Math.round(v * 100) / 100 : 0; };
const dataOk = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : '');

// ---------- dados comuns ----------
const ETAPAS = [['novo', 'Novo pedido'], ['contato', 'Em contato'], ['proposta', 'Proposta enviada'], ['pago', 'Pago'], ['no_ar', 'No ar'], ['encerrado', 'Encerrado'], ['perdido', 'Perdido']];
const ETAPA = Object.fromEntries(ETAPAS);
const FORMATOS = [
  ['cartao', 'Cartão ao lado do mapa', 'Logo abaixo do resumo de avisos, ao lado do mapa. No celular, aparece logo depois do mapa. É o espaço mais visto.'],
  ['coluna', 'Cartão na coluna de detalhes', 'Junto às informações do lugar escolhido (nível do aviso, horário, riscos).'],
  ['faixa', 'Faixa larga', 'Banner horizontal no meio da página, entre o mapa e as explicações.'],
  ['outro', 'Outro formato ou pacote', 'Campanha em dias de temporal, região específica, combinação de espaços: conte o que você precisa.']
];
const FORMATO = Object.fromEntries(FORMATOS.map((f) => [f[0], f[1]]));
const PERIODOS = [['1', '1 mês'], ['3', '3 meses'], ['6', '6 meses'], ['12', '12 meses']];
const soDig = (s) => String(s || '').replace(/\D/g, '');
const waDe = (tel, txt) => { let d = soDig(tel); if (d.length <= 11) d = '55' + d; return 'https://wa.me/' + d + '?text=' + encodeURIComponent(txt || ''); };

// ---------- página Anuncie ----------
const CSS_PUB = '.feat{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:12px;margin:12px 0}.feat .card{margin:0}.big{font-size:30px;font-weight:900;letter-spacing:-.02em}' +
  'form.f{display:grid;gap:12px}form.f label{display:grid;gap:6px;font-weight:600;font-size:15px}form.f input,form.f select,form.f textarea{font:inherit;color:var(--text);background:var(--card2);border:1px solid var(--line2);border-radius:12px;padding:11px 12px;min-height:46px;width:100%}' +
  'form.f textarea{min-height:110px}form.f .two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}.hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}.ok{border-color:#22C55E}.erro{color:#F87171}.steps{counter-reset:s;list-style:none;padding:0;display:grid;gap:10px}.steps li{counter-increment:s;display:flex;gap:12px;align-items:flex-start}.steps li::before{content:counter(s);flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:800;border:1px solid var(--line2)}' +
  '.chk{display:flex!important;grid-template-columns:none!important;gap:10px!important;align-items:flex-start;font-weight:500!important}.chk input{width:20px!important;min-height:20px!important;margin-top:3px}';

// Página /anuncie com prévia ao vivo: o anunciante vê o anúncio dele no espaço escolhido, no computador e no celular.
const CSS_PREVIA = 'main{max-width:1180px}header div{max-width:1180px}' +
  '.feat button.card{all:unset;box-sizing:border-box;display:block;cursor:pointer;border:1px solid var(--line);background:var(--card);border-radius:18px;padding:16px 18px;transition:border-color .2s,transform .2s}.feat button.card:hover{border-color:var(--ink);transform:translateY(-2px)}.feat button.card:focus-visible{outline:2px solid var(--ink);outline-offset:3px}.feat button.card[aria-pressed=true]{border-color:#22C55E;box-shadow:0 0 0 1px #22C55E inset}' +
  'form.f.pedido{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,470px);grid-template-areas:"a p" "c p";gap:16px 22px;align-items:start}.pedido .fa{grid-area:a}.pedido .fc{grid-area:c}.pedido .pv{grid-area:p;position:sticky;top:76px}' +
  '@media (max-width:920px){form.f.pedido{grid-template-columns:minmax(0,1fr);grid-template-areas:"a" "p" "c"}.pedido .pv{position:static}}' +
  '.pedido fieldset{border:1px solid var(--line);border-radius:18px;padding:16px 18px 18px;margin:0;display:grid;gap:12px;background:var(--card);min-width:0}.pedido legend{font-weight:800;font-size:17px;padding:0 6px}' +
  '.fmts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px}.fmts label{display:flex!important;align-items:center;gap:8px!important;border:1px solid var(--line2);border-radius:12px;padding:10px 12px;cursor:pointer;font-weight:600;font-size:14px}.fmts label:has(input:checked){border-color:#22C55E;background:rgba(34,197,94,.08)}.fmts input{width:18px!important;min-height:18px!important;margin:0;accent-color:#22C55E}' +
  'form.f input[type=color]{padding:4px;height:46px;cursor:pointer}' +
  '.pv{border:1px solid var(--line);border-radius:18px;background:var(--card);padding:14px;min-width:0}.pv-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap}.pv-h strong{font-size:16px}' +
  '.pv-tabs{display:inline-flex;padding:3px;border:1px solid var(--line2);border-radius:999px}.pv-tabs button{font:inherit;font-size:13px;font-weight:700;color:var(--muted);background:transparent;border:0;border-radius:999px;padding:6px 12px;cursor:pointer}.pv-tabs button[aria-pressed=true]{background:var(--ink);color:var(--ink-fg)}' +
  '.pv-stage{position:relative;overflow:hidden;border-radius:12px;background:#000;border:1px solid var(--line2);margin:0 auto;transition:height .35s}.pv-stage.m{border-radius:28px;border:8px solid #1c1c1c;box-shadow:0 0 0 1px #333}' +
  '.pv-page{position:absolute;top:0;left:0;transform-origin:0 0;width:960px;background:#000;color:#FAFAFA;font-family:Inter,system-ui,sans-serif;transition:transform .5s cubic-bezier(.2,.8,.2,1)}.pv-page.m{width:375px}' +
  '.pv-cap{margin:10px 0 0;font-size:14px;color:var(--soft)}.pv-cap b{color:var(--text)}' +
  '.fp-top{height:46px;border-bottom:1px solid #1f1f1f;display:flex;align-items:center;gap:8px;padding:0 16px;font-weight:800;font-size:15px}.fp-top i{width:22px;height:22px;border-radius:7px;background:#fff;display:block}.fp-top s{margin-left:auto;width:120px;height:10px;border-radius:9px;background:#1f1f1f;text-decoration:none}' +
  '.fp-grid{display:grid;grid-template-columns:250px minmax(0,1fr) 290px;gap:14px;padding:14px}.pv-page.m .fp-grid{grid-template-columns:minmax(0,1fr);padding:12px}.fp-col{display:grid;gap:12px;align-content:start;min-width:0}' +
  '.fp-h{height:20px;width:85%;border-radius:6px;background:#2a2a2a}.fp-b{height:9px;border-radius:6px;background:#1c1c1c}.fp-card{border:1px solid #1f1f1f;background:#0b0b0b;border-radius:16px;padding:14px;display:grid;gap:9px}' +
  '.fp-big{height:34px;width:45%;border-radius:8px;background:#2f2f2f}.fp-meter{height:22px;border-radius:7px;background:linear-gradient(90deg,#F2C21B 70%,#F07A1F 70% 88%,#D32F2F 88%)}.fp-lv{height:74px;border-radius:12px;background:#F2C21B}' +
  '.fp-map{position:relative;height:520px;border-radius:18px;overflow:hidden;border:1px solid #222;background:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1.3px) 0 0/18px 18px,#050505}.pv-page.m .fp-map{height:400px}' +
  '.fp-map i{position:absolute;border-radius:50%;filter:blur(14px);opacity:.8}.fp-map b{position:absolute;left:14px;top:14px;right:14px;height:38px;border-radius:12px;background:rgba(20,20,20,.9);border:1px solid #2a2a2a}' +
  '.fp-tl{height:42px;border-radius:12px;border:1px solid #1f1f1f;background:#0b0b0b}.fp-other{border:1px dashed #333;border-radius:16px;display:grid;place-items:center;color:#5c5c5c;font-size:12px;font-weight:600}' +
  '.fp-band{padding:0 14px 16px;display:grid;gap:12px;justify-items:center}.pv-page.m .fp-band{padding:0 12px 16px}' +
  '.fp-slot{position:relative;width:100%;border-radius:20px;outline:3px solid #22C55E;outline-offset:5px;animation:pvp 1.8s ease-in-out infinite}.fp-slot .ad-crm{pointer-events:none}.fp-tag{position:absolute;top:-15px;left:14px;z-index:2;background:#22C55E;color:#04210F;font-size:11px;font-weight:800;padding:2px 9px;border-radius:999px}' +
  '@keyframes pvp{50%{outline-color:rgba(34,197,94,.25)}}@media (prefers-reduced-motion:reduce){.fp-slot{animation:none}.pv-page{transition:none}}' +
  '.pv-outro{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:24px;background:rgba(0,0,0,.78);color:#fff;font-weight:700;font-size:15px}';

const FMT_ONDE = {
  cartao: 'Logo abaixo do resumo de avisos, ao lado do mapa. No celular, aparece logo depois do mapa, antes dos detalhes do lugar.',
  coluna: 'Na coluna de detalhes, junto às informações do lugar escolhido (nível do aviso, horário, riscos).',
  faixa: 'Faixa larga no meio da página, entre o mapa e as explicações dos níveis.',
  outro: 'Formato sob medida: campanha em dias de temporal, região específica ou combinação de espaços.'
};

// código que roda no navegador do anunciante (vira texto)
function previaCliente() {
  var f = document.getElementById('f-anuncie');
  if (!f) return;
  var stage = document.getElementById('pv-stage'), page = document.getElementById('pv-page'), cap = document.getElementById('pv-cap');
  var ONDE = JSON.parse(document.getElementById('pv-onde').textContent);
  var modo = window.matchMedia && matchMedia('(max-width:620px)').matches ? 'm' : 'd';
  var logoUrl = '';
  function val(n) { var e = f.elements[n]; return e ? String(e.value || '').trim() : ''; }
  function fmt() { var r = f.querySelector('input[name=formato]:checked'); return r ? r.value : 'cartao'; }
  function hex(s, d) { return /^#[0-9a-f]{6}$/i.test(s) ? s : d; }
  function claro(h) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.4;
  }
  function el(t, c, txt) { var e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; }
  function host() {
    var s = val('site'); if (!s) return 'seusite.com.br';
    try { return new URL(/^https?:/i.test(s) ? s : 'https://' + s.replace(/^@/, 'instagram.com/')).hostname.replace(/^www\./, ''); } catch (e) { return s.slice(0, 40); }
  }
  function card() {
    var bg = hex(val('adBg'), '#0B1220'), ac = hex(val('adCor'), '#22D3EE');
    var a = el('div', 'ad-crm');
    a.style.setProperty('--ad-bg', bg); a.style.setProperty('--ad-fg', claro(bg) ? '#0B0B0B' : '#FFFFFF');
    a.style.setProperty('--ad-ac', ac); a.style.setProperty('--ad-acfg', claro(ac) ? '#0B0B0B' : '#FFFFFF');
    a.appendChild(el('span', 'ad-crm-l', 'Publicidade'));
    var top = el('span', 'ad-crm-top');
    if (logoUrl) { var i = el('img'); i.src = logoUrl; i.alt = ''; top.appendChild(i); }
    var nm = el('span'); nm.appendChild(el('span', 'ad-crm-name', val('empresa') || 'Sua marca'));
    if (val('adTitulo')) nm.appendChild(el('span', 'ad-crm-tag', val('adTitulo')));
    top.appendChild(nm); a.appendChild(top);
    a.appendChild(el('span', 'ad-crm-text', val('adTexto') || 'Seu texto aparece aqui: conte em uma frase o que você oferece.'));
    var ft = el('span', 'ad-crm-foot'); ft.appendChild(el('span', null, host())); ft.appendChild(el('span', 'ad-crm-btn', val('adCta') || 'Saiba mais')); a.appendChild(ft);
    return a;
  }
  function slot(qual, sel) {
    if (qual !== sel) return null;
    var s = el('div', 'fp-slot'); s.appendChild(el('span', 'fp-tag', 'Seu anúncio')); s.appendChild(card()); return s;
  }
  function bloco(cls, h) { var d = el('div', cls); if (h) d.style.height = h + 'px'; return d; }
  function outro(h, w) { var d = el('div', 'fp-other', 'Outro anunciante'); d.style.height = h + 'px'; if (w) { d.style.width = w + 'px'; d.style.maxWidth = '100%'; } return d; }
  function mapa() {
    var m = el('div', 'fp-map'); m.appendChild(el('b'));
    [['#F2C21B', 34, 40, 180, 150], ['#F07A1F', 52, 55, 120, 100], ['#D32F2F', 58, 62, 60, 50], ['#F2C21B', 22, 70, 140, 120], ['#3a3a3a', 30, 18, 200, 140]].forEach(function (p) {
      var i = el('i'); i.style.background = p[0]; i.style.left = p[1] + '%'; i.style.top = p[2] + '%'; i.style.width = p[3] + 'px'; i.style.height = p[4] + 'px'; m.appendChild(i);
    });
    return m;
  }
  function resumo() { var c = el('div', 'fp-card'); c.appendChild(bloco('fp-b')); c.appendChild(bloco('fp-big')); c.appendChild(bloco('fp-meter')); c.appendChild(bloco('fp-b')); return c; }
  function detalhes() { var c = el('div', 'fp-card'); c.appendChild(bloco('fp-b')); c.appendChild(bloco('fp-h')); c.appendChild(bloco('fp-lv')); for (var k = 0; k < 6; k++) c.appendChild(bloco('fp-b')); return c; }
  function montar() {
    var sel = fmt();
    page.className = 'pv-page' + (modo === 'm' ? ' m' : '');
    page.textContent = '';
    var top = el('div', 'fp-top'); top.appendChild(el('i')); top.appendChild(document.createTextNode('Tempo e Chuva')); top.appendChild(el('s')); page.appendChild(top);
    var g = el('div', 'fp-grid'), add = function (p, n) { if (n) p.appendChild(n); };
    if (modo === 'd') {
      var L = el('div', 'fp-col'), C = el('div', 'fp-col'), R = el('div', 'fp-col');
      L.appendChild(bloco('fp-h')); L.appendChild(bloco('fp-b')); L.appendChild(bloco('fp-b')); L.appendChild(resumo()); add(L, slot('cartao', sel)); L.appendChild(outro(90));
      C.appendChild(mapa()); C.appendChild(bloco('fp-tl'));
      R.appendChild(detalhes()); R.appendChild(outro(250)); add(R, slot('coluna', sel));
      g.appendChild(L); g.appendChild(C); g.appendChild(R); page.appendChild(g);
      var b = el('div', 'fp-band'); b.appendChild(outro(90, 728)); add(b, slot('faixa', sel)); page.appendChild(b);
    } else {
      var M = el('div', 'fp-col');
      M.appendChild(mapa()); M.appendChild(bloco('fp-tl')); add(M, slot('cartao', sel)); M.appendChild(detalhes()); M.appendChild(outro(250)); add(M, slot('coluna', sel));
      M.appendChild(bloco('fp-h')); M.appendChild(resumo()); M.appendChild(outro(110)); add(M, slot('faixa', sel)); M.appendChild(bloco('fp-b'));
      g.appendChild(M); page.appendChild(g);
    }
    var velho = stage.querySelector('.pv-outro'); if (velho) velho.remove();
    if (sel === 'outro') stage.appendChild(el('div', 'pv-outro', 'Formato sob medida: a gente monta a proposta com você.'));
    cap.textContent = ''; cap.appendChild(el('b', null, 'Onde fica: ')); cap.appendChild(document.createTextNode(ONDE[sel] || ''));
    ajustar();
  }
  function ajustar() {
    var W = stage.parentNode.clientWidth;
    stage.classList.toggle('m', modo === 'm');
    if (modo === 'd') {
      var k = W / 960; stage.style.width = W + 'px';
      stage.style.height = Math.ceil(page.scrollHeight * k) + 'px';
      page.style.transform = 'scale(' + k + ')';
    } else {
      var w = Math.min(300, W), km = (w - 16) / 375, H = 560;
      stage.style.width = w + 'px'; stage.style.height = H + 'px';
      var s = page.querySelector('.fp-slot'), y = 0;
      if (s) y = Math.max(0, Math.min(page.scrollHeight * km - (H - 16), s.offsetTop * km - 140));
      page.style.transform = 'translateY(' + (-y) + 'px) scale(' + km + ')';
    }
  }
  var tabs = document.querySelectorAll('.pv-tabs button');
  function marcarTabs() { tabs.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-modo') === modo ? 'true' : 'false'); }); }
  tabs.forEach(function (b) { b.addEventListener('click', function () { modo = b.getAttribute('data-modo'); marcarTabs(); montar(); }); });
  marcarTabs();
  // cartões de formato lá em cima escolhem o formato e levam ao pedido
  document.querySelectorAll('[data-fmt]').forEach(function (b) {
    b.addEventListener('click', function () {
      var r = f.querySelector('input[name=formato][value=' + b.getAttribute('data-fmt') + ']'); if (r) { r.checked = true; montar(); }
      document.querySelectorAll('[data-fmt]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      document.getElementById('pedido').scrollIntoView({ behavior: 'smooth' });
    });
  });
  f.elements.logo.addEventListener('change', function () {
    var fl = f.elements.logo.files[0];
    if (logoUrl) { URL.revokeObjectURL(logoUrl); logoUrl = ''; }
    if (fl && /^image\/(png|jpeg|webp)$/.test(fl.type)) logoUrl = URL.createObjectURL(fl);
    montar();
  });
  var t = 0;
  f.addEventListener('input', function (e) { if (e.target.name === 'logo') return; clearTimeout(t); t = setTimeout(montar, 80); });
  f.addEventListener('change', function (e) { if (e.target.name === 'formato') montar(); });
  window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(ajustar, 120); });
  montar();
}

function paginaAnuncie(base) {
  const r = V.resumo(30);
  const G = L.lugares();
  const aud = r.visualizacoes >= 100
    ? '<div class="feat"><div class="card"><div class="muted">Visualizações nos últimos 30 dias</div><div class="big">' + fmt(r.visualizacoes) + '</div></div><div class="card"><div class="muted">Visitantes únicos</div><div class="big">' + fmt(r.visitantes) + '</div></div>' +
      (r.aparelhos.length ? '<div class="card"><div class="muted">No celular</div><div class="big">' + Math.round(100 * ((r.aparelhos.find((a) => a[0] === 'celular') || [0, 0])[1]) / Math.max(1, r.visualizacoes)) + '%</div></div>' : '') + '</div>'
    : '<p class="sub">O site é novo e a audiência está crescendo. Nos dias de temporal, a procura por avisos de chuva dispara, e é aí que seu anúncio aparece.</p>';
  const radios = FORMATOS.map((f, i) => '<label><input type="radio" name="formato" value="' + f[0] + '"' + (i === 0 ? ' checked' : '') + '>' + esc(f[1]) + '</label>').join('');
  const corpo =
    '<h1>Anuncie no Tempo e Chuva</h1><p class="sub">Sua marca na frente de quem confere os avisos de chuva do INMET para a própria cidade e o próprio bairro: ' + fmt(G.lista.length) + ' municípios e ' + fmt(G.nBairros) + ' bairros e zonas, atualizados de minuto em minuto.</p>' +
    '<h2>Audiência</h2>' + aud +
    '<h2>Formatos</h2><p class="muted" style="margin:0 0 4px">Toque num formato para ver como seu anúncio fica no site.</p><div class="feat">' + FORMATOS.map((f, i) => '<button type="button" class="card" data-fmt="' + f[0] + '" aria-pressed="' + (i === 0 ? 'true' : 'false') + '"><strong>' + esc(f[1]) + '</strong><p class="muted" style="margin:6px 0 0">' + esc(f[2]) + '</p></button>').join('') + '</div>' +
    '<p class="muted">Valores sob consulta, conforme formato, período e região. Todo anúncio leva a marca "Publicidade".</p>' +
    '<h2>Como funciona</h2><ol class="steps"><li>Você monta o anúncio abaixo e vê na hora como ele fica no site.</li><li>A gente responde com a proposta: formato, período e valor.</li><li>Você paga online por Pix ou cartão, pelo Mercado Pago.</li><li>Depois da aprovação do material, o anúncio entra no ar.</li></ol>' +
    '<h2 id="pedido">Monte seu anúncio e peça a proposta</h2>' +
    '<form class="f pedido" id="f-anuncie" novalidate>' +
    '<fieldset class="fa"><legend>Seu anúncio</legend>' +
    '<div><div style="font-weight:600;font-size:15px;margin-bottom:6px">Onde ele aparece</div><div class="fmts">' + radios + '</div></div>' +
    '<div class="two"><label>Empresa ou marca<input name="empresa" required maxlength="60" autocomplete="organization"></label><label>Site ou Instagram<input name="site" maxlength="200" placeholder="opcional"></label></div>' +
    '<label>Logo (PNG, JPG ou WebP, até 400 KB)<input name="logo" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
    '<div class="two"><label>Chamada curta<input name="adTitulo" maxlength="70" placeholder="Ex.: Entrega em toda BH"></label><label>Texto do botão<input name="adCta" maxlength="24" placeholder="Saiba mais"></label></div>' +
    '<label>Texto do anúncio<textarea name="adTexto" maxlength="160" style="min-height:76px" placeholder="Uma frase sobre o que você oferece"></textarea></label>' +
    '<div class="two"><label>Cor de fundo<input name="adBg" type="color" value="#0B1220"></label><label>Cor do botão<input name="adCor" type="color" value="#22D3EE"></label></div>' +
    '</fieldset>' +
    '<div class="pv" aria-label="Prévia do anúncio no site"><div class="pv-h"><strong>Como fica no site</strong><span class="pv-tabs" role="group" aria-label="Aparelho"><button type="button" data-modo="d">Computador</button><button type="button" data-modo="m">Celular</button></span></div>' +
    '<div class="pv-stage" id="pv-stage" aria-hidden="true"><div class="pv-page" id="pv-page"></div></div><p class="pv-cap" id="pv-cap"></p>' +
    '<p class="muted" style="margin:6px 0 0;font-size:13px">Prévia ilustrativa: o mapa e os textos ao redor mudam conforme os avisos do momento. A logo fica só no seu aparelho até você enviar.</p></div>' +
    '<fieldset class="fc"><legend>Seus dados</legend>' +
    '<div class="two"><label>Seu nome<input name="nome" required maxlength="100" autocomplete="name"></label><label>WhatsApp<input name="whats" type="tel" required maxlength="30" autocomplete="tel" placeholder="(31) 99999-9999"></label></div>' +
    '<div class="two"><label>E-mail<input name="email" type="email" required maxlength="160" autocomplete="email"></label><label>Período<select name="periodo">' + PERIODOS.map((p) => '<option value="' + p[0] + '">' + p[1] + '</option>').join('') + '</select></label></div>' +
    '<label>Cidades ou estados de interesse<input name="regiao" maxlength="200" placeholder="Ex.: Belo Horizonte e região, todo o Brasil"></label>' +
    '<label>Mensagem<textarea name="mensagem" maxlength="2000" placeholder="Conte sobre a campanha (opcional)"></textarea></label>' +
    '<label class="hp" aria-hidden="true">Não preencha<input name="website" tabindex="-1" autocomplete="off"></label>' +
    '<label class="chk"><input type="checkbox" name="aceite" required> <span>Aceito ser contatado sobre esta proposta e li a <a href="/privacidade">política de privacidade</a>.</span></label>' +
    '<button class="btn map" type="submit">Enviar pedido</button><p id="f-msg" class="muted" role="status"></p></fieldset></form>' +
    '<script type="application/json" id="pv-onde">' + JSON.stringify(FMT_ONDE).replace(/</g, '\\u003c') + '</script>';
  const envio = "(function(){var f=document.getElementById('f-anuncie'),m=document.getElementById('f-msg');if(!f)return;f.addEventListener('submit',function(e){e.preventDefault();" +
    "var d={};['empresa','nome','email','whats','site','regiao','periodo','mensagem','website','adTitulo','adTexto','adCta','adBg','adCor'].forEach(function(k){d[k]=(f.elements[k]&&f.elements[k].value||'').trim()});" +
    "var fr=f.querySelector('input[name=formato]:checked');d.formato=fr?fr.value:'cartao';d.aceite=f.elements.aceite.checked;" +
    "if(!d.empresa||!d.nome||!/^\\S+@\\S+\\.\\S+$/.test(d.email)||d.whats.replace(/\\D/g,'').length<10){m.className='erro';m.textContent='Preencha empresa, nome, e-mail e WhatsApp com DDD.';return}" +
    "if(!d.aceite){m.className='erro';m.textContent='Marque o aceite para enviar.';return}" +
    "var b=f.querySelector('button[type=submit]');b.disabled=true;m.className='muted';m.textContent='Enviando…';" +
    "function go(){fetch('/api/anuncie',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)}).then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})}).then(function(x){if(x.ok){var fc=f.querySelector('.fc');fc.innerHTML='<legend>Pedido recebido</legend><p class=\"big\" style=\"font-size:22px;margin:0\">Obrigado!</p><p class=\"sub\" style=\"margin:0\">Vamos responder com a proposta pelo WhatsApp ou e-mail informados. O anúncio que você montou já foi junto com o pedido.</p>'}else{b.disabled=false;m.className='erro';m.textContent=x.j.erro||'Não foi possível enviar agora.'}}).catch(function(){b.disabled=false;m.className='erro';m.textContent='Sem conexão. Tente de novo.'})}" +
    "var fl=f.elements.logo.files[0];if(!fl)return go();if(fl.size>400*1024||!/^image\\/(png|jpeg|webp)$/.test(fl.type)){b.disabled=false;m.className='erro';m.textContent='A logo precisa ser PNG, JPG ou WebP com até 400 KB.';return}" +
    "var rd=new FileReader();rd.onload=function(){d.logo=rd.result;go()};rd.onerror=function(){b.disabled=false;m.className='erro';m.textContent='Não deu para ler a logo.'};rd.readAsDataURL(fl)})})();";
  return P.pagina({
    title: 'Anuncie no Tempo e Chuva', desc: 'Anuncie para quem confere os avisos de chuva do INMET por cidade e bairro. Monte o anúncio, veja como fica no site e peça a proposta.',
    canonical: base + '/anuncie', corpo: corpo, css: CSS_PUB + A.CSS + CSS_PREVIA, extraJs: envio + '(' + previaCliente.toString() + ')();'
  });
}

function paginaPrivacidade(base) {
  const contato = process.env.SITE_CONTATO ? ' Para pedir acesso, correção ou exclusão dos seus dados, escreva para ' + esc(process.env.SITE_CONTATO) + '.' : '';
  const corpo = '<h1>Privacidade</h1><p class="sub">O que o Tempo e Chuva registra e por quê.</p>' +
    '<div class="card"><h2 style="margin-top:4px">Visitas</h2><p>Para medir a audiência, entender de onde vêm os visitantes e cobrar os anunciantes de forma justa, cada visita registra: data e hora, endereço IP, cidade/estado ou país aproximados e o provedor de internet (calculados no nosso servidor a partir do IP, com as bases gratuitas da DB-IP, sem enviar o IP a ninguém), a página aberta, de onde você veio (buscador, rede social, outro site ou link direto), o termo buscado quando o buscador informa, o tipo de aparelho, sistema, modelo e navegador, o tamanho da tela, o idioma e o fuso horário do navegador, e um identificador aleatório guardado no seu navegador para contar visitantes únicos. Também registramos o texto dos botões e links em que você clica (por exemplo, a cidade aberta no mapa), um sinal por minuto enquanto a página está aberta (para saber quantas pessoas estão no site e por quanto tempo), quando um anúncio aparece na tela e quando alguém clica nele. Nada do que você digita nos campos é registrado.</p>' +
    '<p>O IP e o identificador ficam guardados por ' + V.DIAS_IP + ' dias e depois são apagados; continuam só os totais, sem identificar ninguém. Esses dados não são vendidos nem repassados a anunciantes, que recebem apenas números agregados.</p></div>' +
    '<div class="card"><h2 style="margin-top:4px">Notificações</h2><p>Se você ativar alertas no navegador, guardamos o endereço técnico da inscrição e os lugares escolhidos, só para enviar os avisos. Dá para desligar a qualquer momento no mesmo botão.</p></div>' +
    '<div class="card"><h2 style="margin-top:4px">Anunciantes</h2><p>Quem pede proposta informa empresa, nome, e-mail, WhatsApp e, se quiser, a logo. Esses dados são usados só para responder e cuidar do contrato. Pagamentos são processados pelo Mercado Pago; o site não recebe nem guarda dados de cartão.</p></div>' +
    '<div class="card"><h2 style="margin-top:4px">Leitor de CNPJ (anúncio do Preggos)</h2><p>Quando você digita um CNPJ no anúncio do Preggos, o CNPJ e um identificador aleatório do seu navegador são enviados ao Preggos, anunciante desse espaço, para mostrar quantas licitações abertas combinam com a empresa. O Preggos guarda a consulta (dados públicos da empresa) para contato comercial, e o Tempo e Chuva também anota o CNPJ consultado junto com a visita. Nenhum nome, telefone ou e-mail é pedido nem enviado.</p></div>' +
    (require('./adsense').cliente() ? '<div class="card"><h2 style="margin-top:4px">Anúncios do Google</h2><p>Parte dos anúncios do site é exibida pelo Google AdSense. O Google e seus parceiros usam cookies e identificadores do navegador para mostrar anúncios, medir resultados e, se você permitir, personalizar os anúncios com base nas suas visitas a este e a outros sites. O Tempo e Chuva não tem acesso a esses cookies. Veja <a href="https://policies.google.com/technologies/partner-sites?hl=pt-BR" target="_blank" rel="noopener">como o Google usa os dados de sites parceiros</a> e desligue a personalização em <a href="https://adssettings.google.com/" target="_blank" rel="noopener">Minha Central de Anúncios</a>.</p></div>' : '') +
    '<p class="muted">Base legal: legítimo interesse (medição de audiência e segurança do site) e execução de contrato (anunciantes), conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).' + contato + '</p>';
  return P.pagina({ title: 'Privacidade · Tempo e Chuva', desc: 'O que o Tempo e Chuva registra sobre visitas, notificações e anunciantes, e por quanto tempo.', canonical: base + '/privacidade', corpo: corpo });
}

// ---------- pedido de anunciante ----------
const LIMITE_PEDIDOS = new Map();
function receberPedido(req, corpo) {
  const ip = V.ipDe(req);
  const l = LIMITE_PEDIDOS.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - l.t > 3600000) { l.n = 0; l.t = Date.now(); }
  if (++l.n > 5) return { status: 429, erro: 'Muitos pedidos deste endereço. Tente mais tarde.' };
  LIMITE_PEDIDOS.set(ip, l);
  if (corpo.website) return { status: 200, ok: true }; // robô (campo escondido preenchido)
  const t = (k, n) => String(corpo[k] == null ? '' : corpo[k]).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const lead = {
    id: novoId(6), criado: new Date().toISOString(), status: 'novo', origem: 'site', ip: ip,
    empresa: t('empresa', 120), nome: t('nome', 100), email: t('email', 160), whats: t('whats', 30), site: t('site', 200),
    formato: FORMATO[corpo.formato] ? corpo.formato : 'outro', regiao: t('regiao', 200), periodo: ['1', '3', '6', '12'].indexOf(String(corpo.periodo)) >= 0 ? String(corpo.periodo) : '1',
    mensagem: String(corpo.mensagem == null ? '' : corpo.mensagem).slice(0, 2000),
    adUrl: A.urlOk(/^https?:/i.test(t('site', 200)) ? t('site', 200) : (t('site', 200) && /\./.test(t('site', 200)) && !/\s/.test(t('site', 200)) ? 'https://' + t('site', 200) : '')), adTitulo: t('adTitulo', 70), adTexto: t('adTexto', 160), adCta: t('adCta', 24), adBg: A.hexOk(corpo.adBg) || '#0B1220', adCor: A.hexOk(corpo.adCor) || '#22D3EE', valor: 0, inicio: '', fim: '', notas: '', token: novoId(12), historico: []
  };
  if (!lead.empresa || !lead.nome || !/^\S+@\S+\.\S+$/.test(lead.email) || soDig(lead.whats).length < 10) return { status: 400, erro: 'Preencha empresa, nome, e-mail e WhatsApp com DDD.' };
  if (corpo.aceite !== true) return { status: 400, erro: 'Marque o aceite para enviar.' };
  if (corpo.logo) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(corpo.logo));
    if (!m) return { status: 400, erro: 'A logo precisa ser PNG, JPG ou WebP.' };
    const buf = Buffer.from(m[2], 'base64');
    const sig = { png: [0x89, 0x50, 0x4e, 0x47], jpeg: [0xff, 0xd8, 0xff], webp: [0x52, 0x49, 0x46, 0x46] }[m[1]];
    if (buf.length > 400 * 1024 || !sig.every((b, i) => buf[i] === b)) return { status: 400, erro: 'A logo precisa ser PNG, JPG ou WebP com até 400 KB.' };
    const nome = lead.id + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
    fs.mkdirSync(path.join(DIR, 'logos'), { recursive: true });
    fs.writeFileSync(path.join(DIR, 'logos', nome), buf);
    lead.logo = nome;
  }
  lead.historico.push({ t: lead.criado, txt: 'Pedido recebido pelo site' });
  const ls = leads(); ls.unshift(lead); salvar('leads.json', ls);
  return { status: 200, ok: true };
}

// ---------- Mercado Pago ----------
const MP = () => process.env.MP_ACCESS_TOKEN || '';
function mpPedido(metodo, rota, corpo, chave) {
  return new Promise((ok, falha) => {
    const b = corpo ? Buffer.from(JSON.stringify(corpo)) : null;
    const h = { authorization: 'Bearer ' + MP(), 'content-type': 'application/json' };
    if (b) h['content-length'] = b.length;
    if (chave) h['x-idempotency-key'] = chave;
    const r = https.request({ host: 'api.mercadopago.com', path: rota, method: metodo, headers: h, timeout: 15000 }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch (e) { /* ignore */ } if (res.statusCode >= 200 && res.statusCode < 300 && j) ok(j); else falha(new Error('Mercado Pago ' + res.statusCode + ': ' + t.slice(0, 200))); });
    });
    r.on('timeout', () => r.destroy(new Error('Mercado Pago demorou')));
    r.on('error', falha);
    if (b) r.write(b);
    r.end();
  });
}
async function linkPagamento(lead, base) {
  if (!MP()) throw new Error('Pagamento online não configurado (MP_ACCESS_TOKEN).');
  if (!(lead.valor > 0)) throw new Error('Defina o valor da proposta antes.');
  const pref = await mpPedido('POST', '/checkout/preferences', {
    items: [{ id: lead.id, title: 'Anúncio Tempo e Chuva: ' + (FORMATO[lead.formato] || 'anúncio') + ' (' + lead.periodo + ' ' + (lead.periodo === '1' ? 'mês' : 'meses') + ')', quantity: 1, currency_id: 'BRL', unit_price: lead.valor }],
    payer: { name: lead.nome, email: lead.email },
    external_reference: lead.id,
    back_urls: { success: base + '/proposta/' + lead.token + '?pg=ok', pending: base + '/proposta/' + lead.token + '?pg=pendente', failure: base + '/proposta/' + lead.token + '?pg=falhou' },
    auto_return: 'approved',
    notification_url: base + '/api/pagamento/mp',
    statement_descriptor: 'TEMPOECHUVA'
  }, 'pref-' + lead.id + '-' + Math.round(lead.valor * 100));
  return /^TEST-/.test(MP()) && pref.sandbox_init_point ? pref.sandbox_init_point : pref.init_point;
}
function marcarPago(leadId, valor, pagId, origem) {
  const ls = leads(); const l = ls.find((x) => x.id === leadId);
  if (!l) return false;
  if (l.pagamentoId === pagId && l.status !== 'proposta') return true;
  l.status = ['no_ar', 'encerrado'].indexOf(l.status) >= 0 ? l.status : 'pago';
  l.pagoEm = new Date().toISOString(); l.pagamentoId = pagId; l.valorPago = valor;
  l.historico.push({ t: l.pagoEm, txt: 'Pagamento aprovado: ' + brl(valor) + (origem === 'mercadopago' ? ' (Mercado Pago ' + pagId + ')' : ' (marcado à mão)') });
  salvar('leads.json', ls);
  const fs2 = lancs();
  if (!fs2.some((x) => x.pagamentoId && x.pagamentoId === pagId)) {
    fs2.unshift({ id: novoId(5), tipo: 'receita', desc: 'Anúncio ' + l.empresa, valor: valor, data: hojeBR(), status: 'pago', lead: l.id, origem: origem, pagamentoId: pagId });
    salvar('financeiro.json', fs2);
  }
  return true;
}
// aviso do Mercado Pago: confere a assinatura (se MP_WEBHOOK_SECRET) e busca o pagamento na API antes de acreditar
async function avisoPagamento(req, url, corpoTxt) {
  let corpo = {}; try { corpo = JSON.parse(corpoTxt || '{}'); } catch (e) { corpo = {}; }
  const q = new URL(url, 'http://x').searchParams;
  const tipo = corpo.type || q.get('type') || q.get('topic');
  const id = String((corpo.data && corpo.data.id) || q.get('data.id') || q.get('id') || '').replace(/[^\w-]/g, '');
  if (tipo !== 'payment' || !id || !MP()) return 200;
  const seg = process.env.MP_WEBHOOK_SECRET;
  if (seg) {
    const sig = String(req.headers['x-signature'] || ''), rid = String(req.headers['x-request-id'] || '');
    const p = {}; sig.split(',').forEach((s) => { const [k, v] = s.split('='); if (k && v) p[k.trim()] = v.trim(); });
    const manifesto = 'id:' + id.toLowerCase() + ';request-id:' + rid + ';ts:' + p.ts + ';';
    const esperado = crypto.createHmac('sha256', seg).update(manifesto).digest('hex');
    if (!p.v1 || p.v1.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(p.v1), Buffer.from(esperado))) return 401;
  }
  const pg = await mpPedido('GET', '/v1/payments/' + encodeURIComponent(id));
  if (pg.status === 'approved' && pg.external_reference) marcarPago(String(pg.external_reference), Number(pg.transaction_amount) || 0, String(pg.id), 'mercadopago');
  return 200;
}

function paginaProposta(lead, base, q) {
  const pago = ['pago', 'no_ar', 'encerrado'].indexOf(lead.status) >= 0;
  const msg = q.get('pg') === 'ok' || pago ? '<div class="card ok"><strong>Pagamento recebido.</strong> Obrigado! Seu anúncio entra no ar depois da aprovação do material.</div>'
    : q.get('pg') === 'pendente' ? '<div class="card">Pagamento em análise. Assim que for aprovado, você recebe a confirmação.</div>'
    : q.get('pg') === 'falhou' ? '<div class="card"><span class="erro">O pagamento não foi concluído.</span> Pode tentar de novo abaixo.</div>' : '';
  const wa = process.env.SITE_WHATSAPP ? '<a class="btn wa" href="' + esc(waDe(process.env.SITE_WHATSAPP, 'Olá! Sobre a proposta de anúncio da ' + lead.empresa)) + '" target="_blank" rel="noopener">Falar no WhatsApp</a>' : '';
  const pagar = pago ? '' : lead.valor > 0 && MP() ? '<form method="post" action="/proposta/' + esc(lead.token) + '/pagar"><button class="btn map" type="submit">Pagar ' + brl(lead.valor) + ' com Pix ou cartão</button></form>'
    : '<p class="muted">O pagamento online desta proposta ainda não está disponível. ' + (wa ? 'Fale com a gente pelo WhatsApp.' : 'Responda à mensagem que você recebeu.') + '</p>';
  const corpo = '<h1>Proposta de anúncio</h1><p class="sub">' + esc(lead.empresa) + '</p>' + msg +
    '<div class="card"><dl><dt>Formato</dt><dd>' + esc(FORMATO[lead.formato] || lead.formato) + '</dd><dt>Período</dt><dd>' + esc((PERIODOS.find((p) => p[0] === lead.periodo) || ['', lead.periodo])[1]) + (lead.inicio ? ', de ' + esc(lead.inicio.split('-').reverse().join('/')) + (lead.fim ? ' a ' + esc(lead.fim.split('-').reverse().join('/')) : '') : '') + '</dd>' +
    (lead.regiao ? '<dt>Região</dt><dd>' + esc(lead.regiao) + '</dd>' : '') + '<dt>Valor</dt><dd><strong>' + (lead.valor > 0 ? brl(lead.valor) : 'a definir') + '</strong></dd></dl></div>' +
    '<div class="row">' + pagar + wa + '</div><p class="muted">Pagamento processado pelo Mercado Pago. O Tempo e Chuva não recebe dados do seu cartão.</p>';
  return P.pagina({ title: 'Proposta de anúncio · Tempo e Chuva', desc: 'Proposta de anúncio.', canonical: base + '/anuncie', corpo: corpo, css: CSS_PUB, noindex: true, semContagem: true });
}

// ---------- telas da central ----------
const CSS_ADM = A.CSS + require('./globo').CSS + require('./online').CSS + 'main{max-width:1240px}header div{max-width:1240px}.adm-nav{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 18px}.adm-nav a{padding:8px 14px;border-radius:999px;border:1px solid var(--line);text-decoration:none;color:var(--soft);font-weight:600;font-size:14px}.adm-nav a.on{background:var(--ink);color:var(--ink-fg);border-color:var(--ink)}' +
  '.kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr));gap:10px;margin:0 0 14px}.kpis .card{margin:0}.kpi{font-size:28px;font-weight:900;letter-spacing:-.02em;line-height:1.1}.kpis .muted{font-size:13px}' +
  '.cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px}.cols .card{margin:0}.bars{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:7px}.bars li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;font-size:14px}.bars li span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
  '.bars li i{grid-column:1/-1;height:6px;border-radius:9px;background:var(--line);overflow:hidden;display:block}.bars li i b{display:block;height:100%;background:var(--ink);border-radius:9px}' +
  '.tbl{width:100%;border-collapse:collapse;font-size:14px}.tbl th,.tbl td{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:top}.tbl th{color:var(--muted);font-weight:600;font-size:12.5px;text-transform:uppercase;letter-spacing:.04em}.tbl td.n{text-align:right;white-space:nowrap}.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:16px;background:var(--card)}' +
  '.tag{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid var(--line2);white-space:nowrap}.t-novo{background:#2563EB;color:#fff;border-color:#2563EB}.t-pago,.t-no_ar{background:#16A34A;color:#fff;border-color:#16A34A}.t-proposta{background:#F2C21B;color:#000;border-color:#F2C21B}.t-perdido{opacity:.6}.t-robo{background:rgba(249,115,22,.14);color:#EA580C;border-color:rgba(249,115,22,.5);font-size:11px;padding:1px 7px;margin-left:4px}.t-vpn{background:rgba(124,58,237,.12);color:#7C3AED;border-color:rgba(124,58,237,.45);font-size:11px;padding:1px 7px;margin-top:3px;white-space:normal}.tbl .org{display:inline-block;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}' +
  'form.f{display:grid;gap:10px}form.f label{display:grid;gap:5px;font-weight:600;font-size:14px}form.f input,form.f select,form.f textarea{font:inherit;color:var(--text);background:var(--card2);border:1px solid var(--line2);border-radius:10px;padding:9px 11px;min-height:42px;width:100%}form.f textarea{min-height:90px}.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:10px}' +
  '.filtros{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:0 0 12px}.filtros label{display:grid;gap:4px;font-size:13px;color:var(--muted)}.filtros input,.filtros select{font:inherit;color:var(--text);background:var(--card2);border:1px solid var(--line2);border-radius:10px;padding:8px 10px;min-height:40px}' +
  '.chart{width:100%;height:auto;display:block}.chart rect{fill:var(--ink)}.chart .d{fill:#F07A1F}.chart text{fill:var(--muted);font-size:10px}.erro{color:#F87171}.ok{border-color:#22C55E}.logo-prev{max-width:180px;max-height:90px;border-radius:10px;background:#fff;padding:6px}.pg{display:flex;gap:8px;margin:12px 0}';

function tela(base, aba, titulo, corpo) {
  const abas = [['', 'Visão geral'], ['/visitas', 'Visitas'], ['/crm', 'Anunciantes (CRM)'], ['/financeiro', 'Financeiro']];
  const nav = '<nav class="adm-nav">' + abas.map((a) => '<a href="' + esc(base + a[0]) + '"' + (a[0] === aba ? ' class="on" aria-current="page"' : '') + '>' + a[1] + '</a>').join('') + '<a href="' + esc(base + '/sair') + '">Sair</a></nav>';
  return P.pagina({ title: titulo + ' · Central', desc: 'Central', canonical: '/', corpo: '<h1 style="font-size:30px">' + esc(titulo) + '</h1>' + nav + corpo, css: CSS_ADM, noindex: true, semContagem: true });
}
function telaLogin(base, erro) {
  const corpo = '<h1 style="font-size:30px">Entrar</h1><form class="f card" method="post" action="' + esc(base) + '/entrar" style="max-width:420px">' +
    '<label>E-mail<input type="email" name="email" autocomplete="username" required autofocus></label>' +
    '<label>Senha<input type="password" name="senha" autocomplete="current-password" required></label>' +
    (erro ? '<p class="erro">' + esc(erro) + '</p>' : '') + '<button class="btn map" type="submit">Entrar</button></form>';
  return P.pagina({ title: 'Entrar', desc: 'Entrar', canonical: '/', corpo: corpo, css: CSS_ADM, noindex: true, semContagem: true });
}
const barras = (lista, total, n) => '<ul class="bars">' + (lista.length ? lista.slice(0, n || 10).map(([k, v]) => '<li><span title="' + esc(k) + '">' + esc(k) + '</span><span>' + fmt(v) + (total ? ' · ' + Math.round((100 * v) / total) + '%' : '') + '</span><i><b style="width:' + Math.max(2, Math.round((100 * v) / Math.max(1, lista[0][1]))) + '%"></b></i></li>').join('') : '<li class="muted">Sem dados ainda.</li>') + '</ul>';
const MEIO = { busca: 'Busca (Google e outros)', social: 'Redes sociais', direto: 'Link direto / app', site: 'Outros sites', campanha: 'Campanhas (utm)', interno: 'Navegação interna' };

function grafico(serie, chave, chave2) {
  const W = 760, H = 170, pad = 22, n = serie.length || 1;
  const max = Math.max(1, ...serie.map((s) => Math.max(s[chave] || 0, chave2 ? s[chave2] || 0 : 0)));
  const bw = (W - pad * 2) / n;
  let g = '';
  serie.forEach((s, i) => {
    const x = pad + i * bw, h1 = ((s[chave] || 0) / max) * (H - 40);
    if (chave2) {
      const h2 = ((s[chave2] || 0) / max) * (H - 40);
      g += '<rect x="' + (x + bw * 0.12).toFixed(1) + '" y="' + (H - 20 - h1).toFixed(1) + '" width="' + (bw * 0.36).toFixed(1) + '" height="' + h1.toFixed(1) + '" rx="2"><title>' + esc(s.rot) + ': ' + brl(s[chave]) + '</title></rect>';
      g += '<rect class="d" x="' + (x + bw * 0.52).toFixed(1) + '" y="' + (H - 20 - h2).toFixed(1) + '" width="' + (bw * 0.36).toFixed(1) + '" height="' + h2.toFixed(1) + '" rx="2"><title>' + esc(s.rot) + ': ' + brl(s[chave2]) + '</title></rect>';
    } else g += '<rect x="' + (x + bw * 0.15).toFixed(1) + '" y="' + (H - 20 - h1).toFixed(1) + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + Math.max(h1, 0).toFixed(1) + '" rx="2"><title>' + esc(s.rot) + ': ' + fmt(s[chave]) + '</title></rect>';
    if (n <= 14 || i % Math.ceil(n / 10) === 0) g += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(s.curto) + '</text>';
  });
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gráfico">' + g + '</svg>';
}

function caixa() {
  const fs2 = lancs(), mes = hojeBR().slice(0, 7), ano = mes.slice(0, 4);
  const soma = (f) => fs2.filter(f).reduce((a, x) => a + (x.valor || 0), 0);
  const aReceberLeads = leads().filter((l) => l.status === 'proposta' && l.valor > 0).reduce((a, l) => a + l.valor, 0);
  return {
    recebidoMes: soma((x) => x.tipo === 'receita' && x.status === 'pago' && (x.data || '').startsWith(mes)),
    recebidoAno: soma((x) => x.tipo === 'receita' && x.status === 'pago' && (x.data || '').startsWith(ano)),
    despesasMes: soma((x) => x.tipo === 'despesa' && (x.data || '').startsWith(mes)),
    aReceber: soma((x) => x.tipo === 'receita' && x.status !== 'pago') + aReceberLeads,
    lista: fs2
  };
}

function telaGeral(base, q) {
  const d = [1, 7, 30, 90].indexOf(+q.get('d')) >= 0 ? +q.get('d') : 7;
  const r = V.resumo(d), cx = caixa(), ls = leads();
  const ext = r.meios.reduce((a, m) => a + m[1], 0);
  const per = '<div class="filtros">' + [1, 7, 30, 90].map((n) => '<a class="btn' + (n === d ? ' map' : '') + '" href="' + esc(base) + '?d=' + n + '">' + (n === 1 ? 'Hoje' : n + ' dias') + '</a>').join('') + '</div>';
  const kpi = (rot, val, sub) => '<div class="card"><div class="muted">' + rot + '</div><div class="kpi">' + val + '</div>' + (sub ? '<div class="muted">' + sub + '</div>' : '') + '</div>';
  const serie = r.serie.map((s) => ({ views: s.views, rot: s.dia.split('-').reverse().join('/'), curto: s.dia.slice(8) + '/' + s.dia.slice(5, 7) }));
  const corpo = per + '<div class="kpis">' + kpi('Visualizações', fmt(r.visualizacoes), d === 1 ? 'hoje' : 'em ' + d + ' dias') + kpi('Visitantes únicos', fmt(r.visitantes)) + kpi('Hoje', fmt(r.hoje), fmt(r.hojeVisitantes) + ' visitantes') +
    kpi('Pedidos novos', fmt(ls.filter((l) => l.status === 'novo').length), fmt(ls.length) + ' no CRM') + kpi('Recebido no mês', brl(cx.recebidoMes)) + kpi('A receber', brl(cx.aReceber)) + '</div>' +
    require('./online').bloco(base) +
    require('./globo').bloco(d) +
    (d > 1 ? '<div class="card"><strong>Visualizações por dia</strong>' + grafico(serie, 'views') + '</div>' : '') +
    '<div class="cols">' +
    '<div class="card"><strong>De onde vêm</strong>' + barras(r.meios.map(([k, v]) => [MEIO[k] || k, v]), ext) + '</div>' +
    '<div class="card"><strong>Origem detalhada</strong>' + barras(r.fontes, ext) + '</div>' +
    '<div class="card"><strong>O que buscaram</strong>' + barras(r.termos) + '<p class="muted" style="margin:8px 0 0">O Google não repassa o termo buscado; ele aparece quando o buscador informa ou via utm_term. Para os termos do Google, use o Search Console.</p></div>' +
    '<div class="card"><strong>Páginas mais abertas</strong>' + barras(r.paginas) + '</div>' +
    '<div class="card"><strong>Cidades dos visitantes</strong>' + barras(r.cidades) + '<p class="muted" style="margin:8px 0 0">' + (r.cidades.length ? '' : (require('./geoip').pronto() ? 'Ainda sem visitas no período. ' : 'A base de localização está sendo baixada; aparece em alguns minutos. ')) + 'Cidade aproximada pelo IP (a de provedor pode ser a cidade vizinha). ' + esc(require('./geoip').CREDITO) + '.</p></div>' +
    '<div class="card"><strong>Aparelhos</strong>' + barras(r.aparelhos, r.visualizacoes) + '<strong style="display:block;margin-top:12px">Sistemas</strong>' + barras(r.sistemas, r.visualizacoes, 6) + '</div>' +
    '</div>';
  return tela(base, '', 'Visão geral', corpo);
}

function filtrarVisitas(q) {
  const d = [1, 7, 30, 90].indexOf(+q.get('d')) >= 0 ? +q.get('d') : 1;
  const meio = q.get('meio') || '', busca = (q.get('q') || '').toLowerCase().slice(0, 80), tipo = q.get('ev') || 'view', quem = ['p', 'r'].indexOf(q.get('quem')) >= 0 ? q.get('quem') : '';
  const evs = V.eventos(d).filter((e) => {
    if (!(tipo === 'todos' ? e.ev !== 'pulse' : e.ev === tipo) || (meio && e.meio !== meio)) return false;
    const rd = e.ip ? GEO.asn(e.ip) : null;
    if (quem && (quem === 'r') !== !!(rd && rd.dc)) return false;
    return !busca || [e.ip, e.p, e.fonte, e.ref, e.q, e.geo && e.geo.c, e.geo && e.geo.e, e.geo && GEO.paisNome(e.geo.p), rd && rd.org, rd && 'as' + rd.n, e.ad, e.k, e.emp, e.cnpj, e.v].some((x) => x && String(x).toLowerCase().indexOf(busca) >= 0);
  });
  return { d: d, meio: meio, busca: busca, tipo: tipo, quem: quem, evs: evs };
}
const hora = (t) => new Date(t - 3 * 3600000).toISOString().replace('T', ' ').slice(0, 19).split(' ').map((s, i) => (i ? s : s.split('-').reverse().join('/'))).join(' ');
// local do IP em duas linhas: cidade e estado/região; país por extenso embaixo
function localHtml(g) {
  if (!g || !(g.c || g.e || g.p)) return '–';
  const l1 = g.p === 'BR' ? (g.c ? g.c + ' / ' + g.e : g.e ? 'Estado: ' + g.e : 'Brasil') : [g.c, g.e && g.e !== g.c ? g.e : ''].filter(Boolean).join(', ') || GEO.paisNome(g.p);
  return esc(l1) + '<div class="muted">' + esc(GEO.paisNome(g.p) + (g.p ? ' (' + g.p + ')' : '')) + '</div>';
}
// provedor/rede do IP (ASN) e se é rede de servidor: acesso daí quase sempre é robô
function redeHtml(ip) {
  const rd = ip ? GEO.asn(ip) : null;
  if (!rd) return '<span class="muted">' + (ip && !GEO.prontoAsn() ? 'base baixando…' : '–') + '</span>';
  return '<span class="org" title="' + esc(rd.org) + '">' + esc(rd.org || 'AS' + rd.n) + '</span><div class="muted">AS' + rd.n + (rd.dc ? ' <span class="tag t-robo" title="Rede de servidor ou nuvem: acesso daqui quase sempre é robô (pré-visualização de link, verificador de anúncio, rastreador), mesmo com cara de celular">servidor · provável robô</span>' : '') + '</div>';
}
function aparelhoHtml(e) {
  const extra = [e.lg, e.tz, e.tela].filter(Boolean).join(' · ');
  const fuso = GEO.fusoNaoBate(e.tz, e.geo && e.geo.p);
  return esc(e.dev || '–') + (e.so ? '<div class="muted">' + esc([e.mod, e.ver || e.so, e.nav].filter(Boolean).join(' · ')) + '</div>' : '') + (extra ? '<div class="muted">' + esc(extra) + '</div>' : '') + (fuso ? '<div><span class="tag t-vpn">' + esc(fuso) + '</span></div>' : '');
}
const EV = { view: 'Visita', ad: 'Clique em anúncio', adv: 'Anúncio visto', clk: 'Clique', cnpj: 'CNPJ consultado', pulse: 'Presença' };

function telaVisitas(base, q) {
  const f = filtrarVisitas(q);
  const pag = Math.max(1, parseInt(q.get('pag') || '1', 10) || 1), por = 100;
  const pedaco = f.evs.slice((pag - 1) * por, pag * por);
  const qs = (o) => { const p = new URLSearchParams({ d: f.d, meio: f.meio, q: f.busca, ev: f.tipo, quem: f.quem }); Object.keys(o).forEach((k) => p.set(k, o[k])); return p.toString(); };
  const corpo = '<form class="filtros" method="get" action="' + esc(base) + '/visitas">' +
    '<label>Período<select name="d">' + [[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([v, t]) => '<option value="' + v + '"' + (v === f.d ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label>Origem<select name="meio"><option value="">Todas</option>' + Object.keys(MEIO).map((k) => '<option value="' + k + '"' + (k === f.meio ? ' selected' : '') + '>' + MEIO[k] + '</option>').join('') + '</select></label>' +
    '<label>Tipo<select name="ev">' + [['view', 'Visitas'], ['ad', 'Cliques em anúncio'], ['adv', 'Anúncios vistos'], ['clk', 'Cliques no site'], ['cnpj', 'CNPJs consultados'], ['todos', 'Tudo (sem os sinais de presença)']].map(([v, t]) => '<option value="' + v + '"' + (v === f.tipo ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label>Quem<select name="quem">' + [['', 'Todos'], ['p', 'Só pessoas'], ['r', 'Só servidores / robôs']].map(([v, t]) => '<option value="' + v + '"' + (v === f.quem ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label>Procurar (IP, página, cidade, país, provedor…)<input name="q" value="' + esc(f.busca) + '"></label><button class="btn" type="submit">Filtrar</button>' +
    '<a class="btn" href="' + esc(base) + '/visitas.csv?' + esc(qs({})) + '">Baixar CSV</a></form>' +
    '<p class="muted">' + fmt(f.evs.length) + ' registros. IPs com mais de ' + V.DIAS_IP + ' dias são apagados automaticamente.</p>' +
    '<div class="scroll"><table class="tbl"><thead><tr><th>Quando</th><th>IP</th><th>Local aprox.</th><th>Provedor</th><th>Origem</th><th>Busca / link</th><th>Página</th><th>Aparelho</th>' + (f.tipo !== 'view' ? '<th>Evento</th>' : '') + '</tr></thead><tbody>' +
    (pedaco.length ? pedaco.map((e) => '<tr><td>' + esc(hora(e.t)) + '</td><td>' + ((e.v || e.ip) ? '<a href="' + esc(base) + '/pessoa?id=' + encodeURIComponent(e.v || e.ip) + '" title="Ficha do visitante">' + esc(e.ip || '(apagado)') + '</a>' : esc(e.ip || '(apagado)')) + '</td><td>' + localHtml(e.geo) + '</td><td>' + redeHtml(e.ip) + '</td><td>' + esc(e.fonte) + '<div class="muted">' + esc(MEIO[e.meio] || e.meio) + '</div></td>' +
      '<td>' + esc(e.q || (e.utm ? [e.utm.s, e.utm.m, e.utm.c].filter(Boolean).join(' / ') : e.ref || '–')) + '</td><td>' + esc(e.p) + '</td><td>' + aparelhoHtml(e) + '</td>' + (f.tipo !== 'view' ? '<td>' + esc((EV[e.ev] || e.ev) + (e.ad ? ': ' + e.ad : e.ev === 'clk' ? ': ' + (e.x === 'mapa' ? 'mapa · ' : '') + (e.k || e.h) : e.ev === 'cnpj' ? ': ' + (e.emp || e.cnpj) : '')) + '</td>' : '') + '</tr>').join('')
      : '<tr><td colspan="9" class="muted">Nenhuma visita registrada neste filtro.</td></tr>') + '</tbody></table></div>' +
    '<div class="pg">' + (pag > 1 ? '<a class="btn" href="' + esc(base) + '/visitas?' + esc(qs({ pag: pag - 1 })) + '">← Mais novas</a>' : '') + (pag * por < f.evs.length ? '<a class="btn" href="' + esc(base) + '/visitas?' + esc(qs({ pag: pag + 1 })) + '">Mais antigas →</a>' : '') + '</div>';
  return tela(base, '/visitas', 'Visitas', corpo);
}
function csvVisitas(q) {
  const f = filtrarVisitas(q);
  const c = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  return '﻿' + ['quando;ip;cidade;estado;pais;provedor;asn;servidor;meio;origem;busca;utm_source;utm_medium;utm_campaign;pagina;aparelho;sistema;navegador;idioma;fuso;tela;evento;anuncio'].concat(
    f.evs.map((e) => { const rd = e.ip ? GEO.asn(e.ip) : null; return [hora(e.t), e.ip, e.geo && e.geo.c, e.geo && e.geo.e, e.geo && GEO.paisNome(e.geo.p), rd && rd.org, rd && rd.n, rd ? (rd.dc ? 'sim' : 'não') : '', e.meio, e.fonte, e.q, e.utm && e.utm.s, e.utm && e.utm.m, e.utm && e.utm.c, e.p, e.dev, e.so, e.nav, e.lg, e.tz, e.tela, e.ev, e.ad].map(c).join(';'); })).join('\r\n');
}

function telaCRM(base, q) {
  const ls = leads(), et = q.get('etapa') || '';
  const cont = Object.fromEntries(ETAPAS.map(([k]) => [k, ls.filter((l) => l.status === k).length]));
  const lista = et ? ls.filter((l) => l.status === et) : ls;
  const corpo = '<div class="filtros"><a class="btn' + (!et ? ' map' : '') + '" href="' + esc(base) + '/crm">Todos (' + ls.length + ')</a>' + ETAPAS.map(([k, t]) => '<a class="btn' + (et === k ? ' map' : '') + '" href="' + esc(base) + '/crm?etapa=' + k + '">' + t + ' (' + cont[k] + ')</a>').join('') + '</div>' +
    '<div class="scroll"><table class="tbl"><thead><tr><th>Empresa</th><th>Contato</th><th>Formato</th><th>Região</th><th>Etapa</th><th class="n">Valor</th><th>Recebido em</th></tr></thead><tbody>' +
    (lista.length ? lista.map((l) => '<tr><td><a href="' + esc(base) + '/crm/' + esc(l.id) + '"><strong>' + esc(l.empresa) + '</strong></a></td><td>' + esc(l.nome) + '<div class="muted">' + esc(l.email) + ' · ' + esc(l.whats) + '</div></td><td>' + esc(FORMATO[l.formato] || l.formato) + '</td><td>' + esc(l.regiao || '–') + '</td><td><span class="tag t-' + esc(l.status) + '">' + esc(ETAPA[l.status] || l.status) + '</span>' + (A.publico(l, hojeBR(), '/') ? ' <span class="muted">· no site</span>' : '') + '</td><td class="n">' + (l.valor ? brl(l.valor) : '–') + '</td><td>' + esc(hora(Date.parse(l.criado))) + '</td></tr>').join('')
      : '<tr><td colspan="7" class="muted">Nenhum pedido ainda. Os pedidos da página <a href="/anuncie">/anuncie</a> aparecem aqui.</td></tr>') + '</tbody></table></div>' +
    '<h2>Cadastrar anunciante à mão</h2><form class="f card" method="post" action="' + esc(base) + '/crm/novo">' + '<input type="hidden" name="csrf" value="__CSRF__">' +
    '<div class="two"><label>Empresa<input name="empresa" required maxlength="120"></label><label>Contato<input name="nome" required maxlength="100"></label><label>E-mail<input name="email" type="email" maxlength="160"></label><label>WhatsApp<input name="whats" maxlength="30"></label></div><button class="btn map" type="submit">Cadastrar</button></form>';
  return tela(base, '/crm', 'Anunciantes (CRM)', corpo);
}

// prévia do cartão e se ele está no ar agora
function previa(base, l) {
  const ad = A.publico(Object.assign({}, l, { status: 'no_ar', inicio: '', fim: '' }), hojeBR(), base + '/logo/');
  if (!ad) return '<p class="muted">Preencha o link do anúncio para ver a prévia.</p>';
  const ativo = A.publico(l, hojeBR(), '/');
  const motivo = ativo ? '<span class="tag t-no_ar">No ar agora</span>' : l.status !== 'no_ar' ? '<span class="tag">Fora do ar: etapa "' + esc(ETAPA[l.status]) + '"</span>'
    : l.inicio && hojeBR() < l.inicio ? '<span class="tag">Começa em ' + esc(l.inicio.split('-').reverse().join('/')) + '</span>' : '<span class="tag">Período terminou</span>';
  return '<p>' + motivo + ' <span class="muted">Espaço: ' + esc({ cartao: 'cartão ao lado do mapa', coluna: 'coluna de detalhes', faixa: 'faixa larga' }[ad.slot]) + '</span></p>' + A.cartaoHTML(ad);
}

function telaLead(base, l, aviso, req) {
  const link = baseLink(req) + '/proposta/' + l.token;
  const txt = 'Olá, ' + l.nome.split(' ')[0] + '! Aqui está a proposta de anúncio da ' + l.empresa + ' no Tempo e Chuva' + (l.valor ? ' (' + brl(l.valor) + ')' : '') + ': ' + link;
  const opt = (lista, v) => lista.map(([k, t]) => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
  const corpo = (aviso ? '<div class="card ' + (aviso.erro ? '' : 'ok') + '">' + (aviso.erro ? '<span class="erro">' + esc(aviso.erro) + '</span>' : esc(aviso.ok)) + '</div>' : '') +
    '<p><a href="' + esc(base) + '/crm">← Todos os anunciantes</a></p><div class="cols">' +
    '<div class="card"><h2 style="margin-top:0">' + esc(l.empresa) + '</h2><dl><dt>Contato</dt><dd>' + esc(l.nome) + '</dd><dt>E-mail</dt><dd><a href="mailto:' + esc(l.email) + '">' + esc(l.email || '–') + '</a></dd><dt>WhatsApp</dt><dd>' + esc(l.whats || '–') + '</dd>' +
    (l.site ? '<dt>Site / Instagram</dt><dd>' + esc(l.site) + '</dd>' : '') + '<dt>Pedido</dt><dd>' + esc(FORMATO[l.formato] || l.formato) + ', ' + esc((PERIODOS.find((p) => p[0] === l.periodo) || ['', l.periodo])[1]) + (l.regiao ? ', ' + esc(l.regiao) : '') + '</dd>' +
    (l.mensagem ? '<dt>Mensagem</dt><dd style="white-space:pre-wrap">' + esc(l.mensagem) + '</dd>' : '') + (l.logo ? '<dt>Logo</dt><dd><img class="logo-prev" src="' + esc(base) + '/logo/' + esc(l.logo) + '" alt="Logo enviada"></dd>' : '') + (l.ip ? '<dt>IP do pedido</dt><dd>' + esc(l.ip) + '</dd>' : '') + '</dl>' +
    '<div class="row">' + (l.whats ? '<a class="btn wa" target="_blank" rel="noopener" href="' + esc(waDe(l.whats, txt)) + '">Mandar proposta no WhatsApp</a>' : '') + (l.email ? '<a class="btn" href="mailto:' + esc(l.email) + '?subject=' + encodeURIComponent('Proposta de anúncio · Tempo e Chuva') + '&body=' + encodeURIComponent(txt) + '">Por e-mail</a>' : '') + '<a class="btn" target="_blank" rel="noopener" href="' + esc(link) + '">Ver proposta</a></div></div>' +
    '<form class="f card" method="post" action="' + esc(base) + '/crm/' + esc(l.id) + '"><input type="hidden" name="csrf" value="__CSRF__"><h2 style="margin-top:0">Negociação</h2>' +
    '<div class="two"><label>Etapa<select name="status">' + opt(ETAPAS, l.status) + '</select></label><label>Valor (R$)<input name="valor" inputmode="decimal" value="' + (l.valor ? esc(String(l.valor).replace('.', ',')) : '') + '" placeholder="0,00"></label></div>' +
    '<div class="two"><label>Formato<select name="formato">' + opt(FORMATOS.map((f) => [f[0], f[1]]), l.formato) + '</select></label><label>Período<select name="periodo">' + opt(PERIODOS, l.periodo) + '</select></label></div>' +
    '<div class="two"><label>Início<input type="date" name="inicio" value="' + esc(l.inicio) + '"></label><label>Fim<input type="date" name="fim" value="' + esc(l.fim) + '"></label></div>' +
    '<label>Região<input name="regiao" maxlength="200" value="' + esc(l.regiao) + '"></label><label>Notas internas<textarea name="notas" maxlength="4000">' + esc(l.notas) + '</textarea></label>' +
    '<h2 style="margin:10px 0 0">Material do anúncio</h2><p class="muted" style="margin:0">Aparece no site quando a etapa for "No ar", com link preenchido e dentro do período (início e fim). O espaço segue o formato escolhido acima.</p>' +
    '<label>Link do anúncio<input name="adUrl" type="url" maxlength="300" placeholder="https://" value="' + esc(l.adUrl || '') + '"></label>' +
    '<div class="two"><label>Chamada curta<input name="adTitulo" maxlength="70" placeholder="Ex.: Monitoramento de temperatura" value="' + esc(l.adTitulo || '') + '"></label><label>Texto do botão<input name="adCta" maxlength="24" placeholder="Saiba mais" value="' + esc(l.adCta || '') + '"></label></div>' +
    '<label>Texto do anúncio<textarea name="adTexto" maxlength="160" style="min-height:70px">' + esc(l.adTexto || '') + '</textarea></label>' +
    '<div class="two"><label>Cor de fundo<input name="adBg" type="color" value="' + esc(A.hexOk(l.adBg) || '#0B1220') + '"></label><label>Cor do botão<input name="adCor" type="color" value="' + esc(A.hexOk(l.adCor) || '#22D3EE') + '"></label></div>' +
    '<div class="row"><button class="btn map" type="submit" name="acao" value="salvar">Salvar</button><button class="btn" type="submit" name="acao" value="pago">Marcar como pago</button><button class="btn" type="submit" name="acao" value="link">Abrir link de pagamento</button></div>' +
    (MP() ? '' : '<p class="muted">Pagamento online desligado: defina MP_ACCESS_TOKEN (Mercado Pago) no servidor. Até lá, use "Marcar como pago".</p>') + '</form>' +
    '<div class="card"><h2 style="margin-top:0">Como fica no site</h2>' + previa(base, l) + '</div>' +
    '<div class="card"><h2 style="margin-top:0">Histórico</h2><ul class="tips">' + (l.historico || []).slice().reverse().map((h) => '<li>' + esc(hora(Date.parse(h.t))) + ' · ' + esc(h.txt) + '</li>').join('') + '</ul></div></div>';
  return tela(base, '/crm', l.empresa, corpo);
}

function telaFinanceiro(base) {
  const cx = caixa();
  const meses = []; const agora = new Date(Date.now() - 3 * 3600000);
  for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - i, 1)); meses.push(d.toISOString().slice(0, 7)); }
  const NOMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const serie = meses.map((m) => ({ rot: NOMES[+m.slice(5) - 1] + '/' + m.slice(2, 4), curto: NOMES[+m.slice(5) - 1], rec: cx.lista.filter((x) => x.tipo === 'receita' && x.status === 'pago' && (x.data || '').startsWith(m)).reduce((a, x) => a + x.valor, 0), desp: cx.lista.filter((x) => x.tipo === 'despesa' && (x.data || '').startsWith(m)).reduce((a, x) => a + x.valor, 0) }));
  const ads = V.resumo(30).anuncios, ls = leads();
  const quem = {}; ls.forEach((l) => { const h = A.hostDe(l.adUrl); if (h) quem[h] = l.empresa; });
  const kpi = (rot, val, sub) => '<div class="card"><div class="muted">' + rot + '</div><div class="kpi">' + val + '</div>' + (sub ? '<div class="muted">' + sub + '</div>' : '') + '</div>';
  const corpo = '<div class="kpis">' + kpi('Recebido no mês', brl(cx.recebidoMes)) + kpi('Despesas no mês', brl(cx.despesasMes)) + kpi('Resultado do mês', brl(cx.recebidoMes - cx.despesasMes)) + kpi('Recebido no ano', brl(cx.recebidoAno)) + kpi('A receber', brl(cx.aReceber), 'lançamentos pendentes + propostas enviadas') +
    kpi('Anunciantes no ar', fmt(ls.filter((l) => l.status === 'no_ar').length)) + '</div>' +
    '<div class="card"><strong>Receitas e despesas (em laranja) nos últimos 12 meses</strong>' + grafico(serie, 'rec', 'desp') + '</div>' +
    '<h2>Desempenho dos anúncios (30 dias)</h2><div class="scroll"><table class="tbl"><thead><tr><th>Anúncio</th><th class="n">Vezes visto</th><th class="n">Cliques</th><th class="n">Taxa de clique</th></tr></thead><tbody>' +
    (Object.keys(ads).length ? Object.entries(ads).sort((a, b) => b[1].vistos - a[1].vistos).map(([k, a]) => '<tr><td>' + esc(quem[k] ? quem[k] + ' (' + k + ')' : k) + '</td><td class="n">' + fmt(a.vistos) + '</td><td class="n">' + fmt(a.cliques) + '</td><td class="n">' + (a.vistos ? ((100 * a.cliques) / a.vistos).toFixed(2).replace('.', ',') + '%' : '–') + '</td></tr>').join('') : '<tr><td colspan="4" class="muted">Ainda sem dados de anúncios.</td></tr>') + '</tbody></table></div>' +
    '<h2>Lançamentos</h2><form class="f card" method="post" action="' + esc(base) + '/financeiro"><input type="hidden" name="csrf" value="__CSRF__"><input type="hidden" name="acao" value="novo">' +
    '<div class="two"><label>Tipo<select name="tipo"><option value="receita">Receita</option><option value="despesa">Despesa</option></select></label><label>Descrição<input name="desc" required maxlength="160" placeholder="Ex.: hospedagem, anúncio Speedlabor"></label><label>Valor (R$)<input name="valor" required inputmode="decimal" placeholder="0,00"></label><label>Data<input type="date" name="data" value="' + hojeBR() + '"></label>' +
    '<label>Situação<select name="status"><option value="pago">Pago / recebido</option><option value="pendente">Pendente</option></select></label><label>Anunciante<select name="lead"><option value="">–</option>' + ls.map((l) => '<option value="' + esc(l.id) + '">' + esc(l.empresa) + '</option>').join('') + '</select></label></div><button class="btn map" type="submit">Adicionar</button></form>' +
    '<div class="scroll"><table class="tbl"><thead><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th>Situação</th><th class="n">Valor</th><th></th></tr></thead><tbody>' +
    (cx.lista.length ? cx.lista.slice().sort((a, b) => (b.data || '').localeCompare(a.data || '')).map((x) => '<tr><td>' + esc((x.data || '').split('-').reverse().join('/')) + '</td><td>' + esc(x.desc) + (x.origem === 'mercadopago' ? '<div class="muted">Mercado Pago ' + esc(x.pagamentoId) + '</div>' : '') + '</td><td>' + (x.tipo === 'receita' ? 'Receita' : 'Despesa') + '</td><td><span class="tag' + (x.status === 'pago' ? ' t-pago' : '') + '">' + (x.status === 'pago' ? 'Pago' : 'Pendente') + '</span></td><td class="n">' + (x.tipo === 'despesa' ? '− ' : '') + brl(x.valor) + '</td>' +
      '<td><form method="post" action="' + esc(base) + '/financeiro" style="display:flex;gap:6px"><input type="hidden" name="csrf" value="__CSRF__"><input type="hidden" name="id" value="' + esc(x.id) + '">' + (x.status !== 'pago' ? '<button class="btn" name="acao" value="pagar" type="submit">Recebido</button>' : '') + '<button class="btn" name="acao" value="apagar" type="submit" onclick="return confirm(\'Apagar este lançamento?\')">Apagar</button></form></td></tr>').join('')
      : '<tr><td colspan="6" class="muted">Nenhum lançamento ainda. Pagamentos aprovados no Mercado Pago entram aqui sozinhos.</td></tr>') + '</tbody></table></div>' +
    '<p><a class="btn" href="' + esc(base) + '/financeiro.csv">Baixar lançamentos em CSV</a></p>';
  return tela(base, '/financeiro', 'Financeiro', corpo);
}
function csvFinanceiro() {
  const c = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  return '﻿' + ['data;tipo;descricao;valor;situacao;anunciante;origem'].concat(lancs().map((x) => [x.data, x.tipo, x.desc, String(x.valor).replace('.', ','), x.status, x.lead || '', x.origem || 'manual'].map(c).join(';'))).join('\r\n');
}

let baseLink = () => '';

// ---------- rotas ----------
// devolve true se tratou o pedido
async function rotas(req, res, url, base, qs) {
  baseLink = () => base;
  const q = new URLSearchParams(qs || '');
  let mm;
  if (url === '/anuncie' && req.method === 'GET') { html(res, 200, paginaAnuncie(base), { 'cache-control': 'public, max-age=60, s-maxage=300', 'x-robots-tag': 'all', 'content-security-policy': '' }); return true; }
  if (url === '/privacidade' && req.method === 'GET') { html(res, 200, paginaPrivacidade(base), { 'cache-control': 'public, max-age=300, s-maxage=3600', 'x-robots-tag': 'all', 'content-security-policy': '' }); return true; }
  if ((mm = /^\/proposta\/([a-f0-9]{24})(\/pagar)?$/.exec(url))) {
    const l = leads().find((x) => x.token === mm[1]);
    if (!l) { html(res, 404, P.pagina({ title: 'Proposta não encontrada', desc: '', canonical: base, corpo: '<h1>Proposta não encontrada</h1>', noindex: true, semContagem: true })); return true; }
    if (mm[2] && req.method === 'POST') {
      if (!mesmaOrigem(req, base)) { html(res, 403, 'origem'); return true; }
      try { const u = await linkPagamento(l, base); res.writeHead(303, { location: u, 'cache-control': 'no-store' }); res.end(); }
      catch (e) { console.error('pagamento:', e.message); html(res, 502, paginaProposta(l, base, new URLSearchParams('pg=falhou'))); }
      return true;
    }
    html(res, 200, paginaProposta(l, base, q)); return true;
  }
  if (url === '/data/anuncios.json' && (req.method === 'GET' || req.method === 'HEAD')) {
    const hoje = hojeBR();
    const lista = leads().map((l) => A.publico(l, hoje, '/anuncio-logo/')).filter(Boolean);
    const b = Buffer.from(JSON.stringify(lista));
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', 'content-length': b.length });
    res.end(req.method === 'HEAD' ? undefined : b); return true;
  }
  if ((mm = /^\/anuncio-logo\/([a-f0-9]{12}\.(png|jpg|webp))$/.exec(url)) && req.method === 'GET') {
    const hoje = hojeBR();
    const dono = leads().find((l) => l.logo === mm[1] && A.publico(l, hoje, '/'));
    const f = path.join(DIR, 'logos', mm[1]);
    if (!dono || !fs.existsSync(f)) { res.writeHead(404, { 'cache-control': 'public, max-age=60' }); res.end(); return true; }
    const b = fs.readFileSync(f);
    res.writeHead(200, { 'content-type': { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[mm[2]], 'cache-control': 'public, max-age=3600, s-maxage=3600', 'x-content-type-options': 'nosniff', 'content-length': b.length });
    res.end(b); return true;
  }
  if (url === '/api/pagamento/mp' && req.method === 'POST') {
    let st = 200; try { st = await avisoPagamento(req, req.url, await corpoTexto(req, 64 * 1024)); } catch (e) { console.error('aviso Mercado Pago:', e.message); st = 500; }
    jsonR(res, st, { ok: st === 200 }); return true;
  }

  const C = caminho();
  // entrada escondida (gesto no rodapé da página): /acesso mostra o login sem revelar o endereço da central,
  // que só aparece depois de acertar e-mail e senha
  const porAcesso = !!C && (url === '/acesso' || url === '/acesso/entrar');
  if (!C || (!porAcesso && url !== C && !url.startsWith(C + '/'))) return false;
  const B = porAcesso ? '/acesso' : C;
  const sub = porAcesso ? url.slice('/acesso'.length) : url.slice(C.length);
  if (sub === '/entrar' && req.method === 'POST') {
    const ip = V.ipDe(req);
    if (!mesmaOrigem(req, base)) { html(res, 403, telaLogin(B, 'Pedido de outra origem.')); return true; }
    if (bloqueado(ip)) { html(res, 429, telaLogin(B, 'Muitas tentativas. Espere 15 minutos.')); return true; }
    const f = await formulario(req);
    if (!senhaConfere(f.senha || '', f.email || '')) { falhou(ip); await new Promise((r) => setTimeout(r, 600)); html(res, 401, telaLogin(B, 'E-mail ou senha incorretos.')); return true; }
    FALHAS.delete(ip);
    const t = novoId(32);
    SESSOES.set(t, { exp: Date.now() + DURACAO, csrf: novoId(16) });
    ir(res, C, { 'set-cookie': nomeCookie(req) + '=' + t + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + DURACAO / 1000 + (seguro(req) ? '; Secure' : '') });
    return true;
  }
  const s = sessao(req);
  if (porAcesso) { if (s) ir(res, C); else html(res, 200, telaLogin(B)); return true; }
  if (!s) { html(res, 200, telaLogin(C)); return true; }
  const comCsrf = (h) => h.split('__CSRF__').join(esc(s.csrf));
  if (sub === '/sair') { SESSOES.delete(s.token); ir(res, C, { 'set-cookie': nomeCookie(req) + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + (seguro(req) ? '; Secure' : '') }); return true; }

  if (req.method === 'POST') {
    if (!mesmaOrigem(req, base)) { html(res, 403, 'origem'); return true; }
    const f = await formulario(req);
    if (f.csrf !== s.csrf) { html(res, 403, 'sessão expirada, volte e tente de novo'); return true; }
    if (sub === '/crm/novo') {
      const l = { id: novoId(6), criado: new Date().toISOString(), status: 'contato', origem: 'manual', empresa: String(f.empresa || '').slice(0, 120), nome: String(f.nome || '').slice(0, 100), email: String(f.email || '').slice(0, 160), whats: String(f.whats || '').slice(0, 30), site: '', formato: 'cartao', regiao: '', periodo: '1', mensagem: '', valor: 0, inicio: '', fim: '', notas: '', token: novoId(12), historico: [{ t: new Date().toISOString(), txt: 'Cadastrado na central' }] };
      if (!l.empresa) { ir(res, C + '/crm'); return true; }
      const ls = leads(); ls.unshift(l); salvar('leads.json', ls); ir(res, C + '/crm/' + l.id); return true;
    }
    if ((mm = /^\/crm\/([a-f0-9]{12})$/.exec(sub))) {
      const ls = leads(); const l = ls.find((x) => x.id === mm[1]);
      if (!l) { ir(res, C + '/crm'); return true; }
      const antes = l.status;
      if (ETAPA[f.status]) l.status = f.status;
      l.valor = num(f.valor); if (FORMATO[f.formato]) l.formato = f.formato; if (['1', '3', '6', '12'].indexOf(f.periodo) >= 0) l.periodo = f.periodo;
      l.inicio = dataOk(f.inicio); l.fim = dataOk(f.fim); l.regiao = String(f.regiao || '').slice(0, 200); l.notas = String(f.notas || '').slice(0, 4000);
      l.adUrl = A.urlOk(f.adUrl); l.adTitulo = String(f.adTitulo || '').slice(0, 70); l.adTexto = String(f.adTexto || '').slice(0, 160); l.adCta = String(f.adCta || '').slice(0, 24);
      l.adBg = A.hexOk(f.adBg) || '#0B1220'; l.adCor = A.hexOk(f.adCor) || '#22D3EE';
      if (antes !== l.status) l.historico.push({ t: new Date().toISOString(), txt: 'Etapa: ' + ETAPA[antes] + ' → ' + ETAPA[l.status] });
      salvar('leads.json', ls);
      if (f.acao === 'pago') {
        if (!(l.valor > 0)) { html(res, 400, comCsrf(telaLead(C, l, { erro: 'Defina o valor antes de marcar como pago.' }, req))); return true; }
        marcarPago(l.id, l.valor, 'manual-' + l.id + '-' + Date.now(), 'manual');
        html(res, 200, comCsrf(telaLead(C, leads().find((x) => x.id === l.id), { ok: 'Pagamento registrado e lançado no financeiro.' }, req))); return true;
      }
      if (f.acao === 'link') {
        try { const u = await linkPagamento(l, base); if (l.status === 'novo' || l.status === 'contato') { l.status = 'proposta'; l.historico.push({ t: new Date().toISOString(), txt: 'Link de pagamento gerado' }); salvar('leads.json', ls); } res.writeHead(303, { location: u, 'cache-control': 'no-store' }); res.end(); }
        catch (e) { html(res, 400, comCsrf(telaLead(C, l, { erro: e.message }, req))); }
        return true;
      }
      ir(res, C + '/crm/' + l.id); return true;
    }
    if (sub === '/financeiro') {
      const fs2 = lancs();
      if (f.acao === 'novo') {
        const v = num(f.valor);
        if (v > 0 && f.desc) fs2.unshift({ id: novoId(5), tipo: f.tipo === 'despesa' ? 'despesa' : 'receita', desc: String(f.desc).slice(0, 160), valor: v, data: dataOk(f.data) || hojeBR(), status: f.status === 'pendente' ? 'pendente' : 'pago', lead: /^[a-f0-9]{12}$/.test(f.lead || '') ? f.lead : '', origem: 'manual' });
      } else if (f.acao === 'pagar') { const x = fs2.find((y) => y.id === f.id); if (x) { x.status = 'pago'; x.data = x.data || hojeBR(); } }
      else if (f.acao === 'apagar') { const i = fs2.findIndex((y) => y.id === f.id); if (i >= 0) fs2.splice(i, 1); }
      salvar('financeiro.json', fs2); ir(res, C + '/financeiro'); return true;
    }
    ir(res, C); return true;
  }

  if (sub === '' || sub === '/') { html(res, 200, telaGeral(C, q)); return true; }
  if (sub === '/visitas') { html(res, 200, telaVisitas(C, q)); return true; }
  if (sub === '/online') { html(res, 200, require('./online').miolo(C, String(q.get('abertos') || '').split(',').filter(Boolean).slice(0, 50))); return true; }
  if (sub === '/pessoa') { const tp = require('./online').telaPessoa(C, q.get('id')); html(res, 200, tela(C, '', tp.titulo, tp.corpo)); return true; }
  if (sub === '/visitas.csv') { const b = Buffer.from(csvVisitas(q)); res.writeHead(200, Object.assign({}, SEG, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="visitas-' + hojeBR() + '.csv"', 'content-length': b.length })); res.end(b); return true; }
  if (sub === '/financeiro.csv') { const b = Buffer.from(csvFinanceiro()); res.writeHead(200, Object.assign({}, SEG, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="financeiro-' + hojeBR() + '.csv"', 'content-length': b.length })); res.end(b); return true; }
  if (sub === '/crm') { html(res, 200, comCsrf(telaCRM(C, q))); return true; }
  if ((mm = /^\/crm\/([a-f0-9]{12})$/.exec(sub))) { const l = leads().find((x) => x.id === mm[1]); if (!l) { ir(res, C + '/crm'); return true; } html(res, 200, comCsrf(telaLead(C, l, null, req))); return true; }
  if (sub === '/financeiro') { html(res, 200, comCsrf(telaFinanceiro(C))); return true; }
  if ((mm = /^\/logo\/([a-f0-9]{12}\.(png|jpg|webp))$/.exec(sub))) {
    const f = path.join(DIR, 'logos', mm[1]);
    if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return true; }
    const b = fs.readFileSync(f);
    res.writeHead(200, Object.assign({}, SEG, { 'content-type': { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[mm[2]], 'content-length': b.length })); res.end(b); return true;
  }
  html(res, 404, tela(C, '', 'Não encontrado', '<p>Página não encontrada.</p>'));
  return true;
}

module.exports = { rotas, receberPedido, definirSenha, senhaConfere, caminho, marcarPago, avisoPagamento, DIR };

// node server/central.js --senha    cria ou troca a senha da central e mostra o endereço
if (require.main === module && process.argv.includes('--senha')) {
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
  const atual = conta();
  rl.question('E-mail de acesso' + (atual && atual.email ? ' [' + atual.email + ']' : '') + ': ', (em) => {
    rl.question('Nova senha da central (mínimo 10 caracteres): ', (a) => {
      rl.question('Repita a senha: ', (b) => {
        rl.close();
        if (a !== b) { console.error('As senhas não conferem.'); process.exit(1); }
        try { const c = definirSenha(a, em || (atual && atual.email)); console.log('Acesso guardado para ' + c.email + ' (só o hash da senha). Endereço da central: ' + (process.env.CENTRAL_CAMINHO || c.caminho)); console.log('Guarde esse endereço: ele não aparece em nenhum link do site.'); }
        catch (e) { console.error(e.message); process.exit(1); }
      });
    });
  });
}
