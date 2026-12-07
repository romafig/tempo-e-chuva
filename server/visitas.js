// Registro de visitas do Tempo e Chuva (só para a central do dono do site).
//
// Cada página manda um aviso leve (navigator.sendBeacon para /api/v) ao abrir; o servidor anota:
//   hora, IP, cidade/estado aproximados (base DB-IP no servidor), página, de onde veio
//   (busca, rede social, link direto, outro site, campanha), termo buscado quando o buscador informa,
//   aparelho/sistema/navegador e um identificador anônimo do navegador (para contar visitantes únicos).
// Também anota quando um anúncio aparece na tela e quando alguém clica nele (para o financeiro).
//
// O aviso vem do navegador (e não do pedido da página) porque a CDN entrega as páginas do cache sem
// passar pelo servidor. Robôs de busca não rodam o script e ficam de fora.
//
// LGPD: o IP é dado pessoal. Fica guardado por 90 dias (VISITAS_DIAS_IP); depois o IP e o identificador
// são apagados dos arquivos e sobram só os totais. A página /privacidade explica isso ao visitante.
//
// Arquivos: data/visitas/AAAA-MM-DD.jsonl (uma linha por evento). Nunca são servidos ao público.
// Variáveis: VISITAS_DIR, VISITAS_DIAS_IP (90), CONFIAR_PROXY=1 (atrás de CDN/proxy: usa o IP do visitante
// que a CDN repassa em CF-Connecting-IP / X-Forwarded-For; sem isso, esses cabeçalhos são ignorados
// porque qualquer um poderia forjá-los).
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(__dirname);
const DIR = process.env.VISITAS_DIR || path.join(ROOT, 'data', 'visitas');
const DIAS_IP = Math.max(1, parseInt(process.env.VISITAS_DIAS_IP || '90', 10));
const CONFIAR = process.env.CONFIAR_PROXY === '1';

// ---------- quem é o visitante ----------
function ipDe(req) {
  if (CONFIAR) {
    // CDN na frente (Cloudflare etc.): o nginx só repassa esses cabeçalhos se vierem dela
    const cf = req.headers['cf-connecting-ip'] || req.headers['true-client-ip'] || req.headers['fastly-client-ip'];
    if (cf) return String(cf).trim().slice(0, 64);
    // X-Real-IP é escrito pelo nginx com o IP real da conexão; o visitante não consegue forjar.
    // (o primeiro item do X-Forwarded-For vem do próprio visitante, por isso fica por último)
    if (req.headers['x-real-ip']) return String(req.headers['x-real-ip']).trim().slice(0, 64);
    const xf = req.headers['x-forwarded-for'];
    if (xf) { const l = String(xf).split(',').map((s) => s.trim()).filter(Boolean); if (l.length) return l[l.length - 1].slice(0, 64); }
  }
  return String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '').slice(0, 64);
}

// cidade/estado/país aproximados pelo IP, com a base DB-IP que fica no próprio servidor (server/geoip.js).
// Não usa cabeçalhos de localização (cf-ipcity etc.): sem CDN na frente, qualquer um poderia forjá-los.
const GEO = require('./geoip');
function geoDe(ip) {
  const g = GEO.geo(ip);
  return g && (g.c || g.e || g.p) ? g : null;
}

function aparelho(ua) {
  ua = String(ua || '');
  const dev = /iPad|Tablet|SM-T|Tab\b/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone|iPod/i.test(ua) ? 'celular' : 'computador';
  const so = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X|Macintosh/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'outro';
  const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'outro';
  return { dev: dev, so: so, nav: nav };
}
const ROBO = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|telegrambot|pingdom|uptime/i;

