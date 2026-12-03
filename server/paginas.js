// Páginas por estado, cidade e bairro, para aparecer em buscas como "vai chover em Campinas hoje".
//
//   /chuva                         estados
//   /chuva/sp                      cidades do estado, com as que têm aviso primeiro
//   /chuva/sp/campinas             avisos do INMET para a cidade, previsão, bairros
//   /chuva/sp/campinas/cambui      avisos para o bairro (ou zona/distrito)
//   /c/3509502, /b/350950205       links curtos (WhatsApp, notificação): redirecionam para a página
//   /sitemap.xml, /robots.txt
//
// Tudo é HTML pronto (sem depender de JavaScript para o conteúdo), com dados reais: avisos do último
// atual.json gravado pelo coletor e previsão do INMET buscada na hora (guardada por 1 h).
const L = require('./lugares');
const T = require('./tempo');

const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => n.toLocaleString('pt-BR');
const KIND_ART = { b: ['no bairro', 'Bairro'], s: ['na zona', 'Zona'], d: ['no distrito', 'Distrito'] };

/* ---------- previsão do INMET (por município, 1 h em memória) ---------- */

const PREV = new Map();
async function previsao(id) {
  const c = PREV.get(id);
  if (c && Date.now() - c.t < 3600000) return c.d;
  let d = null;
  try {
    const r = await fetch('https://apiprevmet3.inmet.gov.br/previsao/' + id, { signal: AbortSignal.timeout(4000) });
    if (r.ok) {
      const j = await r.json();
      const o = j && j[id];
      if (o && typeof o === 'object') {
        const P = [['manha', 'Manhã'], ['tarde', 'Tarde'], ['noite', 'Noite']];
        const um = (p) => ({ resumo: String(p.resumo || '').trim(), tmin: p.temp_min, tmax: p.temp_max });
        d = Object.keys(o).slice(0, 5).map((data) => {
          const x = o[data] || {};
          const partes = P.filter(([k]) => x[k]).map(([k, n]) => Object.assign({ p: n }, um(x[k])));
          const base = partes.length ? x.manha || x.tarde || x.noite : x;
          return { data: data, dia: String(base.dia_semana || '').split('-')[0], partes: partes, todo: partes.length ? null : um(x) };
        });
      }
    }
  } catch (e) { d = null; }
  if (d || !c) PREV.set(id, { t: d ? Date.now() : Date.now() - 3300000, d: d }); // falhou: tenta de novo em 5 min
  if (PREV.size > 6000) PREV.delete(PREV.keys().next().value);
  return d || (c && c.d) || null;
}

/* ---------- pedaços de HTML ---------- */

