// "Online agora" e ficha de cada visitante na central (só do dono).
//
// Junta tudo o que o site registra de um mesmo navegador (identificador anônimo guardado nele; sem ele, o IP):
// cidade aproximada, IP, aparelho/sistema/modelo, tela, idioma, fuso, de onde chegou (busca, rede social,
// campanha, termo buscado), páginas abertas, cliques em botões e links, o que abriu no mapa, anúncios vistos e
// clicados, CNPJs consultados no leitor do Preggos, tempo no site e quantos dias já voltou (90 dias).
// Sessão = eventos do mesmo visitante sem pausa maior que 30 min. "No site agora" = sinal nos últimos 3 min
// (a página manda um sinal por minuto enquanto a aba está visível).
const V = require('./visitas');

const AGORA_MS = 3 * 60000, RECENTE_MS = 30 * 60000, PAUSA_MS = 30 * 60000;
const MEIO = { busca: 'Busca', social: 'Rede social', direto: 'Link direto / app', site: 'Outro site', campanha: 'Campanha', interno: 'Navegação interna' };
const PAISES = { BR: 'Brasil', US: 'Estados Unidos', PT: 'Portugal', AR: 'Argentina', PY: 'Paraguai', UY: 'Uruguai', CL: 'Chile', BO: 'Bolívia', PE: 'Peru', CO: 'Colômbia', MX: 'México', CA: 'Canadá', GB: 'Reino Unido', DE: 'Alemanha', FR: 'França', ES: 'Espanha', IT: 'Itália', NL: 'Holanda', IE: 'Irlanda', SE: 'Suécia', PL: 'Polônia', JP: 'Japão', CN: 'China', IN: 'Índia', SG: 'Singapura', AU: 'Austrália' };

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
const chave = (e) => e.v || e.ip || '';
const hhmm = (t) => new Date(t - 3 * 3600000).toISOString().slice(11, 16);
const dataBR = (t) => new Date(t - 3 * 3600000).toISOString().slice(0, 10).split('-').reverse().join('/');
const quando = (t) => { const d = new Date(t - 3 * 3600000).toISOString().slice(0, 10), h = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); return d === h ? 'hoje, ' + hhmm(t) : dataBR(t) + ' ' + hhmm(t); };
function duracao(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'menos de 1 min';
  if (m < 60) return m + ' min';
  return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min';
}
function ha(t) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'agora' : m < 60 ? 'há ' + m + ' min' : m < 1440 ? 'há ' + Math.round(m / 60) + ' h' : 'há ' + Math.round(m / 1440) + ' d'; }
const cnpjFmt = (c) => String(c).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
function lugar(g) {
  if (!g) return 'Local desconhecido';
  if (g.p === 'BR') return g.c ? g.c + ' / ' + g.e : (g.e ? 'Estado: ' + g.e : 'Brasil');
  return (PAISES[g.p] || g.p || 'Exterior') + (g.c ? ' · ' + g.c : '');
}
function pagina(p) {
  p = String(p || '/');
  if (p === '/' || p === '/tempo-e-chuva-leve.html') return 'Mapa (página inicial)';
  const m = /^\/(chuva|tempo|previsao-do-tempo|previsao|temperatura|clima|quantos-graus)\/([a-z]{2})(?:\/([^/]+))?(?:\/([^/]+))?/.exec(p);
  const nome = (s) => decodeURIComponent(s || '').split('-').map((w, i) => (i && /^(de|da|do|das|dos|e)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  // nome certo (com acento) do município e do bairro, pela lista do IBGE que o site já tem
  if (m && m[3]) {
    const mun = require('./lugares').lugares().bySlug[m[2] + '/' + m[3]];
    if (mun) { const b = m[4] && mun.bySlug ? mun.bySlug[m[4]] : null; m[3] = mun.nome; if (b) m[4] = b.nome; }
    const tit = ({ chuva: 'Chuva', tempo: 'Tempo', temperatura: 'Temperatura', clima: 'Clima', 'quantos-graus': 'Quantos graus' }[m[1]] || 'Previsão');
    return tit + ' em ' + (m[4] ? (mun ? m[4] : nome(m[4])) + ', ' : '') + (mun ? m[3] : nome(m[3])) + ' (' + m[2].toUpperCase() + ')';
  }
  if (m) return ({ chuva: 'Chuva', tempo: 'Tempo', temperatura: 'Temperatura', clima: 'Clima', 'quantos-graus': 'Quantos graus' }[m[1]] || 'Previsão') + ' em ' + (m[4] ? nome(m[4]) + ', ' : '') + (m[3] ? nome(m[3]) + ' (' + m[2].toUpperCase() + ')' : m[2].toUpperCase());
  if (p === '/anuncie') return 'Anuncie';
  if (p === '/privacidade') return 'Privacidade';
  return p;
}

// divide os eventos (em ordem de tempo) de um visitante em sessões
function sessoes(evs) {
  const out = [];
  let cur = null;
  evs.forEach((e) => {
    if (!cur || e.t - cur[cur.length - 1].t > PAUSA_MS) { cur = []; out.push(cur); }
    cur.push(e);
  });
  return out;
}

// linha da trilha: o que a pessoa fez, em português
function passo(e) {
  if (e.ev === 'view') return { tipo: 'pag', txt: 'Abriu ' + pagina(e.p) };
  if (e.ev === 'clk') return e.x === 'mapa' ? { tipo: 'mapa', txt: 'No mapa: ' + e.k } : { tipo: 'clk', txt: 'Clicou em “' + (e.k || e.h) + '”' + (e.h && e.k ? ' → ' + e.h : '') };
  if (e.ev === 'adv') return { tipo: 'ad', txt: 'Viu o anúncio ' + e.ad };
  if (e.ev === 'ad') return { tipo: 'ad', txt: 'Clicou no anúncio ' + e.ad };
  if (e.ev === 'cnpj') return { tipo: 'cnpj', txt: 'Consultou o CNPJ ' + cnpjFmt(e.cnpj) + (e.emp ? ' · ' + e.emp : '') + ' (' + fmt(e.tot) + ' licitações)' };
  return null;
}

// ficha de uma sessão (com o histórico do visitante para recorrência e CNPJs)
function ficha(sess, hist) {
  const views = sess.filter((e) => e.ev === 'view');
  const v0 = views[0] || null;
  const vu = views[views.length - 1] || (hist && hist.ultView) || null;
  const ini = sess[0].t, fim = sess[sess.length - 1].t;
  const ult = sess[sess.length - 1];
  const geo = (vu && vu.geo) || sess.map((e) => e.geo).find(Boolean) || require('./geoip').geo(ult.ip || (vu && vu.ip)) || null;
  const trilha = [];
  sess.forEach((e) => { const p = passo(e); if (p) trilha.push({ t: e.t, tipo: p.tipo, txt: p.txt }); });
  const cliques = sess.filter((e) => e.ev === 'clk').length;
  const adsV = sess.filter((e) => e.ev === 'adv').length, adsC = sess.filter((e) => e.ev === 'ad').length;
  const atual = [...sess].reverse().find((e) => e.ev === 'view' || e.ev === 'pulse');
  return {
    id: chave(sess[0]), porIp: !sess[0].v, ip: ult.ip || (vu && vu.ip) || '', geo: geo, lugar: lugar(geo),
    dev: vu && vu.dev, so: vu && vu.so, ver: vu && vu.ver, mod: vu && vu.mod, nav: vu && vu.nav, tela: vu && vu.tela, lg: vu && vu.lg, tz: vu && vu.tz,
    inicio: ini, ultimo: fim, dur: fim - ini, agora: Date.now() - fim <= AGORA_MS,
    views: views.length, entrada: v0 ? v0.p : null, meio: v0 && v0.meio, fonte: v0 && v0.fonte, q: v0 && v0.q, utm: v0 && v0.utm, ref: v0 && v0.ref,
    atual: atual ? atual.p : null, trilha: trilha, cliques: cliques, adsV: adsV, adsC: adsC,
    cnpjs: hist ? hist.cnpjs : [], dias: hist ? hist.dias : 1, primeira: hist ? hist.primeira : ini, sessoes: hist ? hist.nSess : 1
  };
}

// recorrência e CNPJs de cada visitante nos últimos 90 dias
function historicos(chaves) {
  const quer = new Set(chaves), h = {};
  if (!quer.size) return h;
  const porK = {};
  V.eventos(90).forEach((e) => { const k = chave(e); if (quer.has(k)) (porK[k] = porK[k] || []).push(e); });
  Object.keys(porK).forEach((k) => {
    const evs = porK[k].sort((a, b) => a.t - b.t);
    const dias = new Set(evs.map((e) => V.dia(e.t)));
    const cn = {};
    evs.forEach((e) => { if (e.ev === 'cnpj') cn[e.cnpj] = { cnpj: e.cnpj, emp: e.emp, cnae: e.cnae, tot: e.tot, t: e.t }; });
    const vs = evs.filter((e) => e.ev === 'view');
    h[k] = { dias: dias.size, primeira: evs[0].t, cnpjs: Object.values(cn).sort((a, b) => b.t - a.t), nSess: sessoes(evs).length, ultView: vs[vs.length - 1] || null, evs: evs };
  });
  return h;
}

// quem está no site agora (sinal nos últimos 3 min) e quem saiu há pouco (até 30 min)
function online() {
  const agora = Date.now();
  const porK = {};
  V.eventos(2).forEach((e) => { if (agora - e.t > RECENTE_MS + PAUSA_MS * 4) return; const k = chave(e); if (k) (porK[k] = porK[k] || []).push(e); });
  const ativos = Object.keys(porK).filter((k) => porK[k].some((e) => agora - e.t <= RECENTE_MS));
  const h = historicos(ativos);
  const lista = ativos.map((k) => {
    const ss = sessoes(porK[k].sort((a, b) => a.t - b.t));
    return ficha(ss[ss.length - 1], h[k]);
  }).sort((a, b) => b.agora - a.agora || b.ultimo - a.ultimo);
  return { agora: lista.filter((f) => f.agora), recentes: lista.filter((f) => !f.agora) };
}

// ---------- telas ----------
const CSS = `
.onl{margin:18px 0}.onl-h{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:baseline;justify-content:space-between;margin-bottom:10px}
.onl-h strong{font-size:17px}.onl-n{font-variant-numeric:tabular-nums}
.onl-vivo{display:inline-block;width:9px;height:9px;border-radius:50%;background:#22C55E;margin-right:8px;vertical-align:middle;box-shadow:0 0 0 0 rgba(34,197,94,.6);animation:onlp 1.8s infinite}
@keyframes onlp{0%{box-shadow:0 0 0 0 rgba(34,197,94,.55)}70%{box-shadow:0 0 0 8px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
.onl-off{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--muted);opacity:.5;margin-right:8px;vertical-align:middle}
.onl-ls{display:grid;gap:8px}.onl-sub{margin:14px 0 6px;font-size:13px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.pess{border:1px solid var(--line);border-radius:14px;background:var(--card2);overflow:hidden}
.pess>summary{list-style:none;cursor:pointer;padding:12px 14px;display:grid;gap:4px}.pess>summary::-webkit-details-marker{display:none}
.pess>summary:hover{background:var(--hover)}.pess[open]>summary{border-bottom:1px solid var(--line)}
.pess-l1{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-weight:700;font-size:15px}
.pess-l2{display:flex;flex-wrap:wrap;gap:4px 14px;color:var(--muted);font-size:13.5px}
.pess-l2 b{color:var(--soft);font-weight:600}
.tag{display:inline-block;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;border:1px solid var(--line2);color:var(--soft)}
.tag.novo{border-color:rgba(59,130,246,.5);color:#60A5FA}.tag.volta{border-color:rgba(34,197,94,.45);color:#4ADE80}.tag.cnpj{border-color:rgba(245,158,11,.5);color:#FBBF24}
.pess-b{padding:12px 14px 14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:16px}
.pess-dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:5px 12px;margin:0;font-size:13.5px}
.pess-dl dt{color:var(--muted)}.pess-dl dd{margin:0;overflow-wrap:anywhere}
.pess-t{list-style:none;margin:0;padding:0;font-size:13.5px;max-height:320px;overflow:auto}
.pess-t li{display:grid;grid-template-columns:44px 14px minmax(0,1fr);gap:6px;padding:4px 0;align-items:start}
.pess-t time{color:var(--muted);font-variant-numeric:tabular-nums}
.pess-t i{width:8px;height:8px;border-radius:50%;margin-top:6px;background:var(--muted)}
.pess-t .pag i{background:#60A5FA}.pess-t .mapa i{background:#A78BFA}.pess-t .clk i{background:var(--soft)}.pess-t .ad i{background:#F472B6}.pess-t .cnpj i{background:#FBBF24}
.pess-cn{margin:10px 0 0;padding:10px 12px;border-radius:10px;background:rgba(245,158,11,.08);border:1px solid rgba(245,158,11,.25);font-size:13.5px}
.pess-cn li{margin:2px 0}.pess-a{display:inline-block;margin-top:10px;font-size:13.5px;font-weight:600}
.pess-h4{margin:0 0 6px;font-size:12.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.sess{margin:14px 0}.sess-h{font-weight:700;margin-bottom:6px}
@media (max-width:760px){.pess-b{grid-template-columns:minmax(0,1fr)}}
`;

function aparelho(f) {
  return [f.dev ? f.dev[0].toUpperCase() + f.dev.slice(1) : '', f.mod, f.ver || f.so, f.nav].filter(Boolean).join(' · ');
}
function origemTxt(f) {
  if (!f.meio) return 'Origem não registrada';
  let s = (MEIO[f.meio] || f.meio) + (f.fonte && f.fonte !== 'Link direto' ? ': ' + f.fonte : '');
  if (f.q) s += ' · buscou “' + f.q + '”';
  if (f.utm && (f.utm.s || f.utm.c)) s += ' · utm ' + [f.utm.s, f.utm.m, f.utm.c].filter(Boolean).join(' / ');
  return s;
}
function cnpjsHtml(cs) {
  if (!cs || !cs.length) return '';
  return '<div class="pess-cn"><div class="pess-h4" style="color:#FBBF24">Empresas consultadas no leitor de CNPJ</div><ul style="margin:0;padding-left:18px">' +
    cs.map((c) => '<li><b>' + esc(c.emp || 'Empresa') + '</b> · CNPJ ' + esc(cnpjFmt(c.cnpj)) + (c.cnae ? ' · ' + esc(c.cnae) : '') + ' · ' + fmt(c.tot) + ' licitações · ' + esc(quando(c.t)) + '</li>').join('') + '</ul></div>';
}
function trilhaHtml(tr, max) {
  const l = max ? tr.slice(-max) : tr;
  return '<ol class="pess-t">' + (l.length ? l.map((p) => '<li class="' + p.tipo + '"><time>' + hhmm(p.t) + '</time><i></i><span>' + esc(p.txt) + '</span></li>').join('') : '<li><span class="muted">Sem ações registradas.</span></li>') + '</ol>';
}
function dlHtml(f) {
  const lin = (k, v) => (v ? '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>' : '');
  return '<dl class="pess-dl">' + lin('Local', f.lugar) + lin('IP', f.ip) + lin('Aparelho', aparelho(f)) + lin('Tela', f.tela) + lin('Idioma', f.lg) + lin('Fuso', f.tz) +
    lin('Chegou por', origemTxt(f)) + lin('Entrou em', f.entrada ? pagina(f.entrada) : '') + lin('Veio de', f.ref && f.meio !== 'interno' ? f.ref : '') +
    lin('Tempo no site', duracao(f.dur) + ' (desde ' + hhmm(f.inicio) + ')') + lin('Páginas', fmt(f.views)) + lin('Cliques', fmt(f.cliques)) +
    lin('Anúncios', f.adsV || f.adsC ? fmt(f.adsV) + ' vistos, ' + fmt(f.adsC) + ' clicados' : '') +
    lin('Primeira visita', quando(f.primeira)) + lin('Voltou', f.dias > 1 ? f.dias + ' dias diferentes, ' + f.sessoes + ' visitas (90 dias)' : 'primeira vez') +
    lin('Identificação', f.porIp ? 'pelo IP (navegador sem identificador)' : 'navegador ' + f.id) + '</dl>';
}

function pessoaHtml(f, base, aberta) {
  const tags = (f.dias > 1 ? '<span class="tag volta">voltou · ' + f.dias + 'º dia</span>' : '<span class="tag novo">novo</span>') + (f.cnpjs.length ? '<span class="tag cnpj">' + f.cnpjs.length + (f.cnpjs.length === 1 ? ' CNPJ' : ' CNPJs') + '</span>' : '');
  return '<details class="pess" data-id="' + esc(f.id) + '"' + (aberta ? ' open' : '') + '><summary>' +
    '<div class="pess-l1"><span class="' + (f.agora ? 'onl-vivo' : 'onl-off') + '"></span>' + esc(f.lugar) + tags + '</div>' +
    '<div class="pess-l2"><span>' + esc(aparelho(f) || 'Aparelho desconhecido') + '</span><span>' + esc(origemTxt(f)) + '</span>' +
    '<span><b>' + esc(duracao(f.dur)) + '</b> no site' + (f.agora ? '' : ' · saiu ' + esc(ha(f.ultimo))) + '</span>' +
    (f.atual ? '<span>' + (f.agora ? 'agora em ' : 'última: ') + '<b>' + esc(pagina(f.atual)) + '</b></span>' : '') + '</div></summary>' +
    '<div class="pess-b"><div>' + dlHtml(f) + cnpjsHtml(f.cnpjs) + '<a class="pess-a" href="' + esc(base) + '/pessoa?id=' + encodeURIComponent(f.id) + '">Histórico completo →</a></div>' +
    '<div><div class="pess-h4">O que fez nesta visita</div>' + trilhaHtml(f.trilha, 40) + '</div></div></details>';
}

// miolo do bloco (também devolvido sozinho em /online para atualizar a cada 30 s)
function miolo(base, abertos) {
  const o = online();
  const ab = new Set(abertos || []);
  return '<div class="onl-h"><strong><span class="' + (o.agora.length ? 'onl-vivo' : 'onl-off') + '"></span>Online agora · <span class="onl-n">' + fmt(o.agora.length) + '</span></strong>' +
    '<span class="muted" style="font-size:13px">atualiza a cada 30 s · ' + hhmm(Date.now()) + '</span></div>' +
    (o.agora.length ? '<div class="onl-ls">' + o.agora.map((f) => pessoaHtml(f, base, ab.has(f.id))).join('') + '</div>' : '<p class="muted" style="margin:0">Ninguém no site neste momento.</p>') +
    (o.recentes.length ? '<div class="onl-sub">Saíram nos últimos 30 min · ' + fmt(o.recentes.length) + '</div><div class="onl-ls">' + o.recentes.slice(0, 30).map((f) => pessoaHtml(f, base, ab.has(f.id))).join('') + '</div>' : '');
}

const SCRIPT = "(function(){var b=document.getElementById('onl');if(!b)return;var u=b.getAttribute('data-url');" +
  "function up(){if(document.visibilityState&&document.visibilityState!=='visible')return;var ab=[].map.call(b.querySelectorAll('details[open]'),function(d){return d.getAttribute('data-id')});" +
  "fetch(u+'?abertos='+encodeURIComponent(ab.join(',')),{cache:'no-store',credentials:'same-origin'}).then(function(r){return r.ok?r.text():null}).then(function(h){if(h!=null)b.innerHTML=h}).catch(function(){})}" +
  "setInterval(up,30000);document.addEventListener('visibilitychange',up)})();";

function bloco(base) {
  return '<section class="card onl" id="onl" data-url="' + esc(base) + '/online">' + miolo(base) + '</section><script>' + SCRIPT + '</script>';
}

// histórico completo de um visitante (90 dias), visita por visita
function telaPessoa(base, id) {
  id = String(id || '').slice(0, 64);
  const h = historicos([id])[id];
  if (!h) return { titulo: 'Visitante', corpo: '<p class="muted">Nada registrado para este visitante nos últimos 90 dias (ou o IP já foi apagado pelo prazo de 90 dias).</p><p><a href="' + esc(base) + '">← Visão geral</a></p>' };
  const ss = sessoes(h.evs);
  const fs2 = ss.map((s) => ficha(s, h)).reverse();
  const f = fs2[0];
  const corpo = '<p><a href="' + esc(base) + '">← Visão geral</a></p>' +
    '<div class="card"><div class="pess-l1" style="margin-bottom:10px"><span class="' + (f.agora ? 'onl-vivo' : 'onl-off') + '"></span>' + esc(f.lugar) + (h.dias > 1 ? '<span class="tag volta">' + h.dias + ' dias com visita</span>' : '<span class="tag novo">uma visita</span>') + '</div>' +
    dlHtml(f) + cnpjsHtml(h.cnpjs) + '</div>' +
    fs2.map((s, i) => '<div class="card sess"><div class="sess-h">' + (i === 0 && s.agora ? 'Agora · ' : '') + esc(quando(s.inicio)) + ' · ' + esc(duracao(s.dur)) + ' · ' + esc(s.lugar) + '</div>' +
      '<div class="pess-l2" style="margin-bottom:8px"><span>' + esc(aparelho(s)) + '</span><span>' + esc(origemTxt(s)) + '</span><span>IP ' + esc(s.ip || '(apagado)') + '</span></div>' + trilhaHtml(s.trilha) + '</div>').join('');
  return { titulo: 'Visitante · ' + f.lugar, corpo: corpo };
}

module.exports = { online, bloco, miolo, telaPessoa, sessoes, pagina, passo, CSS };