// ---------- de onde veio ----------
const BUSCA = [[/(^|\.)google\./, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)search\.yahoo\.|(^|\.)yahoo\.com$/, 'Yahoo'], [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'], [/(^|\.)ecosia\.org$/, 'Ecosia'], [/(^|\.)yandex\./, 'Yandex'], [/(^|\.)baidu\.com$/, 'Baidu'], [/(^|\.)search\.brave\.com$/, 'Brave']];
const SOCIAL = [[/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)(facebook\.com|fb\.me|fb\.com|messenger\.com)$/, 'Facebook'], [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X (Twitter)'], [/(^|\.)tiktok\.com$/, 'TikTok'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'], [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'], [/(^|\.)(whatsapp\.com|wa\.me)$/, 'WhatsApp'], [/(^|\.)(t\.me|telegram\.org)$/, 'Telegram'], [/(^|\.)pinterest\./, 'Pinterest'], [/(^|\.)reddit\.com$/, 'Reddit'], [/(^|\.)threads\.net$/, 'Threads'], [/(^|\.)kwai/, 'Kwai']];
const UTM_SOCIAL = { instagram: 'Instagram', ig: 'Instagram', facebook: 'Facebook', fb: 'Facebook', whatsapp: 'WhatsApp', wa: 'WhatsApp', twitter: 'X (Twitter)', x: 'X (Twitter)', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', telegram: 'Telegram', kwai: 'Kwai', threads: 'Threads' };

// meio: busca | social | direto | site | campanha | interno
function origem(ref, pagina, hostSite) {
  let u = null, q = {};
  try { u = new URL(pagina, 'http://x'); u.searchParams.forEach((v, k) => { q[k] = v; }); } catch (e) { /* ignore */ }
  const utm = { s: (q.utm_source || '').slice(0, 60), m: (q.utm_medium || '').slice(0, 60), c: (q.utm_campaign || '').slice(0, 80) };
  let termo = (q.utm_term || '').slice(0, 120);
  let host = '';
  try { if (ref) { const r = new URL(ref); host = r.hostname.replace(/^www\./, '').toLowerCase(); const t = r.searchParams.get('q') || r.searchParams.get('p') || r.searchParams.get('query') || r.searchParams.get('text'); if (t && !termo) termo = t.slice(0, 120); } } catch (e) { host = ''; }
  if (utm.s) {
    const s = utm.s.toLowerCase();
    if (UTM_SOCIAL[s]) return { meio: 'social', fonte: UTM_SOCIAL[s], host: host, termo: termo, utm: utm };
    if (/google|bing|yahoo/.test(s) && /cpc|ppc|paid|ads/.test(utm.m.toLowerCase())) return { meio: 'campanha', fonte: utm.s, host: host, termo: termo, utm: utm };
    return { meio: 'campanha', fonte: utm.s, host: host, termo: termo, utm: utm };
  }
  if (!host) return { meio: 'direto', fonte: 'Link direto', host: '', termo: termo, utm: null };
  if (hostSite && (host === hostSite || host.endsWith('.' + hostSite))) return { meio: 'interno', fonte: 'Navegação no site', host: host, termo: termo, utm: null };
  for (const [re, nome] of BUSCA) if (re.test(host)) return { meio: 'busca', fonte: nome, host: host, termo: termo, utm: null };
  for (const [re, nome] of SOCIAL) if (re.test(host)) return { meio: 'social', fonte: nome, host: host, termo: termo, utm: null };
  return { meio: 'site', fonte: host, host: host, termo: termo, utm: null };
}

// ---------- gravação ----------
const dia = (ms) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10); // dia em Brasília
let fila = [], timer = 0;
function gravar() {
  timer = 0;
  if (!fila.length) return;
  const porDia = {};
  fila.forEach((e) => { (porDia[dia(e.t)] = porDia[dia(e.t)] || []).push(JSON.stringify(e)); });
  fila = [];
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) { /* ignore */ }
  Object.keys(porDia).forEach((d) => {
    try { fs.appendFileSync(path.join(DIR, d + '.jsonl'), porDia[d].join('\n') + '\n'); } catch (e) { console.error('visitas: não gravou', e.message); }
  });
}
function agendar() { if (!timer) timer = setTimeout(gravar, 1500); }
process.on('exit', gravar);

const limpa = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').slice(0, n);

// modelo do aparelho e versão do sistema, quando o navegador informa (Android costuma dizer o modelo)
function modelo(ua) {
  ua = String(ua || '');
  const an = /Android ([\d.]+);(?: [a-z]{2}[-_][a-z]{2};)? ([^;)]+?)(?: Build[^;)]*)?\)/i.exec(ua);
  if (an) return { ver: 'Android ' + an[1], mod: /^K$|^wv$/i.test(an[2].trim()) ? '' : an[2].trim().slice(0, 40) };
  const ios = /(iPhone|iPad|iPod).*? OS ([\d_]+)/.exec(ua);
  if (ios) return { ver: 'iOS ' + ios[2].replace(/_/g, '.'), mod: ios[1] };
  const w = /Windows NT ([\d.]+)/.exec(ua);
  if (w) return { ver: 'Windows ' + ({ '10.0': '10/11', '6.3': '8.1', '6.2': '8', '6.1': '7' }[w[1]] || w[1]), mod: '' };
  const mac = /Mac OS X ([\d_]+)/.exec(ua);
  if (mac) return { ver: 'macOS ' + mac[1].replace(/_/g, '.'), mod: '' };
  return { ver: '', mod: '' };
}
// evento gerado no servidor (ex.: consulta de CNPJ no anúncio do Preggos), ligado ao visitante pelo id do navegador
function registrarServidor(req, dados) {
  const ua = String(req.headers['user-agent'] || '');
  if (ROBO.test(ua)) return false;
  fila.push(Object.assign({ t: Date.now(), ip: ipDe(req), v: vid(req.headers['x-vid']), p: '/' }, dados));
  agendar();
  return true;
}
const vid = (v) => limpa(v, 40).replace(/[^a-z0-9]/gi, '');