const CSS = `:root,[data-theme="dark"]{color-scheme:dark;--bg:#000;--card:#0B0B0B;--card2:#111;--line:rgba(255,255,255,.09);--line2:rgba(255,255,255,.16);--text:#FAFAFA;--soft:#D4D4D4;--muted:#A1A1A1;--hover:rgba(255,255,255,.07);--ink:#FFF;--ink-fg:#000;--dot:rgba(255,255,255,.12);--top:rgba(0,0,0,.72)}
[data-theme="light"]{color-scheme:light;--bg:#FFF;--card:#FFF;--card2:#FAFAFA;--line:rgba(0,0,0,.09);--line2:rgba(0,0,0,.16);--text:#0A0A0A;--soft:#404040;--muted:#6B6B6B;--hover:rgba(0,0,0,.05);--ink:#0A0A0A;--ink-fg:#FFF;--dot:rgba(0,0,0,.1);--top:rgba(255,255,255,.82)}
*{box-sizing:border-box}html{overflow-x:clip;background:var(--bg)}body{margin:0;font-family:Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.5;overflow-x:clip;-webkit-font-smoothing:antialiased}
body::before{content:'';position:absolute;inset:0 0 auto;height:420px;z-index:-1;pointer-events:none;background-image:radial-gradient(var(--dot) 1px,transparent 1.3px);background-size:22px 22px;-webkit-mask-image:radial-gradient(70% 70% at 50% 0%,#000 30%,transparent 100%);mask-image:radial-gradient(70% 70% at 50% 0%,#000 30%,transparent 100%)}
p,h1,h2,a,li,dd{overflow-wrap:anywhere}a{color:var(--text)}main{max-width:880px;margin:0 auto;padding:16px 16px 48px}@media (max-width:420px){.logo{font-size:17px}header .btn{padding:10px 14px}}@media (max-width:360px){header .btn{display:none}}
header{position:sticky;top:0;z-index:10;background:var(--top);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}header div{max-width:880px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:10px}
.logo{font-weight:800;font-size:19px;text-decoration:none;color:var(--text);display:flex;align-items:center;gap:8px;white-space:nowrap;margin-right:auto}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;max-width:100%;white-space:normal;text-align:center;line-height:1.25;padding:10px 18px;border-radius:999px;text-decoration:none;border:1px solid var(--line2);color:var(--text);background:transparent;font:inherit;font-weight:700;cursor:pointer;transition:background .2s,border-color .2s}
.btn:hover{background:var(--hover);border-color:var(--ink)}
.wa{background:#25D366;color:#052E16;border-color:#25D366}.wa:hover{background:#25D366;border-color:#25D366;filter:brightness(1.05)}.map{background:var(--ink);color:var(--ink-fg);border-color:var(--ink)}.map:hover{background:var(--ink)}
.tema{width:42px;height:42px;padding:0;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text);cursor:pointer;display:grid;place-items:center}
nav.bc{font-size:14px;color:var(--muted);margin:4px 0 12px}nav.bc a{color:var(--soft)}
h1{font-size:clamp(28px,6vw,46px);line-height:1.02;margin:8px 0 8px;letter-spacing:-.03em;font-weight:900}h2{font-size:22px;margin:34px 0 10px;letter-spacing:-.015em}
.sub{color:var(--soft);margin:0 0 18px}.box{position:relative;overflow:hidden;border-radius:18px;padding:18px 20px;margin:0 0 14px}
.box::after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.28) 50%,transparent 65%);background-size:220% 100%;animation:sh 3.8s linear infinite;pointer-events:none}
@keyframes sh{from{background-position:120% 0}to{background-position:-100% 0}}
.lvl{font-weight:600}.act{font-size:30px;font-weight:900;line-height:1.1;margin:4px 0 6px;letter-spacing:-.02em}
.card{border:1px solid var(--line);background:var(--card);border-radius:18px;padding:16px 18px;margin:0 0 12px}
.card dt{font-size:13px;color:var(--muted)}.card dd{margin:2px 0 10px}
.pill{display:inline-block;font-weight:700;font-size:13px;padding:3px 10px;border-radius:999px}
ul.tips{padding-left:20px;margin:6px 0 12px}ul.tips li{margin:4px 0;color:var(--soft)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,180px),1fr));gap:6px 14px;padding:0;list-style:none;margin:0}
.grid li{display:flex;align-items:center;gap:8px;min-height:32px;min-width:0}.grid a{color:var(--soft);text-decoration:none;transition:color .2s}.grid a:hover{color:var(--text);text-decoration:underline}
.dot{width:10px;height:10px;border-radius:50%;flex:none;box-shadow:0 0 0 1px var(--line2)}
.prev{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));gap:10px}.prev div{border:1px solid var(--line);background:var(--card2);border-radius:14px;padding:10px 12px;font-size:15px}
.muted{color:var(--muted);font-size:14px}.row{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}header .btn{white-space:nowrap}
footer{border-top:1px solid var(--line);color:var(--muted);font-size:14px}footer div{max-width:880px;margin:0 auto;padding:20px 16px}
#push-msg{margin:8px 0 0;color:var(--soft);font-size:15px}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;

const WA_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7c.1.2 1.9 2.9 4.6 4 1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.2z"/></svg>';

function waLink(lugar, a, link, agora) {
  let t;
  if (a) t = '⚠️ Aviso do INMET para ' + lugar + ': ' + a.ic + ' ' + a.tipo + ' (' + L.LV[a.lv].name + ').\n' + L.periodo(a, agora) + ' (horário de Brasília).\n' + L.LV[a.lv].action + ': ' + L.LV[a.lv].short;
  else t = 'Avisos do INMET para ' + lugar + ': nenhum aviso agora.';
  return 'https://wa.me/?text=' + encodeURIComponent(t + '\n\nVeja no Tempo e Chuva: ' + link);
}

// script pequeno da página: botão de alerta (push). Mesmo fluxo do mapa.
const SCRIPT_PUSH = `(function(){var b=document.getElementById('push-btn');if(!b)return;
if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){b.hidden=true;return;}
var lugar=b.getAttribute('data-lugar'),nome=b.getAttribute('data-nome'),m=document.getElementById('push-msg');
function lista(){try{return JSON.parse(localStorage.getItem('rc-push')||'[]')}catch(e){return[]}}
function salva(l){try{localStorage.setItem('rc-push',JSON.stringify(l))}catch(e){}}
function rot(){b.lastChild.textContent=lista().indexOf(lugar)>=0?' Alerta ativado neste aparelho · desligar':' '+b.getAttribute('data-rotulo');}
rot();b.hidden=false;
b.addEventListener('click',async function(){try{var reg=await navigator.serviceWorker.register('/sw.js');var sub=await reg.pushManager.getSubscription();var l=lista();
if(l.indexOf(lugar)>=0){if(sub)await fetch('/api/push/cancelar',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({endpoint:sub.endpoint,lugar:lugar})});salva(l.filter(function(x){return x!==lugar}));rot();m.textContent='Alerta desligado para '+nome+'.';return;}
var p=await Notification.requestPermission();if(p!=='granted'){m.textContent='As notificações estão bloqueadas no navegador. Libere nas configurações do site para receber alertas.';return;}
if(!sub){var k=await (await fetch('/api/push/chave')).json();var s=atob(k.chave.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((k.chave.length+3)%4));sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(s,function(c){return c.charCodeAt(0)})});}
var r=await fetch('/api/push/inscrever',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({inscricao:sub.toJSON(),lugar:lugar})});if(!r.ok)throw 0;
l.push(lugar);salva(l);rot();m.textContent='Pronto! Avisamos neste aparelho quando o INMET publicar aviso de Perigo ou Grande Perigo (chuva, temporal, granizo, calor, vento ou frio) para '+nome+'.';}
catch(e){m.textContent='Não foi possível ativar o alerta agora. Tente de novo mais tarde.';}});})();`;

const origem = (u) => { try { return new URL(u).origin; } catch (e) { return ''; } };
function pagina(o) {
  const ld = o.jsonld ? '<script type="application/ld+json">' + JSON.stringify(o.jsonld).replace(/</g, '\\u003c') + '</script>' : '';
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(o.title) + '</title><meta name="description" content="' + esc(o.desc) + '">' + (o.noindex ? '<meta name="robots" content="noindex,nofollow">' : '') + '' +
    '<link rel="canonical" href="' + esc(o.canonical) + '"><meta name="theme-color" content="#000000"><link rel="icon" type="image/svg+xml" href="/icone.svg"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap">' + require('./pwa').HEAD + (o.noindex ? '' : require('./adsense').HEAD()) +
    (o.noindex ? '' : '<meta name="robots" content="max-image-preview:large,max-snippet:-1">') +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Tempo e Chuva"><meta property="og:title" content="' + esc(o.title.replace(/ \| Tempo e Chuva$/, '')) + '"><meta property="og:description" content="' + esc(o.desc) + '"><meta property="og:url" content="' + esc(o.canonical) + '"><meta property="og:locale" content="pt_BR">' +
    '<meta property="og:image" content="' + esc(origem(o.canonical) + '/og.png') + '"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Tempo e Chuva: temperatura, previsão e avisos de chuva"><meta name="twitter:card" content="summary_large_image">' +
    '<script>try{document.documentElement.setAttribute("data-theme",localStorage.getItem("rc-tema")==="light"?"light":"dark")}catch(e){}</script><style>' + CSS + require('./pwa').CSS + (o.css || '') + (o.push ? require('./anuncios').CSS + require('./adsense').CSS : '') + '</style>' + ld + '</head><body>' +
    '<header><div><a class="logo" href="/"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5S5.4 9.9 5.4 14.6a6.6 6.6 0 0 0 13.2 0C18.6 9.9 12 2.5 12 2.5z" stroke="currentColor" stroke-width="2"></path><path d="M12 14.6v-3.4" stroke="currentColor" stroke-width="2"></path><path d="M12 14.6l2.9 1.7" stroke="#0EA5E9" stroke-width="2"></path><circle cx="12" cy="14.6" r="1.15" fill="currentColor"></circle></svg><span>Tempo <i style="font-style:normal;font-weight:500;opacity:.6">e</i> Chuva</span></a><button class="tema" type="button" id="tema" aria-label="Alternar entre modo claro e modo preto"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z"/></svg></button><a class="btn" href="/">Ver o mapa</a></div></header>' +
    '<main>' + o.corpo + (o.push ? '<div id="ad-crm-pagina"></div>' + require('./adsense').MULTIPLEX() : '') + '</main>' +
    '<footer><div>Avisos oficiais do Instituto Nacional de Meteorologia (INMET), organizados pelo Tempo e Chuva. Não é canal oficial do governo nem da Defesa Civil. Em emergência, ligue 199 (Defesa Civil) ou 193 (Bombeiros). Divisas com base em dados do IBGE. <a href="/sobre">Sobre</a> · <a href="/contato">Contato</a> · <a href="/anuncie">Anuncie aqui</a> · <a href="/privacidade">Privacidade</a></div></footer>' +
    '<script>(function(){var b=document.getElementById("tema");if(b)b.addEventListener("click",function(){var n=document.documentElement.getAttribute("data-theme")==="light"?"dark":"light";document.documentElement.setAttribute("data-theme",n);try{localStorage.setItem("rc-tema",n)}catch(e){}})})();</script>' + (o.push ? '<script>' + SCRIPT_PUSH + '</script><script>' + require('./adsense').SCRIPT() + require('./anuncios').SCRIPT + '</script>' : '') + (o.semContagem ? '' : '<script>' + require('./pwa').SCRIPT + '</script><script>' + require('./visitas').SCRIPT + '</script>') + (o.extraJs ? '<script>' + o.extraJs + '</script>' : '') + '</body></html>';
}

function migalhas(base, itens) {
  const html = '<nav class="bc" aria-label="Você está em">' + itens.map((it, i) => i < itens.length - 1 ? '<a href="' + esc(it[1]) + '">' + esc(it[0]) + '</a>' : '<span aria-current="page">' + esc(it[0]) + '</span>').join(' › ') + '</nav>';
  const ld = { '@type': 'BreadcrumbList', itemListElement: itens.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it[0], item: base + it[1] })) };
  return { html: html, ld: ld };
}

function blocoAvisos(lugarNome, lista, link, agora) {
  if (!lista.length) return '';
  return lista.map((a, i) => '<div class="card"><span class="pill" style="background:' + L.LV[a.lv].bg + ';color:' + L.LV[a.lv].fg + '">' + esc(L.LV[a.lv].name) + '</span>' +
    '<dl style="margin:10px 0 0"><dt>Aviso</dt><dd><strong>' + a.ic + ' ' + esc(a.tipo) + '</strong></dd><dt>Vale para</dt><dd>' + esc(L.periodo(a, agora)) + ' (horário de Brasília)</dd>' +
    (a.riscos ? '<dt>Riscos</dt><dd>' + esc(a.riscos) + '</dd>' : '') + '</dl>' +
    (i === 0 && a.instrucoes.length ? '<div class="muted">O que fazer</div><ul class="tips">' + a.instrucoes.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
    '<a class="btn wa" href="' + esc(waLink(lugarNome, a, link, agora)) + '" target="_blank" rel="noopener">' + WA_SVG + 'Enviar este aviso no WhatsApp</a></div>').join('');
}

function blocoPrevisao(pv, nome) {
  if (!pv || !pv.length) return '<h2>Previsão do INMET</h2><p class="muted">A previsão do INMET para ' + esc(nome) + ' não respondeu agora. Os avisos acima continuam valendo.</p>';
  const deg = (n) => (n == null || n === '' ? '' : n + '°');
  const d0 = pv[0];
  const hoje = (d0.partes.length ? d0.partes : [Object.assign({ p: 'Hoje' }, d0.todo)]).map((p) => '<div><strong>' + esc(p.p) + '</strong><br>' + esc(p.resumo) + '<br><span class="muted">' + esc([deg(p.tmin), deg(p.tmax)].filter(Boolean).join(' a ')) + '</span></div>').join('');
  const dias = pv.slice(1).map((d) => {
    const a = d.todo || d.partes[1] || d.partes[0] || {};
    const ps = d.todo ? [d.todo] : d.partes;
    const mn = Math.min(...ps.map((p) => +p.tmin).filter(isFinite)), mx = Math.max(...ps.map((p) => +p.tmax).filter(isFinite));
    return '<div><strong>' + esc(d.dia || d.data.slice(0, 5)) + '</strong><br>' + esc(a.resumo) + '<br><span class="muted">' + (isFinite(mn) ? mn + '°' : '') + (isFinite(mx) ? ' a ' + mx + '°' : '') + '</span></div>';
  }).join('');
  return '<h2>Previsão do INMET para hoje</h2><div class="prev">' + hoje + '</div>' + (dias ? '<h2>Próximos dias</h2><div class="prev">' + dias + '</div>' : '');
}

// pergunta de calor/tempo seco: só entra quando o INMET tem aviso desse tipo (agora ou nas próximas 72 h)
function calorTexto(em, at, prox, agora) {
  const quente = (a) => /calor|umidade/i.test(a.tipo);
  const a = at.find(quente), p = prox.find(quente);
  if (!a && !p) return null;
  const x = a || p;
  return ['Tem alerta de calor ' + em + '?', (a ? 'Sim. O INMET tem aviso de ' + x.tipo.toLowerCase() + ' (' + L.LV[x.lv].name + ') valendo agora: ' : 'Há aviso de ' + x.tipo.toLowerCase() + ' (' + L.LV[x.lv].name + ') do INMET a partir de ' + L.dia(x.t0, agora) + ', ' + L.hhmm(x.t0) + ': ') +
    L.periodo(x, agora).replace(/^./, (c) => c.toLowerCase()) + '. Beba água, evite sol forte entre 10h e 16h e cuide de crianças, idosos e animais.'];
}

function resumoTexto(nome, at, prox, agora) {
  if (at.length) {
    const a = at[0];
    return 'Sim, há aviso de ' + a.tipo.toLowerCase() + ' (' + L.LV[a.lv].name + ') do INMET para ' + nome + ': ' + L.periodo(a, agora).replace(/^./, (c) => c.toLowerCase()) + '.';
  }
  if (prox.length) return 'Não há aviso do INMET valendo agora para ' + nome + ', mas há aviso de ' + prox[0].tipo.toLowerCase() + ' a partir de ' + L.dia(prox[0].t0, agora) + ', ' + L.hhmm(prox[0].t0) + '.';
  return 'Não há aviso do INMET para ' + nome + ' agora. Veja a previsão abaixo.';
}

function botaoPush(lugar, nome, rotulo) {
  return '<div style="margin:14px 0"><button id="push-btn" class="btn" type="button" hidden data-lugar="' + esc(lugar) + '" data-nome="' + esc(nome) + '" data-rotulo="' + esc(rotulo) + '">' +
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg><span> ' + esc(rotulo) + '</span></button><p id="push-msg" role="status"></p></div>';
}

function nivelDe(lugar, T, lista) { const a = L.avisosDe(lugar, T, lista); return a.length ? a[0].lv : 0; }

/* ---------- tempo agora e perguntas comuns ("quantos graus em...", "tempo na Bahia") ---------- */

// preposição de cada estado: "na Bahia", "no Rio de Janeiro", "em Minas Gerais"
const PREP = { ro: 'em', ac: 'no', am: 'no', rr: 'em', pa: 'no', ap: 'no', to: 'no', ma: 'no', pi: 'no', ce: 'no', rn: 'no', pb: 'na', pe: 'em', al: 'em', se: 'em',
  ba: 'na', mg: 'em', es: 'no', rj: 'no', sp: 'em', pr: 'no', sc: 'em', rs: 'no', ms: 'em', mt: 'em', go: 'em', df: 'no' };
const CAPITAL = { ro: '1100205', ac: '1200401', am: '1302603', rr: '1400100', pa: '1501402', ap: '1600303', to: '1721000', ma: '2111300', pi: '2211001', ce: '2304400',
  rn: '2408102', pb: '2507507', pe: '2611606', al: '2704302', se: '2800308', ba: '2927408', mg: '3106200', es: '3205309', rj: '3304557', sp: '3550308',
  pr: '4106902', sc: '4205407', rs: '4314902', ms: '5002704', mt: '5103403', go: '5208707', df: '5300108' };
// como as pessoas escrevem na busca e nas redes ("tempo em bh", "tempo floripa")
const APELIDO = { '3106200': 'BH', '4205407': 'Floripa', '4314902': 'POA', '3550308': 'SP', '3304557': 'Rio' };
const noEstado = (uf, estado) => (PREP[uf] || 'em') + ' ' + estado;

// mínima e máxima de hoje na previsão do INMET
function hojeFaixa(pv) {
  if (!pv || !pv.length) return null;
  const ps = pv[0].todo ? [pv[0].todo] : pv[0].partes;
  const mn = Math.min(...ps.map((p) => +p.tmin).filter(isFinite)), mx = Math.max(...ps.map((p) => +p.tmax).filter(isFinite));
  const tarde = pv[0].partes.find((p) => p.p === 'Tarde') || ps[0] || {};
  return { min: isFinite(mn) ? mn : null, max: isFinite(mx) ? mx : null, resumo: String(tarde.resumo || '').replace(/\.$/, '') };
}
function diaTexto(d) {
  if (!d) return '';
  const ps = d.todo ? [d.todo] : d.partes;
  const mn = Math.min(...ps.map((p) => +p.tmin).filter(isFinite)), mx = Math.max(...ps.map((p) => +p.tmax).filter(isFinite));
  const r = (d.todo || d.partes[1] || d.partes[0] || {}).resumo || '';
  return String(r).replace(/\.$/, '') + (isFinite(mn) && isFinite(mx) ? ', mínima de ' + mn + '° e máxima de ' + mx + '°' : '');
}
function agoraTexto(med) {
  return med.temp + '°C' + (med.ceu ? ', ' + med.ceu : '') + (med.ur ? ', umidade de ' + med.ur + '%' : '') + ' (medido às ' + L.hhmm(med.t) + ' no ' + T.onde(med) + ')';
}

// cartão "agora": temperatura medida no aeroporto mais próximo; sem estação perto, a faixa da previsão
function blocoAgora(med, fx, nome) {
  if (med) {
    return '<div class="agora"><div class="ag-t">' + med.temp + '<span>°C</span></div><div class="ag-i"><strong>Agora em ' + esc(nome) + '</strong>' +
      '<span>' + esc([med.ceu, med.ur ? 'umidade ' + med.ur + '%' : '', med.vento != null ? 'vento ' + med.vento + ' km/h' : ''].filter(Boolean).join(' · ')) + '</span>' +
      (fx && fx.min != null ? '<span>Hoje: mínima ' + fx.min + '° e máxima ' + fx.max + '°' + (fx.resumo ? ' · ' + esc(fx.resumo.toLowerCase()) : '') + '</span>' : '') +
      '<span class="muted">Medido às ' + L.hhmm(med.t) + ' na estação do ' + esc(T.onde(med)) + (med.km > 2 ? ', a ' + med.km + ' km' : '') + '.</span></div></div>';
  }
  if (fx && fx.min != null) {
    return '<div class="agora"><div class="ag-t ag-f">' + fx.min + '°<i>a</i>' + fx.max + '°</div><div class="ag-i"><strong>Hoje em ' + esc(nome) + '</strong>' +
      (fx.resumo ? '<span>' + esc(fx.resumo) + '</span>' : '') + '<span class="muted">Mínima e máxima da previsão do INMET. Não há estação de medição a menos de ' + T.MAX_KM + ' km para mostrar a temperatura deste instante.</span></div></div>';
  }
  return '';
}

// perguntas e respostas visíveis + FAQPage (buscadores e assistentes de IA leem a resposta pronta)
function blocoFaq(itens) {
  const ok = itens.filter((x) => x && x[1]);
  return {
    html: '<h2>Perguntas comuns</h2><div class="faq">' + ok.map((x) => '<details><summary>' + esc(x[0]) + '</summary><p>' + esc(x[1]) + '</p></details>').join('') + '</div>',
    ld: { '@type': 'FAQPage', mainEntity: ok.map((x) => ({ '@type': 'Question', name: x[0], acceptedAnswer: { '@type': 'Answer', text: x[1] } })) }
  };
}
// perguntas de uma cidade ou bairro, com as respostas montadas dos dados de agora
function faqLugar(nome, ap, med, fx, pv, at, prox, agora, estadoTxt, emNome) {
  const em = emNome || 'em ' + nome;
  const atC = at.filter((a) => a.chuva);
  const faixa = fx && fx.min != null ? 'mínima de ' + fx.min + '° e máxima de ' + fx.max + '°' : '';
  const partes = pv && pv[0] ? (pv[0].todo ? [Object.assign({ p: 'O dia' }, pv[0].todo)] : pv[0].partes) : [];
  const hoje = partes.length ? partes.map((p) => p.p + ': ' + String(p.resumo).replace(/\.$/, '').toLowerCase()).join('. ') + '.' : '';
  return blocoFaq([
    ['Quantos graus está fazendo ' + em + ' agora?', med ? 'Agora faz ' + agoraTexto(med) + '.' + (faixa ? ' A previsão do INMET para hoje é de ' + faixa + '.' : '')
      : faixa ? 'Não há estação de medição a menos de ' + T.MAX_KM + ' km. A previsão do INMET para hoje ' + em + ' é de ' + faixa + '.' : ''],
    ['Qual a previsão do tempo para hoje ' + em + (ap ? ' (' + ap + ')' : '') + '?', hoje ? hoje + (faixa ? ' Temperatura: ' + faixa + '.' : '') + ' Fonte: INMET.' : ''],
    ['Vai chover ' + em + ' hoje?', resumoTexto(nome, at.filter((a) => a.chuva), prox.filter((a) => a.chuva), agora)],
    calorTexto(em, at, prox, agora),
    ['Como vai estar o tempo amanhã ' + em + '?', pv && pv[1] ? (pv[1].dia ? pv[1].dia + ': ' : 'Amanhã: ') + diaTexto(pv[1]) + '. Fonte: INMET.' : ''],
    ['Tem alerta de temporal ' + em + '?', atC.length ? 'Sim. O INMET tem aviso de ' + atC[0].tipo.toLowerCase() + ' (' + L.LV[atC[0].lv].name + ') valendo agora. ' + L.LV[atC[0].lv].short
      : 'Não há alerta de temporal do INMET valendo agora ' + em + '. Ative o alerta nesta página para ser avisado quando houver aviso de Perigo ou Grande Perigo.'],
    estadoTxt ? ['Onde vejo o tempo ' + estadoTxt + '?', 'Na página do Tempo e Chuva de cada estado estão a temperatura medida agora nos aeroportos, os avisos do INMET em todas as cidades e o mapa ao vivo.'] : null
  ]);
}
const CSS_TEMPO ='.agora{display:flex;align-items:center;gap:18px;margin:16px 0;padding:18px 20px;border:1px solid var(--line2);border-radius:20px;background:var(--card)}' +
  '.ag-t{flex:none;font-size:64px;font-weight:900;letter-spacing:-.05em;line-height:1;font-variant-numeric:tabular-nums}.ag-t span{font-size:24px;font-weight:700;letter-spacing:0;vertical-align:top;margin-left:2px;color:var(--muted)}' +
  '.ag-f{font-size:44px}.ag-f i{font-style:normal;font-size:18px;font-weight:600;color:var(--muted);margin:0 6px}' +
  '.ag-i{display:flex;flex-direction:column;gap:3px;min-width:0;line-height:1.4}.ag-i strong{font-size:16px}' +
  '@media (max-width:420px){.agora{flex-direction:column;align-items:flex-start;gap:8px}.ag-t{font-size:56px}}' +
  '.faq{display:grid;gap:8px}.faq details{border:1px solid var(--line);border-radius:14px;background:var(--card);padding:0 16px}.faq summary{cursor:pointer;padding:14px 0;font-weight:700;list-style:none}' +
  '.faq summary::-webkit-details-marker{display:none}.faq summary::after{content:"+";float:right;color:var(--muted);font-weight:400}.faq details[open] summary::after{content:"−"}.faq p{margin:0 0 14px;color:var(--soft);line-height:1.55}' +
  '.temps{list-style:none;padding:0;margin:0;display:grid;gap:6px}.temps li{display:flex;align-items:baseline;gap:10px;padding:10px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card)}' +
  '.temps b{font-size:20px;font-weight:800;min-width:3.2ch;font-variant-numeric:tabular-nums}.temps a{font-weight:600}.temps .muted{margin-left:auto;font-size:13px;text-align:right}';

/* ---------- páginas ---------- */

async function paginaCidade(m, base, av) {
  const agora = Date.now();
  const at = L.avisosDe(m, agora, av.lista), prox = L.proximosDe(m, agora, av.lista);
  const lv = at.length ? at[0].lv : 0, V = L.LV[lv];
  const nome = m.nome + ' (' + m.sigla + ')', lugarNome = m.nome + ' - ' + m.sigla;
  const link = base + m.url;
  const [pv, med] = await Promise.all([previsao(m.id), T.perto(m.c)]);
  const fx = hojeFaixa(pv), ap = APELIDO[m.id];
  const bc = migalhas(base, [['Início', '/'], ['Tempo no Brasil', '/chuva'], [m.estado, '/chuva/' + m.sigla.toLowerCase()], [m.nome, m.url]]);
  let corpo = bc.html + '<h1>Tempo em ' + esc(m.nome) + ' hoje</h1>' +
    '<p class="sub">Temperatura agora, previsão do tempo e avisos do INMET (chuva, calor, vento) para ' + esc(nome) + (ap ? ', ' + esc(ap) : '') + (av.coletadoEm ? '. Atualizado às ' + L.hhmm(Date.parse(av.coletadoEm)) + ' (horário de Brasília)' : '') + '.</p>' +
    blocoAgora(med, fx, m.nome) +
    '<h2>Vai chover em ' + esc(m.nome) + ' hoje?</h2>' +
    '<div class="box" style="background:' + V.bg + ';color:' + V.fg + '"><div class="lvl">' + esc(V.name) + '</div><div class="act">' + esc(V.action) + '</div><div>' + esc(resumoTexto(m.nome, at, prox, agora)) + '</div></div>';
  if (!av.ok) corpo += '<p class="card">Os avisos do INMET não puderam ser lidos agora. Tente de novo em alguns minutos.</p>';
  corpo += blocoAvisos(lugarNome, at, link, agora);
  if (!at.length) corpo += '<div class="row"><a class="btn wa" href="' + esc(waLink(lugarNome, null, link, agora)) + '" target="_blank" rel="noopener">' + WA_SVG + 'Enviar no WhatsApp</a></div>';
  corpo += '<div class="row"><a class="btn map" href="/#c=' + m.id + '">Ver ' + esc(m.nome) + ' no mapa</a></div>';
  corpo += botaoPush(m.id, m.nome, 'Receber alerta de temporal em ' + m.nome);
  if (prox.length) corpo += '<h2>Próximos avisos</h2>' + prox.slice(0, 5).map((a) => '<div class="card"><span class="pill" style="background:' + L.LV[a.lv].bg + ';color:' + L.LV[a.lv].fg + '">' + esc(L.LV[a.lv].name) + '</span> <strong>' + a.ic + ' ' + esc(a.tipo) + '</strong><div class="muted">' + esc(L.periodo(a, agora)) + '</div></div>').join('');
  corpo += blocoPrevisao(pv, m.nome);
  if (m.B && m.B.length) {
    const kd = L.KIND[m.B[0].k] || L.KIND.b;
    const B = m.B.map((b) => ({ b: b, lv: nivelDe(b, agora, at.length ? at : av.lista) }));
    const com = B.filter((x) => x.lv > 0).length;
    corpo += '<h2>Avisos por ' + kd.one + '</h2><p class="muted">' + fmt(com) + ' de ' + fmt(B.length) + ' ' + kd.many + ' de ' + esc(m.nome) + ' com aviso do INMET agora. Toque no ' + kd.one + ' para ver o detalhe.</p>' +
      '<ul class="grid">' + B.map((x) => '<li><span class="dot" style="background:' + L.LV[x.lv].bg + '" aria-hidden="true"></span><a href="' + esc(x.b.url) + '">' + esc(x.b.nome) + '</a></li>').join('') + '</ul>';
  }
  // outras cidades do estado com aviso (ajuda a navegar e a encontrar a cidade vizinha)
  const viz = L.lugares().byUf[m.sigla.toLowerCase()].filter((x) => x !== m).map((x) => ({ x: x, lv: nivelDe(x, agora, av.lista) })).filter((y) => y.lv > 0)
    .sort((a, b) => b.lv - a.lv || a.x.nome.localeCompare(b.x.nome, 'pt-BR')).slice(0, 24);
  if (viz.length) corpo += '<h2>Outras cidades de ' + esc(m.estado) + ' com aviso</h2><ul class="grid">' + viz.map((y) => '<li><span class="dot" style="background:' + L.LV[y.lv].bg + '" aria-hidden="true"></span><a href="' + esc(y.x.url) + '">' + esc(y.x.nome) + '</a></li>').join('') + '</ul>';
  const fq = faqLugar(m.nome, ap, med, fx, pv, at, prox, agora, noEstado(m.sigla.toLowerCase(), m.estado));
  corpo += fq.html;
  corpo += '<p class="muted" style="margin-top:28px"><a href="/chuva/' + m.sigla.toLowerCase() + '">Tempo ' + esc(noEstado(m.sigla.toLowerCase(), m.estado)) + ': todas as cidades</a></p>';
  const desc = (med ? 'Agora em ' + m.nome + ': ' + med.temp + '°C' + (med.ceu ? ', ' + med.ceu : '') + '. ' : '') + (fx && fx.min != null ? 'Hoje: ' + fx.min + '° a ' + fx.max + '°' + (fx.resumo ? ', ' + fx.resumo.toLowerCase() : '') + '. ' : '') +
    resumoTexto(m.nome, at, prox, agora) + ' Previsão, bairros e mapa ao vivo.';
  return pagina({
    title: 'Tempo em ' + m.nome + (ap ? ' (' + ap + ')' : '') + ' hoje' + (med ? ': ' + med.temp + '°C agora' : '') + ', previsão e chuva | Tempo e Chuva', desc: desc, canonical: link, corpo: corpo, push: true, css: CSS_TEMPO,
    jsonld: { '@context': 'https://schema.org', '@graph': [bc.ld, fq.ld, { '@type': 'WebPage', name: 'Tempo em ' + m.nome + ' hoje', url: link, dateModified: av.coletadoEm || undefined, inLanguage: 'pt-BR', about: { '@type': 'City', name: m.nome, alternateName: ap || undefined, containedInPlace: { '@type': 'State', name: m.estado } } }] }
  });
}

async function paginaBairro(b, base, av) {
  const m = b.mun, agora = Date.now();
  const at = L.avisosDe(b, agora, av.lista), prox = L.proximosDe(b, agora, av.lista);
  const lv = at.length ? at[0].lv : 0, V = L.LV[lv];
  const art = KIND_ART[b.k] || KIND_ART.b;
  const lugarNome = b.nome + ', ' + m.nome + ' - ' + m.sigla;
  const link = base + b.url;
  const [pv, med] = await Promise.all([previsao(m.id), T.perto(b.c || m.c)]);
  const fx = hojeFaixa(pv);
  const bc = migalhas(base, [['Início', '/'], [m.estado, '/chuva/' + m.sigla.toLowerCase()], [m.nome, m.url], [b.nome, b.url]]);
  let corpo = bc.html + '<h1>Tempo ' + art[0] + ' ' + esc(b.nome) + ', ' + esc(m.nome) + '</h1>' +
    '<p class="sub">' + art[1] + ' ' + esc(b.nome) + ', ' + esc(m.nome) + ' (' + m.sigla + '). Temperatura agora, previsão e avisos do INMET' + (av.coletadoEm ? ', atualizados às ' + L.hhmm(Date.parse(av.coletadoEm)) + ' (horário de Brasília)' : '') + '.</p>' +
    blocoAgora(med, fx, b.nome) +
    '<h2>Vai chover ' + art[0] + ' ' + esc(b.nome) + ' hoje?</h2>' +
    '<div class="box" style="background:' + V.bg + ';color:' + V.fg + '"><div class="lvl">' + esc(V.name) + '</div><div class="act">' + esc(V.action) + '</div><div>' + esc(resumoTexto(b.nome, at, prox, agora)) + '</div></div>';
  corpo += blocoAvisos(lugarNome, at, link, agora);
  if (!at.length) corpo += '<div class="row"><a class="btn wa" href="' + esc(waLink(lugarNome, null, link, agora)) + '" target="_blank" rel="noopener">' + WA_SVG + 'Enviar no WhatsApp</a></div>';
  corpo += '<div class="row"><a class="btn map" href="/#b=' + b.id + '">Ver ' + esc(b.nome) + ' no mapa</a><a class="btn" href="' + esc(m.url) + '">Avisos de ' + esc(m.nome) + '</a></div>';
  corpo += botaoPush(b.id, b.nome, 'Receber alerta de temporal ' + art[0] + ' ' + b.nome);
  if (prox.length) corpo += '<h2>Próximos avisos</h2>' + prox.slice(0, 5).map((a) => '<div class="card"><span class="pill" style="background:' + L.LV[a.lv].bg + ';color:' + L.LV[a.lv].fg + '">' + esc(L.LV[a.lv].name) + '</span> <strong>' + a.ic + ' ' + esc(a.tipo) + '</strong><div class="muted">' + esc(L.periodo(a, agora)) + '</div></div>').join('');
  corpo += blocoPrevisao(pv, m.nome);
  corpo += '<p class="muted">A previsão do INMET é para o município de ' + esc(m.nome) + '. O aviso vale para o ' + (L.KIND[b.k] || L.KIND.b).one + ' quando a área do aviso do INMET cobre o ' + (L.KIND[b.k] || L.KIND.b).one + '.</p>';
  const viz = m.B.filter((x) => x !== b).slice(0, 400);
  corpo += '<h2>Outros ' + (L.KIND[b.k] || L.KIND.b).many + ' de ' + esc(m.nome) + '</h2><ul class="grid">' + viz.map((x) => '<li><a href="' + esc(x.url) + '">' + esc(x.nome) + '</a></li>').join('') + '</ul>';
  const fq = faqLugar(b.nome, null, med, fx, pv, at, prox, agora, null, art[0] + ' ' + b.nome);
  const viz2 = corpo.lastIndexOf('<h2>Outros ');
  corpo = corpo.slice(0, viz2) + fq.html + corpo.slice(viz2);
  const desc = (med ? 'Agora ' + art[0] + ' ' + b.nome + ': ' + med.temp + '°C' + (med.ceu ? ', ' + med.ceu : '') + '. ' : '') + (fx && fx.min != null ? 'Hoje: ' + fx.min + '° a ' + fx.max + '°. ' : '') +
    resumoTexto(b.nome + ' (' + m.nome + ' - ' + m.sigla + ')', at, prox, agora) + ' Previsão e mapa ao vivo.';
  return pagina({
    title: 'Tempo ' + art[0] + ' ' + b.nome + ' (' + m.nome + ') hoje' + (med ? ': ' + med.temp + '°C agora' : '') + ', previsão e chuva | Tempo e Chuva', desc: desc, canonical: link, corpo: corpo, push: true, css: CSS_TEMPO,
    jsonld: { '@context': 'https://schema.org', '@graph': [bc.ld, fq.ld, { '@type': 'WebPage', name: 'Tempo ' + art[0] + ' ' + b.nome + ', ' + m.nome, url: link, dateModified: av.coletadoEm || undefined, inLanguage: 'pt-BR', about: { '@type': 'Place', name: b.nome + ', ' + m.nome + ' - ' + m.sigla } }] }
  });
}

// município mais próximo de uma estação (para ligar "aeroporto de X" à página da cidade)
function cidadePerto(x, lista) {
  let best = null, bd = 1e9;
  lista.forEach((m) => { if (!m.c) return; const d = T.km(x.lat, x.lon, m.c[1], m.c[0]); if (d < bd) { bd = d; best = m; } });
  return bd < 60 ? best : null;
}
function linhaTemp(x, m) {
  return '<li><b>' + x.temp + '°</b>' + (m ? '<a href="' + esc(m.url) + '">' + esc(m.nome) + '</a>' : '<span>' + esc(T.onde(x)) + '</span>') +
    '<span class="muted">' + esc([x.ceu, x.ur ? x.ur + '%' : ''].filter(Boolean).join(' · ')) + '<br>' + L.hhmm(x.t) + '</span></li>';
}
// "na Bahia" -> "da Bahia", "em Minas Gerais" -> "de Minas Gerais"
const doEstado = (no) => no.replace(/^(em|na|no) /, (s) => ({ 'em ': 'de ', 'na ': 'da ', 'no ': 'do ' })[s]);

async function paginaEstado(sigla, base, av) {
  const lista = L.lugares().byUf[sigla], agora = Date.now();
  const m0 = lista[0], estado = m0.estado, no = noEstado(sigla, estado), de = doEstado(no);
  const cap = L.lugares().byId[CAPITAL[sigla]];
  const [todas, pvCap, medCap] = await Promise.all([T.leituras(), cap ? previsao(cap.id) : null, cap ? T.perto(cap.c) : null]);
  const fxCap = hojeFaixa(pvCap);
  const C = lista.map((m) => ({ m: m, lv: nivelDe(m, agora, av.lista) }));
  const c = [0, 0, 0, 0]; C.forEach((x) => c[x.lv]++);
  const com = C.length - c[0];
  const url = '/chuva/' + sigla, link = base + url;
  // temperatura medida agora nos aeroportos do estado, da mais quente para a mais fria
  const meds = todas.filter((x) => String(x.uf).toUpperCase() === sigla.toUpperCase()).map((x) => ({ x: x, m: cidadePerto(x, lista) }))
    .sort((a, b) => b.x.temp - a.x.temp);
  const nomeDe = (y) => (y.m ? y.m.nome : T.onde(y.x));
  const bc = migalhas(base, [['Início', '/'], ['Tempo no Brasil', '/chuva'], [estado, url]]);
  const txt = 'Avisos do INMET ' + no + ': ' + fmt(com) + ' de ' + fmt(C.length) + ' municípios com aviso agora (Grande Perigo: ' + fmt(c[3]) + ', Perigo: ' + fmt(c[2]) + ', Perigo Potencial: ' + fmt(c[1]) + ').';
  const faixaEst = meds.length ? (meds.length > 1 && meds[0].x.temp !== meds[meds.length - 1].x.temp ? 'de ' + meds[meds.length - 1].x.temp + '° a ' + meds[0].x.temp + '°' : meds[0].x.temp + '°') : '';
  let corpo = bc.html + '<h1>Tempo ' + esc(no) + ' hoje</h1><p class="sub">Temperatura agora, previsão do tempo e avisos do INMET nas ' + fmt(C.length) + ' cidades ' + esc(de) + '.</p>';
  if (cap) corpo += blocoAgora(medCap, fxCap, cap.nome + ', a capital') + '<div class="row"><a class="btn" href="' + esc(cap.url) + '">Tempo em ' + esc(cap.nome) + '</a></div>';
  if (meds.length) corpo += '<h2>Quantos graus ' + esc(no) + ' agora</h2><p class="muted">Temperatura medida na última hora nas estações dos aeroportos ' + esc(de) + ', da mais quente para a mais fria.</p><ul class="temps">' + meds.map((y) => linhaTemp(y.x, y.m)).join('') + '</ul>';
  corpo += '<h2>Vai chover ' + esc(no) + ' hoje?</h2><p>' + esc(txt) + '</p>' +
    '<div class="row"><a class="btn wa" href="https://wa.me/?text=' + esc(encodeURIComponent(txt + '\n\nVeja no Tempo e Chuva: ' + link)) + '" target="_blank" rel="noopener">' + WA_SVG + 'Enviar no WhatsApp</a><a class="btn map" href="/#e=' + sigla.toUpperCase() + '">Ver no mapa</a></div>';
  [3, 2, 1].forEach((l) => {
    const g = C.filter((x) => x.lv === l);
    if (g.length) corpo += '<h2>' + esc(L.LV[l].name) + ' (' + fmt(g.length) + ')</h2><ul class="grid">' + g.map((x) => '<li><span class="dot" style="background:' + L.LV[l].bg + '" aria-hidden="true"></span><a href="' + esc(x.m.url) + '">' + esc(x.m.nome) + '</a></li>').join('') + '</ul>';
  });
  const ult = meds[meds.length - 1];
  const fq = blocoFaq([
    ['Quantos graus está fazendo ' + no + ' agora?', meds.length && meds[0].x.temp === ult.x.temp ? 'Agora ' + no + (meds.length > 1 ? ' todas as ' + meds.length + ' estações dos aeroportos marcam ' : ' a estação do ' + T.onde(meds[0].x) + ' marca ') + meds[0].x.temp + '°C (medição das ' + L.hhmm(meds[0].x.t) + ').'
      : meds.length ? 'Agora ' + no + ' as estações dos aeroportos marcam ' + faixaEst + '. A mais quente é ' + nomeDe(meds[0]) + ', com ' + meds[0].x.temp + '°C' +
      (meds.length > 1 ? ', e a mais fria é ' + nomeDe(ult) + ', com ' + ult.x.temp + '°C' : '') + ' (medição das ' + L.hhmm(meds[0].x.t) + ').' : ''],
    cap ? ['Qual o tempo em ' + cap.nome + ' hoje?', (medCap ? 'Agora faz ' + agoraTexto(medCap) + '. ' : '') + (fxCap && fxCap.min != null ? 'Hoje: mínima de ' + fxCap.min + '° e máxima de ' + fxCap.max + '°' + (fxCap.resumo ? ', ' + fxCap.resumo.toLowerCase() : '') + '. Fonte: INMET.' : '')] : null,
    ['Tem aviso do tempo ' + no + ' hoje?', com ? 'Há aviso do INMET para ' + fmt(com) + ' dos ' + fmt(C.length) + ' municípios ' + de + ' agora: ' + fmt(c[3]) + ' em Grande Perigo, ' + fmt(c[2]) + ' em Perigo e ' + fmt(c[1]) + ' em Perigo Potencial.' : 'Não há aviso do INMET valendo agora ' + no + '.'],
    ['Como saber o tempo na minha cidade ' + no + '?', 'Escolha a cidade na lista desta página. Cada cidade tem temperatura, previsão do INMET para 5 dias, avisos por bairro e alerta no celular.']
  ]);
  corpo += fq.html;
  corpo += '<h2>Todas as cidades ' + esc(de) + '</h2><ul class="grid">' + C.map((x) => '<li><a href="' + esc(x.m.url) + '">' + esc(x.m.nome) + '</a></li>').join('') + '</ul>';
  const desc = (faixaEst ? 'Agora ' + no + ': ' + faixaEst + ' nos aeroportos' + (medCap && cap ? ', ' + medCap.temp + '°C em ' + cap.nome : '') + '. ' : '') + 'Avisos do INMET em ' + fmt(com) + ' de ' + fmt(C.length) + ' cidades. Previsão por cidade e bairro.';
  return pagina({
    title: 'Tempo ' + no + ' hoje' + (medCap && cap ? ': ' + medCap.temp + '°C em ' + cap.nome : '') + ', temperatura e chuva | Tempo e Chuva', desc: desc, canonical: link, corpo: corpo, css: CSS_TEMPO,
    jsonld: { '@context': 'https://schema.org', '@graph': [bc.ld, fq.ld, { '@type': 'WebPage', name: 'Tempo ' + no + ' hoje', url: link, dateModified: av.coletadoEm || undefined, inLanguage: 'pt-BR', about: { '@type': 'State', name: estado } }] }
  });
}

async function paginaBrasil(base, av) {
  const agora = Date.now(), G = L.lugares();
  const ufs = Object.keys(G.byUf).map((s) => {
    const l = G.byUf[s]; const c = [0, 0, 0, 0];
    l.forEach((m) => c[nivelDe(m, agora, av.lista)]++);
    return { s: s, nome: l[0].estado, tot: l.length, c: c };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const caps = (await Promise.all(Object.keys(CAPITAL).map(async (s) => { const m = G.byId[CAPITAL[s]]; return m ? { m: m, med: await T.perto(m.c) } : null; })))
    .filter((x) => x && x.med).sort((a, b) => b.med.temp - a.med.temp);
  const bc = migalhas(base, [['Início', '/'], ['Tempo no Brasil', '/chuva']]);
  let corpo = bc.html + '<h1>Previsão do tempo hoje no Brasil</h1><p class="sub">Temperatura agora nas capitais e avisos do INMET (chuva, calor, vento, frio) em todos os estados, cidades e bairros.</p>';
  if (caps.length) corpo += '<h2>Quantos graus nas capitais agora</h2><ul class="temps">' + caps.map((y) => linhaTemp(y.med, y.m)).join('') + '</ul>';
  corpo += '<h2>Tempo por estado</h2><ul class="grid">' + ufs.map((u) => { const al = u.tot - u.c[0]; const lv = u.c[3] ? 3 : u.c[2] ? 2 : u.c[1] ? 1 : 0; return '<li><span class="dot" style="background:' + L.LV[lv].bg + '" aria-hidden="true"></span><a href="/chuva/' + u.s + '">' + esc(u.nome) + '</a> <span class="muted">' + fmt(al) + ' com aviso</span></li>'; }).join('') + '</ul>';
  const q = caps.length > 1 ? caps[0] : null, f = caps.length > 1 ? caps[caps.length - 1] : null;
  const fq = blocoFaq([
    q ? ['Qual a capital mais quente agora?', q.m.nome + ' (' + q.m.sigla + '), com ' + q.med.temp + '°C medidos às ' + L.hhmm(q.med.t) + '. A mais fria é ' + f.m.nome + ' (' + f.m.sigla + '), com ' + f.med.temp + '°C.'] : null,
    ['Onde ver a previsão do tempo da minha cidade?', 'Escolha o estado e depois a cidade. Cada página mostra a temperatura medida agora, a previsão do INMET para 5 dias, os avisos do INMET por bairro e o mapa ao vivo.'],
    ['De onde vêm os dados?', 'Avisos e previsão do Instituto Nacional de Meteorologia (INMET), pluviômetros e alertas do CEMADEN, nível dos rios da ANA e temperatura medida nas estações dos aeroportos (METAR). Tudo atualizado a cada minuto.']
  ]);
  corpo += fq.html;
  return pagina({ title: 'Previsão do tempo hoje no Brasil: temperatura agora e avisos de chuva | Tempo e Chuva', desc: 'Temperatura agora nas capitais, previsão do tempo e avisos de chuva do INMET para todos os estados, cidades e bairros do Brasil, atualizados a cada minuto.', canonical: base + '/chuva', corpo: corpo, css: CSS_TEMPO, jsonld: { '@context': 'https://schema.org', '@graph': [bc.ld, fq.ld] } });
}

// links fáceis de digitar e compartilhar: /tempo/bahia, /tempo/salvador, /tempo/bh, /previsao-do-tempo/ba/feira-de-santana
let PORNOME = null;
function porNome() {
  if (PORNOME) return PORNOME;
  const G = L.lugares(); PORNOME = {};
  G.lista.forEach((m) => { (PORNOME[m.slug] = PORNOME[m.slug] || []).push(m); });
  Object.keys(APELIDO).forEach((id) => { const m = G.byId[id]; if (m) PORNOME[L.slug(APELIDO[id])] = [m]; });
  PORNOME['sampa'] = [G.byId['3550308']]; PORNOME['bsb'] = [G.byId['5300108']]; PORNOME['brasilia-df'] = [G.byId['5300108']];
  return PORNOME;
}
function atalho(resto, base) {
  const G = L.lugares();
  const p = resto.split('/').filter(Boolean).map((s) => L.slug(decodeURIComponent(s)));
  if (!p.length) return { status: 301, local: '/chuva' };
  if (p.length >= 2 && G.byUf[p[0]]) { const m = G.bySlug[p[0] + '/' + p[1]]; return m ? { status: 301, local: m.url + (p[2] && m.bySlug && m.bySlug[p[2]] ? '/' + p[2] : '') } : { status: 301, local: '/chuva/' + p[0] }; }
  const x = p[0];
  // estado por sigla ou nome ("ba", "bahia", "minas-gerais", "minas")
  const uf = G.byUf[x] ? x : Object.keys(G.byUf).find((s) => { const n = L.slug(G.byUf[s][0].estado); return n === x || (x === 'minas' && s === 'mg'); });
  const ms = porNome()[x] || [];
  if (ms.length === 1) return { status: 301, local: ms[0].url };
  if (uf && !ms.length) return { status: 301, local: '/chuva/' + uf };
  if (ms.length > 1) {
    const cap = ms.find((m) => CAPITAL[m.sigla.toLowerCase()] === m.id);
    if (cap) return { status: 301, local: cap.url };
    const corpo = '<h1>Qual ' + esc(ms[0].nome) + '?</h1><p class="sub">Há ' + ms.length + ' cidades com esse nome. Escolha o estado.</p><ul class="grid">' +
      ms.map((m) => '<li><a href="' + esc(m.url) + '">' + esc(m.nome) + ' (' + m.sigla + ')</a></li>').join('') + '</ul>';
    return { status: 200, tipo: 'text/html; charset=utf-8', corpo: pagina({ title: 'Tempo em ' + ms[0].nome + ': escolha o estado | Tempo e Chuva', desc: 'Escolha o estado de ' + ms[0].nome + '.', canonical: base + '/chuva', noindex: true, corpo: corpo }) };
  }
  return null;
}

// para assistentes de IA: o que o site é e como montar o link de cada lugar (llmstxt.org)
function llms(base) {
  const G = L.lugares();
  return '# Tempo e Chuva\n\n> Previsão do tempo, temperatura agora e avisos de chuva do INMET para todos os ' + fmt(G.lista.length) + ' municípios e ' + fmt(G.nBairros) + ' bairros, zonas e distritos do Brasil, atualizados a cada minuto com dados oficiais.\n\n' +
    'Fontes: avisos e previsão do INMET (Instituto Nacional de Meteorologia), pluviômetros e alertas de risco do CEMADEN, nível dos rios da ANA, temperatura medida nas estações dos aeroportos (METAR). Não é canal oficial do governo; em emergência, ligue 199 (Defesa Civil).\n\n' +
    '## Como achar um lugar\n\n- Brasil: ' + base + '/chuva\n- Estado: ' + base + '/chuva/{uf} (ex.: ' + base + '/chuva/ba)\n- Cidade: ' + base + '/chuva/{uf}/{cidade} (ex.: ' + base + '/chuva/mg/belo-horizonte)\n- Bairro: ' + base + '/chuva/{uf}/{cidade}/{bairro} (ex.: ' + base + '/chuva/mg/belo-horizonte/savassi)\n- Atalho por nome: ' + base + '/tempo/{cidade ou estado} (ex.: ' + base + '/tempo/salvador, ' + base + '/tempo/bahia)\n\n' +
    'Nomes em minúsculas, sem acento, com hífen. Cada página responde em texto: temperatura agora, mínima e máxima de hoje, se vai chover, avisos do INMET valendo e previsão para 5 dias.\n\n' +
    '## Estados\n\n' + Object.keys(G.byUf).sort().map((s) => '- [Tempo ' + noEstado(s, G.byUf[s][0].estado) + '](' + base + '/chuva/' + s + ')').join('\n') + '\n\n' +
    '## Capitais\n\n' + Object.keys(CAPITAL).map((s) => G.byId[CAPITAL[s]]).filter(Boolean).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((m) => '- [Tempo em ' + m.nome + ' (' + m.sigla + ')](' + base + m.url + ')').join('\n') + '\n';
}

// ---------- páginas institucionais (o AdSense e o Google olham estas páginas) ----------
function paginaSobre(base) {
  const corpo = '<h1>Sobre o Tempo e Chuva</h1><p class="sub">Previsão do tempo, temperatura e avisos de chuva para todas as cidades e bairros do Brasil, num site só.</p>' +
    '<div class="card"><h2 style="margin-top:4px">O que é</h2><p>O Tempo e Chuva junta, num mapa e em páginas por estado, cidade e bairro, os avisos meteorológicos publicados pelo governo e as medições de chuva, rios e temperatura. Os dados são buscados de minuto em minuto e cada página mostra de onde veio cada informação e quando foi atualizada.</p></div>' +
    '<div class="card"><h2 style="margin-top:4px">Site independente</h2><p>O Tempo e Chuva <b>não é um canal oficial</b> do governo, do INMET, do CEMADEN nem da Defesa Civil, e não tem ligação com esses órgãos. Os avisos aparecem aqui como foram publicados pelas fontes oficiais. Em emergência, ligue <b>199</b> (Defesa Civil) ou <b>193</b> (Bombeiros), e cadastre seu CEP no SMS <b>40199</b> para receber os alertas oficiais no celular.</p></div>' +
    '<div class="card"><h2 style="margin-top:4px">De onde vêm os dados</h2><ul>' +
    '<li><b>INMET</b> (Instituto Nacional de Meteorologia): avisos de chuva, temporal, vento, granizo, calor, frio e baixa umidade, e previsão por município.</li>' +
    '<li><b>CEMADEN</b> (Centro Nacional de Monitoramento e Alertas de Desastres Naturais): alertas de risco e pluviômetros automáticos.</li>' +
    '<li><b>ANA</b> (Agência Nacional de Águas e Saneamento Básico): nível dos rios.</li>' +
    '<li><b>Estações de aeroportos</b> (boletins METAR): temperatura de agora.</li>' +
    '<li><b>IBGE</b>: divisas dos municípios e dos bairros (Censo 2022).</li></ul></div>' +
    '<div class="card"><h2 style="margin-top:4px">Como o site se mantém</h2><p>O acesso é gratuito, sem cadastro. O site é mantido com publicidade: anúncios de empresas parceiras e do Google AdSense, sempre marcados como "Publicidade". Os anúncios não mudam os avisos nem a ordem das informações.</p></div>' +
    '<p class="muted"><a href="/contato">Contato</a> · <a href="/privacidade">Privacidade</a> · <a href="/anuncie">Anuncie aqui</a></p>';
  return pagina({ title: 'Sobre · Tempo e Chuva', desc: 'O que é o Tempo e Chuva, de onde vêm os dados (INMET, CEMADEN, ANA, IBGE) e como o site se mantém. Site independente, não oficial.', canonical: base + '/sobre', corpo: corpo, jsonld: { '@context': 'https://schema.org', '@type': 'AboutPage', name: 'Sobre o Tempo e Chuva', url: base + '/sobre', inLanguage: 'pt-BR' } });
}
function paginaContato(base) {
  const email = String(process.env.SITE_CONTATO || '').trim();
  const zap = String(process.env.SITE_WHATSAPP || '').replace(/D/g, '');
  const zapUrl = zap ? 'https://wa.me/' + (zap.length <= 11 ? '55' + zap : zap) + '?text=' + encodeURIComponent('Olá! Vim pelo site Tempo e Chuva.') : '';
  const canais = (email ? '<p><b>E-mail:</b> <a href="mailto:' + esc(email) + '">' + esc(email) + '</a></p>' : '') +
    (zapUrl ? '<p><b>WhatsApp:</b> <a href="' + esc(zapUrl) + '" target="_blank" rel="noopener">enviar mensagem</a></p>' : '');
  const corpo = '<h1>Contato</h1><p class="sub">Fale com o Tempo e Chuva.</p>' +
    '<div class="card"><h2 style="margin-top:4px">Dúvidas, correções e sugestões</h2>' + (canais || '<p>Para anunciar ou falar com a equipe, use o formulário da página <a href="/anuncie">Anuncie aqui</a>.</p>') +
    '<p>Achou um aviso errado ou uma cidade ou bairro faltando? Conte qual é o lugar e o que viu, e corrigimos.</p></div>' +
    '<div class="card"><h2 style="margin-top:4px">Anunciantes</h2><p>Para anunciar para quem mora numa cidade ou região, veja a página <a href="/anuncie">Anuncie aqui</a>.</p></div>' +
    '<div class="card"><h2 style="margin-top:4px">Emergência</h2><p>Este site não atende emergências. Ligue <b>199</b> (Defesa Civil) ou <b>193</b> (Bombeiros).</p></div>' +
    '<p class="muted">Seus dados: veja a <a href="/privacidade">política de privacidade</a>.</p>';
  return pagina({ title: 'Contato · Tempo e Chuva', desc: 'Como falar com o Tempo e Chuva: dúvidas, correções, sugestões e anúncios.', canonical: base + '/contato', corpo: corpo, jsonld: { '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contato do Tempo e Chuva', url: base + '/contato', inLanguage: 'pt-BR' } });
}

function sitemap(base, av) {
  const G = L.lugares();
  const lm = av.coletadoEm ? '<lastmod>' + av.coletadoEm.slice(0, 19) + '+00:00</lastmod>' : '';
  const u = (p, pr) => '<url><loc>' + esc(base + p) + '</loc>' + lm + '<changefreq>hourly</changefreq><priority>' + pr + '</priority></url>';
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', u('/', '1.0'), u('/mapa-do-tempo', '0.8'), u('/chuva', '0.8'), u('/sobre', '0.3'), u('/contato', '0.3')];
  Object.keys(G.byUf).forEach((s) => out.push(u('/chuva/' + s, '0.8')));
  G.lista.forEach((m) => { out.push(u(m.url, '0.7')); (m.B || []).forEach((b) => out.push(u(b.url, '0.5'))); });
  out.push('</urlset>');
  return out.join('\n');
}

// rota -> { status, tipo, corpo, local (redirecionamento) } ou null se não for página daqui
async function responder(caminho, base) {
  const av = L.avisos();
  const G = L.lugares();
  let mm;
  if (caminho === '/robots.txt') return { status: 200, tipo: 'text/plain; charset=utf-8', corpo: 'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /proposta/\n\n# buscadores de IA também são bem-vindos (respostas com fonte e link)\nUser-agent: GPTBot\nUser-agent: OAI-SearchBot\nUser-agent: ChatGPT-User\nUser-agent: ClaudeBot\nUser-agent: Claude-SearchBot\nUser-agent: PerplexityBot\nUser-agent: Google-Extended\nUser-agent: Applebot-Extended\nAllow: /\nDisallow: /api/\nDisallow: /proposta/\n\nSitemap: ' + base + '/sitemap.xml\n' };
  if (caminho === '/ads.txt') { const t = require('./adsense').adsTxt(); return t ? { status: 200, tipo: 'text/plain; charset=utf-8', corpo: t } : null; }
  if (caminho === '/sobre' || caminho === '/sobre/') return { status: 200, tipo: 'text/html; charset=utf-8', corpo: paginaSobre(base) };
  if (caminho === '/contato' || caminho === '/contato/') return { status: 200, tipo: 'text/html; charset=utf-8', corpo: paginaContato(base) };
  if (caminho === '/llms.txt') return { status: 200, tipo: 'text/plain; charset=utf-8', corpo: llms(base) };
  if ((mm = /^\/(?:tempo|previsao-do-tempo|previsao|temperatura|clima|quantos-graus)(?:\/(.*))?$/.exec(caminho))) return atalho(mm[1] || '', base);
  if (caminho === '/mapa-do-tempo' || caminho === '/mapa-do-tempo/') return { status: 200, tipo: 'text/html; charset=utf-8', corpo: require('./mapa-tempo').pagina(base) };
  if (caminho === '/sitemap.xml') return { status: 200, tipo: 'application/xml; charset=utf-8', corpo: sitemap(base, av) };
  if ((mm = /^\/c\/(\d{7})$/.exec(caminho))) { const m = G.byId[mm[1]]; return m ? { status: 301, local: m.url } : null; }
  if ((mm = /^\/b\/(\d{9,})$/.exec(caminho))) { const b = L.bairroPorCodigo(mm[1]); return b ? { status: 301, local: b.url } : null; }
  if (caminho === '/chuva' || caminho === '/chuva/') return { status: 200, tipo: 'text/html; charset=utf-8', corpo: await paginaBrasil(base, av) };
  if (!(mm = /^\/chuva\/([a-z]{2})(?:\/([a-z0-9-]+))?(?:\/([a-z0-9-]+))?\/?$/.exec(caminho))) return null;
  const [, uf, cid, bai] = mm;
  if (!G.byUf[uf]) return null;
  if (!cid) return { status: 200, tipo: 'text/html; charset=utf-8', corpo: await paginaEstado(uf, base, av) };
  const m = G.bySlug[uf + '/' + cid];
  if (!m) return null;
  if (!bai) return { status: 200, tipo: 'text/html; charset=utf-8', corpo: await paginaCidade(m, base, av) };
  const b = m.bySlug && m.bySlug[bai];
  return b ? { status: 200, tipo: 'text/html; charset=utf-8', corpo: await paginaBairro(b, base, av) } : null;
}

module.exports = { responder, waLink, previsao, pagina, esc, CSS };