// registra um evento vindo de /api/v. corpo: { e, p: página, r: referrer, v: id anônimo, ... }
//   view: abriu a página (sw/sh: tela, lg: idioma, tz: fuso)   pulse: ainda está na página (a cada minuto, aba visível)
//   clk: clicou em botão/link (k: texto, h: destino; x: 'mapa' quando é o que abriu no mapa)   ad/adv: anúncio clicado/visto
function registrar(req, corpo, hostSite) {
  const ua = String(req.headers['user-agent'] || '');
  if (!ua || ROBO.test(ua)) return false;
  const ev = ['view', 'ad', 'adv', 'pulse', 'clk'].indexOf(corpo.e) >= 0 ? corpo.e : 'view';
  if (ev === 'pulse' || ev === 'clk') {
    const pg = limpa(corpo.p, 300) || '/';
    const e = { t: Date.now(), ev: ev, ip: ipDe(req), v: vid(corpo.v), p: pg.split('?')[0] };
    if (ev === 'clk') { e.k = limpa(corpo.k, 80).replace(/\s+/g, ' ').trim(); e.h = limpa(corpo.h, 160); if (corpo.x === 'mapa') e.x = 'mapa'; if (!e.k && !e.h) return false; }
    fila.push(e); agendar();
    return true;
  }
  const pagina = limpa(corpo.p, 300) || '/';
  const ref = limpa(corpo.r, 500);
  const o = origem(ref, pagina, hostSite);
  const a = aparelho(ua);
  const e = { t: Date.now(), ev: ev, ip: ipDe(req), v: limpa(corpo.v, 40).replace(/[^a-z0-9]/gi, ''), p: pagina.split('?')[0], meio: o.meio, fonte: o.fonte, ref: o.host, q: o.termo, dev: a.dev, so: a.so, nav: a.nav };
  if (o.utm) e.utm = o.utm;
  const g = geoDe(e.ip); if (g) e.geo = g;
  if (ev !== 'view') e.ad = limpa(corpo.ad, 60).toLowerCase().replace(/[^a-z0-9.-]/g, '');
  else {
    const md = modelo(ua); if (md.ver) e.ver = md.ver; if (md.mod) e.mod = md.mod;
    const sw = parseInt(corpo.sw, 10), sh = parseInt(corpo.sh, 10);
    if (sw > 0 && sw < 10000 && sh > 0 && sh < 10000) e.tela = sw + '×' + sh;
    if (corpo.lg) e.lg = limpa(corpo.lg, 16).replace(/[^A-Za-z-]/g, '');
    if (corpo.tz) e.tz = limpa(corpo.tz, 40).replace(/[^A-Za-z_/+-]/g, '');
  }
  fila.push(e);
  agendar();
  return true;
}

// ---------- leitura (central) ----------
const CACHE = new Map(); // arquivo -> { mtime, linhas }
function lerDia(d) {
  const f = path.join(DIR, d + '.jsonl');
  let st; try { st = fs.statSync(f); } catch (e) { return []; }
  const c = CACHE.get(d);
  if (c && c.mtime === st.mtimeMs && c.gv === GEO.versao()) return c.linhas;
  const linhas = [];
  fs.readFileSync(f, 'utf8').split('\n').forEach((l) => { if (l) { try { linhas.push(JSON.parse(l)); } catch (e) { /* linha quebrada */ } } });
  // visitas gravadas antes da base de localização: completa na leitura (o arquivo não muda)
  // e as de fora do Brasil gravadas quando a base só tinha o país: completa com cidade e região
  linhas.forEach((e) => { if (e.ip && (!e.geo || (e.geo.p && e.geo.p !== 'BR' && !e.geo.c))) { const g = geoDe(e.ip); if (g) e.geo = g; } });
  CACHE.set(d, { mtime: st.mtimeMs, gv: GEO.versao(), linhas: linhas });
  if (CACHE.size > 120) CACHE.delete(CACHE.keys().next().value);
  return linhas;
}
function diasAtras(n) { const out = []; const hoje = Date.now(); for (let i = n - 1; i >= 0; i--) out.push(dia(hoje - i * 86400000)); return out; }

// eventos de um período (mais novos primeiro), com o que ainda não foi gravado
function eventos(nDias) {
  gravar();
  let all = [];
  diasAtras(nDias).forEach((d) => { all = all.concat(lerDia(d)); });
  return all.sort((a, b) => b.t - a.t);
}

const conta = (arr, f) => { const m = {}; arr.forEach((x) => { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };

function resumo(nDias) {
  const evs = eventos(nDias);
  const views = evs.filter((e) => e.ev === 'view');
  const ext = views.filter((e) => e.meio !== 'interno');
  const porDia = {}; diasAtras(nDias).forEach((d) => { porDia[d] = { views: 0, vis: new Set() }; });
  views.forEach((e) => { const d = porDia[dia(e.t)]; if (d) { d.views++; d.vis.add(e.v || e.ip); } });
  const hoje = dia(Date.now());
  const ads = {};
  evs.forEach((e) => { if (e.ad) { const a = ads[e.ad] || (ads[e.ad] = { vistos: 0, cliques: 0 }); if (e.ev === 'adv') a.vistos++; else if (e.ev === 'ad') a.cliques++; } });
  return {
    dias: nDias,
    visualizacoes: views.length,
    visitantes: new Set(views.map((e) => e.v || e.ip)).size,
    hoje: porDia[hoje] ? porDia[hoje].views : 0,
    hojeVisitantes: porDia[hoje] ? porDia[hoje].vis.size : 0,
    serie: Object.keys(porDia).map((d) => ({ dia: d, views: porDia[d].views, visitantes: porDia[d].vis.size })),
    meios: conta(ext, (e) => e.meio),
    fontes: conta(ext, (e) => e.fonte),
    termos: conta(views, (e) => e.q),
    paginas: conta(views, (e) => e.p),
    cidades: conta(views, (e) => (!e.geo ? '' : e.geo.p && e.geo.p !== 'BR' ? 'Fora do Brasil (' + GEO.paisNome(e.geo.p) + ')' : e.geo.c || e.geo.e ? [e.geo.c, e.geo.e].filter(Boolean).join(' / ') : '')),
    aparelhos: conta(views, (e) => e.dev),
    sistemas: conta(views, (e) => e.so),
    anuncios: ads
  };
}

// apaga IP e identificador de eventos com mais de DIAS_IP dias (fica só o resto, para os totais)
function aplicarPrazo() {
  let n = 0;
  let arqs = [];
  try { arqs = fs.readdirSync(DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)); } catch (e) { return 0; }
  const limite = dia(Date.now() - DIAS_IP * 86400000);
  arqs.forEach((f) => {
    if (f.slice(0, 10) >= limite) return;
    const file = path.join(DIR, f);
    const txt = fs.readFileSync(file, 'utf8');
    if (!/"ip":|"v":/.test(txt)) return;
    const out = txt.split('\n').map((l) => { if (!l) return l; try { const e = JSON.parse(l); delete e.ip; delete e.v; return JSON.stringify(e); } catch (err) { return ''; } }).join('\n');
    fs.writeFileSync(file + '.tmp', out); fs.renameSync(file + '.tmp', file);
    CACHE.delete(f.slice(0, 10));
    n++;
  });
  return n;
}

// script que vai em cada página: conta a visita e os anúncios vistos/clicados
const SCRIPT = "(function(){if(!/^https?:$/.test(location.protocol))return;var v='';try{v=localStorage.getItem('ac-vid');if(!v){v=Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('ac-vid',v)}}catch(e){}" +
  "function m(o){o.v=v;o.p=location.pathname+location.search;var d=JSON.stringify(o);try{if(navigator.sendBeacon&&navigator.sendBeacon('/api/v',d))return}catch(e){}try{fetch('/api/v',{method:'POST',body:d,keepalive:true,headers:{'content-type':'text/plain'}})}catch(e){}}" +
  "var tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}" +
  "m({e:'view',r:document.referrer,sw:screen.width,sh:screen.height,lg:navigator.language||'',tz:tz});function h(a){var d=a.getAttribute('data-ad');if(d)return d;try{return new URL(a.href).hostname.replace(/^www\\./,'')}catch(e){return''}}" +
  // ainda na página: um sinal por minuto enquanto a aba está visível (até 2 h), para o "online agora" e o tempo no site
  "var np=0;setInterval(function(){if(np<120&&(!document.visibilityState||document.visibilityState==='visible')){np++;m({e:'pulse'})}},60000);" +
  // cliques em botões e links: só o texto do botão e o destino do link, nada do que a pessoa digita
  "var ult='',ultT=0;function ck(k,hh,x){k=String(k||'').replace(/\\s+/g,' ').trim().slice(0,80);var n=Date.now();if(!k&&!hh)return;if(k+hh===ult&&n-ultT<3000)return;ult=k+hh;ultT=n;var o={e:'clk',k:k,h:hh||''};if(x)o.x=x;m(o)}" +
  "window.tecEv=function(k){ck(k,'','mapa')};" +
  "document.addEventListener('click',function(ev){var t=ev.target;if(!t||!t.closest)return;var a=t.closest('a[rel~=sponsored]');if(a){m({e:'ad',ad:h(a)});return}" +
  "var b=t.closest('a,button,summary,[role=button],[role=option],label');if(!b||b.closest('[data-sem-clique]'))return;if(b.tagName==='LABEL'&&!b.querySelector('input[type=checkbox],input[type=radio]'))return;" +
  "var k=b.getAttribute('aria-label')||b.getAttribute('title')||b.innerText||b.textContent||'';var hh='';if(b.tagName==='A'&&b.href){try{var u=new URL(b.href);hh=u.origin===location.origin?u.pathname+u.hash:u.hostname.replace(/^www\\./,'')+u.pathname}catch(e){}}ck(k,hh)},true);" +
  "if('IntersectionObserver'in window){var vis={},io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting&&en.intersectionRatio>=.5){var k=h(en.target);if(k&&!vis[k]){vis[k]=1;m({e:'adv',ad:k})}io.unobserve(en.target)}})},{threshold:.5});" +
  "var sc=function(){document.querySelectorAll('a[rel~=sponsored]').forEach(function(a){if(!a.__ob){a.__ob=1;io.observe(a)}})};sc();setTimeout(sc,1500);setTimeout(sc,5000)}})();";

// pessoas diferentes nos últimos 5 min, na última hora e hoje (dia de Brasília); guardado por 10 s
let vivo = null;
function aoVivo() {
  const agora = Date.now();
  if (vivo && agora - vivo.em < 10000) return vivo;
  const hoje = dia(agora);
  const a = new Set(), h = new Set(), d = new Set();
  eventos(2).forEach((e) => {
    if (e.ev !== 'view' && e.ev !== 'pulse') return; // o sinal de presença mantém quem continua na página
    const k = e.v || e.ip;
    if (!k) return;
    if (dia(e.t) === hoje) d.add(k);
    if (agora - e.t <= 3600000) h.add(k);
    if (agora - e.t <= 300000) a.add(k);
  });
  vivo = { agora: a.size, hora: h.size, hoje: d.size, em: agora };
  return vivo;
}

// script do contador da página: atualiza a cada 30 s enquanto a aba estiver visível
const SCRIPT_VIVO = "(function(){if(!/^https?:$/.test(location.protocol))return;" +
  "function f(n){return Number(n||0).toLocaleString('pt-BR')}" +
  "function up(){var els=document.querySelectorAll('.aovivo');if(!els.length)return;if(document.visibilityState&&document.visibilityState!=='visible')return;fetch('/api/ao-vivo',{cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(d){if(!d||!d.hoje)return;" +
  "els.forEach(function(e){e.hidden=false;['agora','hora','hoje'].forEach(function(k){var b=e.querySelector('[data-av='+k+']');if(b)b.textContent=f(d[k])})})}).catch(function(){})}" +
  "function ini(){setTimeout(up,600);setInterval(up,30000);document.addEventListener('visibilitychange',up)}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ini);else ini()})();";

module.exports = { registrarServidor, modelo, aoVivo, SCRIPT_VIVO, registrar, resumo, eventos, aplicarPrazo, ipDe, origem, aparelho, dia, SCRIPT, DIR, DIAS_IP };
