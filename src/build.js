// Gera tempo-e-chuva.html a partir de markup.html, comp.js e dos dados.
// Uso: node src/build.js
// (Substitui o build.py: mesma lógica, mas as áreas do markup são achadas por texto-âncora, não por número de linha.)
const fs = require('fs');
const path = require('path');
const ROOT = path.dirname(__dirname);
const rd = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

// imagens dos anúncios (src/anuncios/) entram embutidas: src="anuncio:arquivo.png" vira data URI,
// para aparecerem até com o arquivo aberto do disco e sem depender do site do anunciante
const markup = rd('src', 'markup.html').replace('<div id="pg-anuncio"></div>', require('../server/preggos').HTML).replace('<div id="pgr-anuncio"></div>', require('../server/anuncios-interativos').HTML_PREGGOS).replace('<div id="spx-anuncio"></div>', require('../server/anuncios-interativos').HTML_SPEED).replace('<div id="mt-mundo-slot"></div>', require('../server/mapa-tempo').LANDING.HTML).replace(/anuncio:([\w.-]+\.(png|jpe?g|svg|webp))/g, (m, f, ext) => {
  const tipo = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' }[ext];
  return 'data:' + tipo + ';base64,' + fs.readFileSync(path.join(ROOT, 'src', 'anuncios', f)).toString('base64');
});
const comp = rd('src', 'comp.js');
const topo = JSON.stringify(JSON.parse(rd('data', 'brasil-municipios.topojson')));
if (topo.toLowerCase().includes('</script')) throw new Error('topojson contém </script');

// Bairros e zonas do IBGE (Censo 2022), um TopoJSON por município em data/zonas/CODIGO.json
// (gerados por src/prep-zonas.js). O índice de nomes sempre vai na página (serve para a busca).
// Padrão: cada município também vira um <script type="application/json" id="b-CODIGO">, que o navegador
// não interpreta: a página só faz JSON.parse quando o zoom chega na cidade, e funciona com duplo clique.
// Com --sem-zonas a página fica leve e baixa data/zonas/CODIGO.json sob demanda (para hospedar num site,
// junto com a pasta data/zonas).
const LIGHT = process.argv.includes('--sem-zonas');
const bDir = path.join(ROOT, 'data', 'zonas');
const bFiles = fs.existsSync(bDir) ? fs.readdirSync(bDir).filter((f) => /^\d{7}\.json$/.test(f)).sort() : [];
const bIndex = [];
let bScripts = '';
bFiles.forEach((f) => {
  const txt = JSON.stringify(JSON.parse(fs.readFileSync(path.join(bDir, f), 'utf8')));
  if (txt.toLowerCase().includes('</script')) throw new Error(f + ' contém </script');
  const t = JSON.parse(txt);
  Object.values(t.objects)[0].geometries.forEach((g) => { if (g.properties) bIndex.push([String(g.properties.b), String(g.properties.n), g.properties.k || 'b']); });
  if (!LIGHT) bScripts += '<script type="application/json" id="b-' + f.slice(0, 7) + '">' + txt + '</script>\n';
});
const bIdxJson = JSON.stringify(bIndex);
// versão leve: só a lista de cidades com bairros vai na página; o índice completo (busca) é um arquivo à parte
const bMunsJson = JSON.stringify(Array.from(new Set(bIndex.map((r) => r[0].slice(0, 7)))));
if (LIGHT) fs.writeFileSync(path.join(ROOT, 'data', 'bairros-idx.json'), bIdxJson);
if (bIdxJson.toLowerCase().includes('</script')) throw new Error('índice de bairros contém </script');

const lines = markup.split('\n');
const starts = [0];
lines.forEach((l) => starts.push(starts[starts.length - 1] + l.length + 1));
const off = (line1) => starts[line1 - 1];

function balancedEnd(text, start, tag) {
  const pat = new RegExp('<' + tag + '(?=[\\s>])|</' + tag + '>', 'g');
  pat.lastIndex = start;
  let depth = 0, m;
  while ((m = pat.exec(text))) {
    if (m[0].startsWith('</')) { depth--; if (depth === 0) return m.index + m[0].length; } else depth++;
  }
  throw new Error('unbalanced ' + tag);
}
const tagAt = (text, i) => /^<([a-z-]+)/.exec(text.slice(i))[1];

// nome, texto-âncora, deslocamento de linhas, n-ésima ocorrência, até-texto (opcional: região vai até a linha com esse texto)
const R = [
  ['summary', 'class="card spot summary"', 0, 0],
  ['ranking', 'Onde há mais avisos', -1, 0],
  ['featured', '{{featTitle}}', -1, 0],
  ['loading', 'value="{{loading}}"', 0, 0],
  ['err', 'value="{{err}}"', 0, 0],
  ['results', 'value="{{showResults}}"', 0, 0],
  ['live', 'class="map-tr"', 0, 0],
  ['hint', 'value="{{showHint}}"', 0, 0],
  ['zoomlabel', 'Zoom {{zoomLabel}}', 0, 0],
  ['tip', 'value="{{hasTip}}"', 0, 0],
  ['tlplay', 'id="tl-play"', 0, 0],
  ['tlinfo', '{{timeLabel}}', -1, 0],
  ['tlticks', 'list="{{tlTicks}}"', 0, 0],
  ['legend', 'aria-label="Filtrar por nível"', 0, 0],
  ['gauges', 'aria-label="Pluviômetros do CEMADEN"', 0, 0],
  ['panel', 'value="{{isCity}}"', 0, 0, 'id="share-btn"'],
  ['ad1', 'value="{{showAds}}"', 0, 0],
  ['ad2', 'value="{{showAds}}"', 0, 1],
  ['levels', 'list="{{levelList}}"', 0, 0],
  ['faq', 'list="{{faqs}}"', 0, 0],
];
const findLine = (frag, nth) => {
  let k = 0;
  for (let i = 0; i < lines.length; i++) if (lines[i].includes(frag)) { if (k === nth) return i + 1; k++; }
  throw new Error('âncora não encontrada: ' + frag);
};
const spec = R.map(([name, frag, delta, nth, until]) => {
  const ln = findLine(frag, nth) + delta;
  const endLn = until ? findLine(until, 0) : null;
  return { name, ln, endLn };
}).sort((a, b) => b.ln - a.ln);

const regions = {};
let text = markup;
spec.forEach(({ name, ln, endLn }) => {
  let a = off(ln);
  a += text.slice(a).length - text.slice(a).trimStart().length;
  let b;
  if (endLn) b = off(endLn + 1) - 1;
  else b = balancedEnd(text, a, tagAt(text, a));
  regions[name] = text.slice(a, b);
  text = text.slice(0, a) + '<div data-region="' + name + '" style="display: contents"></div>' + text.slice(b);
});
let shell = text;

// ---------- compilador de template ----------
function pre(t) {
  t = t.replace(/\s+hint-[a-z-]+="[^"]*"/g, '');
  t = t.replace(/\s+ref="\{\{[^}]*\}\}"/g, '');
  const evmap = { Click: 'click', Change: 'input', KeyDown: 'keydown' };
  t = t.replace(/\s+on(Click|Change|KeyDown)="\{\{\s*([^}]+?)\s*\}\}"/g, (m, ev, fn) => ' data-a="{{@ev:' + evmap[ev] + ':' + fn + '}}"');
  return t;
}

function compileTpl(t) {
  t = pre(t);
  const tok = /(<sc-for\b[^>]*>|<\/sc-for>|<sc-if\b[^>]*>|<\/sc-if>|\{\{[^}]*\}\})/;
  const scope = [];
  const code = ['let o="";'];
  const expr = (p) => {
    p = p.trim();
    if (p === 'true' || p === 'false') return p;
    if (p === '$index') return '$index';
    const parts = p.split('.');
    const head = parts[0];
    const base = scope.includes(head) ? head : 'vals?.' + head;
    return base + parts.slice(1).map((x) => '?.' + x).join('');
  };
  t.split(tok).forEach((piece) => {
    if (!piece) return;
    if (piece.startsWith('<sc-for')) {
      const lst = /list="\{\{\s*([^}]+?)\s*\}\}"/.exec(piece)[1];
      const v = /\bas="([^"]+)"/.exec(piece)[1];
      code.push('(' + expr(lst) + '||[]).forEach((' + v + ',$index)=>{');
      scope.push(v);
    } else if (piece === '</sc-for>') { code.push('});'); scope.pop(); }
    else if (piece.startsWith('<sc-if')) {
      const v = /value="\{\{\s*([^}]+?)\s*\}\}"/.exec(piece)[1];
      code.push('if(' + expr(v) + '){');
    } else if (piece === '</sc-if>') code.push('}');
    else if (piece.startsWith('{{')) {
      const inner = piece.slice(2, -2).trim();
      if (inner.startsWith('@ev:')) {
        const [, ev, ...rest] = inner.split(':');
        code.push('o+=esc(A(' + JSON.stringify(ev) + ',' + expr(rest.join(':')) + '));');
      } else code.push('o+=esc(' + expr(inner) + ');');
    } else code.push('o+=' + JSON.stringify(piece) + ';');
  });
  code.push('return o;');
  return 'function(vals,A,esc){' + code.join('') + '}';
}

// casca: campo de busca é ligado à mão
shell = shell.replace(' onChange="{{onQ}}"', '').replace(' onKeyDown="{{onKey}}"', '').replace(' value="{{q}}"', '');

const T = 'const T={' + Object.keys(regions).map((n) => JSON.stringify(n) + ':' + compileTpl(regions[n])).join(',') + '};';
const SHELL = 'const SHELL=' + compileTpl(shell) + ';';

// ---------- ajustes no componente ----------
let c = comp;
const fetchOld = `    fetch(this.GEO_URL)
      .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })`;
if (!c.includes(fetchOld)) throw new Error('trecho do fetch não encontrado em comp.js');
c = c.replace(fetchOld, `    Promise.resolve()
      .then(() => JSON.parse(document.getElementById('geo').textContent))`);
const initOld = 'hasTip: false, tipCity: false, tipUF: false, isCity: true, isUF: false,';
if (!c.includes(initOld)) throw new Error('trecho inicial de renderVals não encontrado');
c = c.replace(initOld, 'hasTip: false, tipCity: false, tipUF: false, isCity: false, isUF: false,');

const ALL = Object.keys(regions);
const runtime = String.raw`
class DCLogic {
  constructor(props) { this.props = props || {}; }
  setState(o) {
    if (!this.state) this.state = {};
    Object.assign(this.state, o);
    Object.keys(o).forEach((k) => pending.add(k));
    if (!queued) { queued = true; Promise.resolve().then(flush); }
  }
}
const ALL = ${JSON.stringify(ALL)};
const TIME = ['summary','ranking','featured','results','live','tlinfo','legend','panel','tip'];
const KEYMAP = {
  hover: ['tip'], zoomLabel: ['zoomlabel','hint','tip'], zoomed: ['zoomlabel','hint','tip'],
  focus: ['summary','ranking','panel'], cityId: ['summary','panel'], lvOn: ['legend'], q: ['results'], searchOpen: ['results'],
  faq: ['faq'], t: TIME, playing: ['tlplay'], reduce: ['live'], shareMsg: ['panel']
};
const pending = new Set(); let queued = false;
const acts = {}; let actN = 0; const regionActs = {}; const regionEls = {};
const esc = (v) => (v == null ? '' : String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
const mkA = (name) => (ev, fn) => { const id = 'a' + (++actN); acts[id] = { ev: ev, fn: fn }; (regionActs[name] = regionActs[name] || []).push(id); return id; };
let comp = null, qInput = null, qClear = null, tlInput = null, ufSel = null;

// números que contam até o valor novo (como os contadores animados), respeitando "reduzir movimento"
const lastCount = {};
function countUp(root) {
  const calmo = (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || (comp && comp.state && comp.state.reduce);
  root.querySelectorAll('[data-count]').forEach((n) => {
    const key = n.getAttribute('data-count-key') || 'c';
    const to = parseInt(String(n.getAttribute('data-count')).replace(/\D/g, ''), 10);
    if (!isFinite(to)) return;
    const from = lastCount[key] == null ? 0 : lastCount[key];
    lastCount[key] = to;
    if (from === to || calmo) return;
    const t0 = performance.now(), dur = 1100;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      n.textContent = Math.round(from + (to - from) * e).toLocaleString('pt-BR');
      if (k < 1 && n.isConnected) requestAnimationFrame(step);
    };
    n.textContent = from.toLocaleString('pt-BR');
    requestAnimationFrame(step);
  });
}

// seções aparecem ao rolar; vale também para o que for redesenhado depois
let revealIO;
function revelar(root) {
  const els = root.querySelectorAll('.reveal:not(.in)');
  if (!els.length) return;
  if (revealIO === undefined) {
    revealIO = ('IntersectionObserver' in window) && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)
      ? new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); revealIO.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' })
      : null;
  }
  els.forEach((x) => { if (revealIO) revealIO.observe(x); else x.classList.add('in'); });
}

function efeitos() {
  // luz que acompanha o ponteiro nos cartões (.spot)
  let spotEv = null, spotRaf = 0;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    spotEv = e;
    if (spotRaf) return;
    spotRaf = requestAnimationFrame(() => {
      spotRaf = 0;
      const ev = spotEv, card = ev.target && ev.target.closest && ev.target.closest('.spot');
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (ev.clientX - r.left) + 'px');
      card.style.setProperty('--my', (ev.clientY - r.top) + 'px');
    });
  }, { passive: true });
  revelar(document);
  // legenda do mapa
  const legB = document.getElementById('leg-btn'), legP = document.getElementById('leg-pn'), legX = document.getElementById('leg-x');
  if (legB && legP) {
    const abrir = (sim) => {
      legP.hidden = !sim; legB.setAttribute('aria-expanded', sim ? 'true' : 'false');
      // cabe no espaço entre o botão e o topo do mapa (o resto rola dentro do painel)
      const br = legB.closest('.map-br'); if (br) br.style.zIndex = sim ? '9' : '';
      const mb = legB.closest('.mapbox');
      if (sim && mb) legP.style.maxHeight = Math.max(180, legB.getBoundingClientRect().top - mb.getBoundingClientRect().top - 16) + 'px';
    };
    legB.addEventListener('click', (e) => { e.stopPropagation(); abrir(legP.hidden); });
    if (legX) legX.addEventListener('click', () => { abrir(false); legB.focus(); });
    legP.addEventListener('click', (e) => e.stopPropagation());
    legP.addEventListener('pointerdown', (e) => e.stopPropagation());
    legP.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    document.addEventListener('click', () => { if (!legP.hidden) abrir(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !legP.hidden) { abrir(false); legB.focus(); } });
  }
  // modo claro / modo preto, guardado no navegador
  const tb = document.getElementById('theme-btn');
  if (tb) tb.addEventListener('click', () => {
    const novo = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', novo);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', novo === 'light' ? '#FFFFFF' : '#000000');
    try { localStorage.setItem('rc-tema', novo); } catch (err) { /* sem armazenamento: vale só nesta visita */ }
  });
  // barra do topo fica mais sólida ao rolar; botão "Ver detalhes" só no celular, depois do mapa
  const bar = document.getElementById('topbar');
  const fab = document.querySelector('.fab-details');
  const det = document.getElementById('detalhes');
  const onScroll = () => {
    const y = window.scrollY || 0;
    if (bar) bar.classList.toggle('scrolled', y > 8);
    if (fab && det) {
      const r = det.getBoundingClientRect();
      fab.classList.toggle('show', y > 120 && r.top > window.innerHeight * 0.6);
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

function renderRegion(name, vals) {
  const el = regionEls[name];
  if (!el) return;
  // quadro do mouse: com o mesmo conteúdo, só muda de lugar (redesenhar repetia a animação e piscava)
  if (name === 'tip') {
    const html = T.tip(Object.assign({}, vals, { tipLeft: '0px', tipTop: '0px' }), () => '', esc);
    const velho = el.querySelector('.tip');
    if (velho && html === el._tipHtml) { velho.style.left = vals.tipLeft; velho.style.top = vals.tipTop; return; }
    el._tipHtml = html;
    (regionActs.tip || []).forEach((id) => { delete acts[id]; }); regionActs.tip = [];
    el.innerHTML = T.tip(vals, mkA(name), esc);
    const novo = el.querySelector('.tip');
    // trocou de cidade com o quadro já aberto: troca o texto sem animar de novo
    if (novo && velho) novo.style.animation = 'none';
    return;
  }
  (regionActs[name] || []).forEach((id) => { delete acts[id]; });
  regionActs[name] = [];
  const ae = document.activeElement;
  const keep = ae && ae.id && el.contains(ae) ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const jaVisto = !!el.querySelector('.reveal.in');
  el.innerHTML = T[name](vals, mkA(name), esc);
  // partes redesenhadas (níveis, perguntas) não podem voltar a ficar invisíveis
  if (jaVisto) el.querySelectorAll('.reveal').forEach((x) => x.classList.add('in'));
  else revelar(el);
  countUp(el);
  if (keep) {
    const n = document.getElementById(keep.id);
    if (n) { n.focus(); try { n.setSelectionRange(keep.s, keep.e); } catch (err) { /* ignore */ } }
  }
}

function flush() {
  queued = false;
  const keys = Array.from(pending); pending.clear();
  const set = new Set();
  keys.forEach((k) => (KEYMAP[k] || ALL).forEach((r) => set.add(r)));
  if (!set.size) return;
  const vals = comp.renderVals();
  set.forEach((r) => renderRegion(r, vals));
  if (comp.canvas) comp.canvas.style.touchAction = vals.touchAction;
  document.body.classList.toggle('calmo', !!comp.state.reduce);
  if (qInput && qInput.value !== comp.state.q) qInput.value = comp.state.q;
  if (qClear) qClear.hidden = !comp.state.q;
  if (ufSel) {
    const sg = comp.solo ? comp.UF[comp.solo][0] : '';
    const lb = document.getElementById('uf-lbl');
    if (lb && lb.textContent !== (sg || 'Brasil')) lb.textContent = sg || 'Brasil';
    ufSel.classList.toggle('on', !!sg);
  }
  if (tlInput) {
    if (parseFloat(tlInput.value) !== comp.state.t) tlInput.value = comp.state.t;
    tlInput.setAttribute('aria-valuetext', vals.timeLabel);
    if (String(tlInput.min) !== String(vals.tlMin)) tlInput.min = vals.tlMin;
    tlInput.setAttribute('aria-label', vals.tlAria);
  }
}


// ---------- seletor de estado (painel próprio) ----------
const REGIOES = [['Norte', ['AC', 'AP', 'AM', 'PA', 'RO', 'RR', 'TO']], ['Nordeste', ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE']], ['Centro-Oeste', ['DF', 'GO', 'MT', 'MS']], ['Sudeste', ['ES', 'MG', 'RJ', 'SP']], ['Sul', ['PR', 'RS', 'SC']]];
const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function seletorUF(btn) {
  let pop = null, fundo = null, campo = null, lista = null, aberto = false, ativo = -1, opcoes = [];
  const CHECK = '<svg class="uf-ck" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"></path></svg>';
  const celular = () => window.matchMedia('(max-width: 640px)').matches;
  function criar() {
    fundo = document.createElement('div'); fundo.className = 'uf-fd'; fundo.hidden = true;
    pop = document.createElement('div'); pop.id = 'uf-pop'; pop.className = 'uf-pop'; pop.hidden = true;
    pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'false'); pop.setAttribute('aria-label', 'Escolher estado');
    pop.innerHTML = '<div class="uf-hd"><strong>Mostrar no mapa</strong><button type="button" class="uf-x" aria-label="Fechar"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg></button></div>' +
      '<label class="uf-q"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg><input type="text" autocomplete="off" spellcheck="false" placeholder="Filtrar estado ou sigla" aria-label="Filtrar estado" aria-controls="uf-ls"></label>' +
      '<div class="uf-ls" id="uf-ls" role="listbox" aria-label="Estados"></div>';
    document.body.appendChild(fundo); document.body.appendChild(pop);
    campo = pop.querySelector('input'); lista = pop.querySelector('.uf-ls');
    pop.querySelector('.uf-x').addEventListener('click', () => fechar(true));
    fundo.addEventListener('click', () => fechar(false));
    campo.addEventListener('input', () => { montar(); });
    pop.addEventListener('keydown', tecla);
    lista.addEventListener('click', (e) => { const o = e.target.closest('.uf-op'); if (o) escolher(o.getAttribute('data-uf')); });
    lista.addEventListener('mousemove', (e) => { const o = e.target.closest('.uf-op'); if (o) marcar(opcoes.indexOf(o), false); });
  }
  // nível de aviso de cada estado agora (o mesmo do mapa)
  function nivel(code) {
    const G = comp.G, u = G && G.stats && G.stats.uf[code];
    if (!u) return null;
    let dom = 0;
    for (let l = 3; l >= 1; l--) { if (u.c[l] >= Math.max(2, u.tot * 0.04)) { dom = l; break; } }
    return { dom: dom, pct: Math.round(((u.tot - u.c[0]) / u.tot) * 100) };
  }
  function linha(sig, nome, code, sel) {
    const n = code ? nivel(code) : null;
    const cor = n && n.dom ? comp.FILL[n.dom] : '#5A5A5A';
    const lv = n ? '<span class="uf-lv" title="Municípios com aviso de chuva agora">' + (n.pct > 0 ? n.pct + '%' : 'sem aviso') + '<span class="uf-dt" style="background:' + cor + '"></span></span>' : '';
    return '<button type="button" role="option" class="uf-op' + (code ? '' : ' uf-br') + '" data-uf="' + sig + '" aria-selected="' + (sel ? 'true' : 'false') + '"><span class="uf-sg">' + (code ? sig : 'BR') + '</span><span class="uf-nm">' + esc(nome) + '</span>' + lv + CHECK + '</button>';
  }
  function montar() {
    const q = semAcento(campo.value.trim());
    const atual = comp.solo ? comp.UF[comp.solo][0] : '';
    let h = '';
    if (!q || semAcento('brasil inteiro todos').indexOf(q) >= 0) h += linha('', 'Brasil inteiro', null, !atual);
    REGIOES.forEach((r) => {
      let g = '';
      r[1].forEach((sig) => {
        const code = comp.ufCode(sig);
        if (!code) return;
        const nome = comp.UF[code][1];
        if (q && semAcento(nome).indexOf(q) < 0 && semAcento(sig) !== q && semAcento(r[0]).indexOf(q) < 0) return;
        g += linha(sig, nome, code, sig === atual);
      });
      if (g) h += '<div class="uf-gp" role="presentation">' + r[0] + '</div>' + g;
    });
    lista.innerHTML = h || '<p class="uf-vz">Nenhum estado com esse nome.</p>';
    opcoes = Array.from(lista.querySelectorAll('.uf-op'));
    const s = opcoes.findIndex((o) => o.getAttribute('aria-selected') === 'true');
    marcar(q ? 0 : Math.max(0, s), !q);
  }
  function marcar(i, rolar) {
    if (!opcoes.length) { ativo = -1; return; }
    ativo = Math.max(0, Math.min(opcoes.length - 1, i));
    opcoes.forEach((o, k) => o.classList.toggle('at', k === ativo));
    if (rolar) opcoes[ativo].scrollIntoView({ block: 'nearest' });
  }
  function posicionar() {
    if (celular()) return;
    const r = btn.getBoundingClientRect(), w = Math.min(360, window.innerWidth - 24);
    let left = r.right - w + 6;
    left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
    pop.style.left = left + 'px'; pop.style.top = (r.bottom + 10) + 'px'; pop.style.right = 'auto';
    pop.style.maxHeight = Math.max(260, Math.min(560, window.innerHeight - r.bottom - 24)) + 'px';
  }
  function abrir() {
    if (!pop) criar();
    campo.value = ''; montar();
    pop.hidden = false; fundo.hidden = !celular();
    posicionar();
    // abre já mostrando o estado escolhido
    if (opcoes[ativo] && !campo.value) { const o = opcoes[ativo]; lista.scrollTop = Math.max(0, o.offsetTop - lista.clientHeight / 2 + o.offsetHeight / 2); }
    requestAnimationFrame(() => { pop.classList.add('open'); fundo.classList.add('open'); });
    aberto = true; btn.setAttribute('aria-expanded', 'true');
    // no celular o teclado não sobe sozinho (a lista aparece inteira); no computador já dá para digitar
    if (celular()) opcoes[ativo] && opcoes[ativo].focus({ preventScroll: true }); else campo.focus({ preventScroll: true });
  }
  function fechar(devolver) {
    if (!aberto) return;
    aberto = false; btn.setAttribute('aria-expanded', 'false');
    pop.classList.remove('open'); fundo.classList.remove('open');
    setTimeout(() => { if (!aberto) { pop.hidden = true; fundo.hidden = true; } }, 220);
    if (devolver) btn.focus({ preventScroll: true });
  }
  function escolher(sig) { comp.setSoloSigla(sig, true); fechar(true); }
  function tecla(e) {
    if (e.key === 'Escape') { e.preventDefault(); fechar(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); marcar(ativo + 1, true); if (document.activeElement !== campo) opcoes[ativo].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(ativo - 1, true); if (document.activeElement !== campo) opcoes[ativo].focus(); }
    else if (e.key === 'Home' && document.activeElement !== campo) { e.preventDefault(); marcar(0, true); opcoes[ativo].focus(); }
    else if (e.key === 'End' && document.activeElement !== campo) { e.preventDefault(); marcar(opcoes.length - 1, true); opcoes[ativo].focus(); }
    else if (e.key === 'Enter' && ativo >= 0 && opcoes[ativo]) { e.preventDefault(); escolher(opcoes[ativo].getAttribute('data-uf')); }
    else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === campo ? (opcoes[ativo] || campo) : campo).focus(); }
    else if (e.key.length === 1 && document.activeElement !== campo && !e.ctrlKey && !e.metaKey && !e.altKey) { campo.focus(); }
  }
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (aberto) fechar(true); else abrir(); });
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !aberto) { e.preventDefault(); abrir(); } });
  document.addEventListener('pointerdown', (e) => { if (aberto && !pop.contains(e.target) && !btn.contains(e.target) && e.target !== fundo) fechar(false); }, true);
  window.addEventListener('resize', () => { if (aberto) { fundo.hidden = !celular(); posicionar(); } });
  window.addEventListener('scroll', () => { if (aberto && !celular()) posicionar(); }, { passive: true });
}

function boot() {
  comp = new Component({ accent: '#FFFFFF', showAds: true });
  // ?perf no endereço expõe o componente para medir desempenho no console
  if (/[?&]perf/.test(location.search)) document.addEventListener('ac-bench', (e) => {
    const ac = { comp: comp, renderRegion: renderRegion, ALL: ALL, flush: flush };
    Promise.resolve().then(() => new Function('ac', 'return (async () => {' + e.detail + '})()')(ac))
      .then((r) => JSON.stringify(r), (err) => JSON.stringify({ err: String(err) }))
      .then((s) => document.documentElement.setAttribute('data-bench', s));
  });
  const vals0 = comp.renderVals();
  document.getElementById('app').innerHTML = SHELL(vals0, mkA('shell'), esc);
  document.querySelectorAll('[data-region]').forEach((el) => { regionEls[el.getAttribute('data-region')] = el; });
  ALL.forEach((r) => renderRegion(r, vals0));
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-a]');
    if (!t) return;
    const a = acts[t.getAttribute('data-a')];
    if (a && a.ev === 'click') a.fn(e);
  });
  document.addEventListener('input', (e) => {
    const t = e.target.closest && e.target.closest('[data-a]');
    if (!t) return;
    const a = acts[t.getAttribute('data-a')];
    if (a && a.ev === 'input') a.fn(e);
  });
  qInput = document.getElementById('busca');
  qClear = document.getElementById('busca-x');
  if (qClear && qInput) qClear.addEventListener('click', () => { comp.setState({ q: '', searchOpen: false }); qInput.value = ''; qClear.hidden = true; qInput.focus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && comp.state.hover && comp.state.hover.dock) comp.closeSheet(); });
  if (qInput) {
    qInput.addEventListener('input', (e) => comp.setState({ q: e.target.value, searchOpen: true }));
    qInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') comp.renderVals().onKey(e); });
  }
  // escolher estado: o mapa mostra só ele, centralizado
  ufSel = document.getElementById('uf-btn');
  if (ufSel) seletorUF(ufSel);
  tlInput = document.getElementById('tl');
  if (tlInput) tlInput.addEventListener('input', (e) => comp.setTimeSoon(parseFloat(e.target.value)));
  comp.componentDidMount();
  efeitos();
}
`.replace('${JSON.stringify(ALL)}', JSON.stringify(ALL));

const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<meta name="google-site-verification" content="3SNMXxiZyserfDf8WEZt_gItiPwixzCeBmTQW98zKzs">
${require('../server/pwa').HEAD}
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2096%2096%22%3E%3Crect%20width%3D%2296%22%20height%3D%2296%22%20rx%3D%2222%22%20fill%3D%22%23000%22%2F%3E%3Cg%20transform%3D%22translate(12%2010)%20scale(3)%22%20fill%3D%22none%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22M12%202.5S5.4%209.9%205.4%2014.6a6.6%206.6%200%200%200%2013.2%200C18.6%209.9%2012%202.5%2012%202.5z%22%20stroke%3D%22%23fff%22%20stroke-width%3D%222%22%2F%3E%3Cpath%20d%3D%22M12%2014.6v-3.4%22%20stroke%3D%22%23fff%22%20stroke-width%3D%222%22%2F%3E%3Cpath%20d%3D%22M12%2014.6l2.9%201.7%22%20stroke%3D%22%2338BDF8%22%20stroke-width%3D%222%22%2F%3E%3Ccircle%20cx%3D%2212%22%20cy%3D%2214.6%22%20r%3D%221.15%22%20fill%3D%22%23fff%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E">
<title>Tempo e Chuva: previsão do tempo, temperatura e alerta de chuva ao vivo</title>
<meta name="description" content="Como está o tempo agora na sua cidade e no seu bairro: temperatura, previsão do INMET, avisos de chuva e temporal, pluviômetros e rios em um mapa ao vivo do Brasil, atualizado a cada minuto.">
<meta name="robots" content="max-image-preview:large,max-snippet:-1">
<link rel="canonical" href="__BASE__/">
<!--ADSENSE-->
<meta property="og:type" content="website"><meta property="og:site_name" content="Tempo e Chuva"><meta property="og:locale" content="pt_BR"><meta property="og:title" content="Tempo e Chuva: o tempo na sua cidade, agora"><meta property="og:description" content="Temperatura, previsão e avisos de chuva do INMET em todo o Brasil, bairro por bairro."><meta property="og:url" content="__BASE__/"><meta property="og:image" content="__BASE__/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"Tempo e Chuva","url":"__BASE__/","inLanguage":"pt-BR","description":"Previsão do tempo, temperatura agora e avisos de chuva do INMET para todas as cidades e bairros do Brasil.","potentialAction":{"@type":"SearchAction","target":{"@type":"EntryPoint","urlTemplate":"__BASE__/tempo/{cidade}"},"query-input":"required name=cidade"}},{"@type":"Organization","name":"Tempo e Chuva","url":"__BASE__/","logo":"__BASE__/icone.svg"}]}</script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Inter:wght@400;500;600;700;800&display=swap">
<script>try{var t=localStorage.getItem('rc-tema');document.documentElement.setAttribute('data-theme',t==='light'?'light':'dark')}catch(e){document.documentElement.setAttribute('data-theme','dark')}</script>
<style>
${require('../server/anuncios').CSS}
${require('../server/pwa').CSS}
.aovivo{display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;margin:14px 0 2px;font-size:13.5px;color:var(--soft)}.aovivo b{color:var(--text);font-weight:800;font-variant-numeric:tabular-nums}.aovivo[hidden],.aovivo-m{display:none!important}
@media (max-width:760px){.col-left .aovivo{display:none!important}.aovivo-m:not([hidden]){display:flex!important;padding:12px 14px;border:1px solid var(--line);border-radius:16px;background:var(--card);margin:0 0 4px}}
.sf-logo{flex:none;display:block;width:44px;height:44px;background:url(anuncio:sensorflow-logo.png) center/contain no-repeat}
:root,[data-theme="dark"]{
color-scheme:dark;
--bg:#000000;--bg-2:#0A0A0A;--card:#0B0B0B;--card-2:#111111;--line:rgba(255,255,255,.09);--line-2:rgba(255,255,255,.16);
--text:#FAFAFA;--soft:#D4D4D4;--muted:#A1A1A1;--hover:rgba(255,255,255,.07);--ink:#FFFFFF;--ink-fg:#000000;
--dot:rgba(255,255,255,.13);--spot:rgba(255,255,255,.07);--spot-edge:rgba(255,255,255,.4);--shine-a:#8A8A8A;--shine-b:#FFFFFF;
--shadow:0 1px 0 rgba(255,255,255,.04) inset,0 24px 60px -30px rgba(0,0,0,.9);--topbar:rgba(0,0,0,.72)}
[data-theme="light"]{
color-scheme:light;
--bg:#FFFFFF;--bg-2:#F5F5F5;--card:#FFFFFF;--card-2:#FAFAFA;--line:rgba(0,0,0,.09);--line-2:rgba(0,0,0,.16);
--text:#0A0A0A;--soft:#404040;--muted:#6B6B6B;--hover:rgba(0,0,0,.05);--ink:#0A0A0A;--ink-fg:#FFFFFF;
--dot:rgba(0,0,0,.12);--spot:rgba(0,0,0,.045);--spot-edge:rgba(0,0,0,.35);--shine-a:#9A9A9A;--shine-b:#0A0A0A;
--shadow:0 1px 2px rgba(0,0,0,.04),0 18px 50px -28px rgba(0,0,0,.25);--topbar:rgba(255,255,255,.8)}
:root{
--map-bg:#050505;--map-ov:rgba(12,12,12,.92);--map-line:rgba(255,255,255,.16);--map-text:#F5F5F5;--map-soft:#C8C8C8;--map-muted:#A1A1A1;
--r:20px;--font:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--display:'Archivo',var(--font);--safe-b:env(safe-area-inset-bottom,0px);
--ease:cubic-bezier(.2,.8,.2,1)}
*{box-sizing:border-box}
html{scroll-behavior:smooth;overflow-x:clip;background:var(--bg)}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font);-webkit-font-smoothing:antialiased;overflow-x:clip;max-width:100%;transition:background .35s,color .35s}
img,svg,canvas{max-width:100%}
button,input{font:inherit;color:inherit}
p,h1,h2,h3,dd,span,a,button{overflow-wrap:anywhere}
a{color:inherit}
::selection{background:var(--ink);color:var(--ink-fg)}
button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.app{position:relative;min-height:100vh;overflow-x:clip}
.wrap{max-width:1200px;margin:0 auto;padding:0 24px}
.wrap-narrow{max-width:860px}
.wrap-wide{max-width:1760px;margin:0 auto;padding:0 20px;position:relative;z-index:1}
.muted{color:var(--muted);font-size:14px}
.soft{color:var(--soft)}
.block{display:block}
.num{font-variant-numeric:tabular-nums}
.fine{margin:10px 0 0;font-size:13px;line-height:1.45;color:var(--muted)}
.p-soft{margin:14px 0 0;font-size:15px;line-height:1.5;color:var(--soft)}
.ink{color:var(--ink)}

/* ---------- topo ---------- */
.topbar{position:sticky;top:0;z-index:50;padding:10px 16px;border-bottom:1px solid transparent;transition:background .3s,border-color .3s}
.topbar.scrolled{background:var(--topbar);backdrop-filter:blur(14px) saturate(160%);-webkit-backdrop-filter:blur(14px) saturate(160%);border-bottom-color:var(--line)}
.topbar-in{max-width:1760px;margin:0 auto;display:flex;align-items:center;gap:12px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;min-height:44px;min-width:0;margin-right:auto}
.brand-mark{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:var(--ink);color:var(--ink-fg);flex:none;transition:transform .4s var(--ease)}
.brand:hover .brand-mark{transform:rotate(-8deg) scale(1.05)}
.brand-name i{font-style:normal;font-weight:500;opacity:.55}
@media (max-width:380px){.brand-name{font-size:16px!important}.brand{gap:8px}.brand-mark{width:32px;height:32px}}
.brand-name{font-family:var(--display);font-stretch:112%;font-weight:800;font-size:20px;letter-spacing:-.01em;white-space:nowrap}
.nav{display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;border:1px solid var(--line);background:var(--card)}
.nav a{position:relative;padding:8px 14px;border-radius:999px;text-decoration:none;font-size:14px;font-weight:600;color:var(--muted);transition:color .2s,background .2s}
.nav a:hover{color:var(--text);background:var(--hover)}
.theme-btn{position:relative;width:42px;height:42px;display:grid;place-items:center;border-radius:999px;border:1px solid var(--line);background:var(--card);cursor:pointer;overflow:hidden;flex:none;transition:border-color .2s}
.theme-btn:hover{border-color:var(--line-2)}
.theme-btn svg{position:absolute;transition:transform .5s var(--ease),opacity .3s}
[data-theme="light"] .i-moon,:root:not([data-theme="light"]) .i-sun{opacity:1;transform:none}
[data-theme="light"] .i-sun{opacity:0;transform:rotate(90deg) scale(.4)}
:root:not([data-theme="light"]) .i-moon{opacity:0;transform:rotate(-90deg) scale(.4)}

/* ---------- topo da página: grade de pontos ---------- */
.hero{position:relative;padding:8px 0 40px;isolation:isolate}
.dots{position:absolute;inset:-80px 0 0;z-index:0;pointer-events:none;background-image:radial-gradient(var(--dot) 1px,transparent 1.3px);background-size:22px 22px;
-webkit-mask-image:radial-gradient(70% 55% at 50% 0%,#000 30%,transparent 100%);mask-image:radial-gradient(70% 55% at 50% 0%,#000 30%,transparent 100%)}

.dash{display:grid;grid-template-columns:300px minmax(0,1fr) 360px;gap:18px;align-items:start}
.col{display:flex;flex-direction:column;gap:16px;min-width:0}
.intro{padding:12px 4px 2px}
.eyebrow{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;font-size:12.5px;font-weight:600;color:var(--soft);border:1px solid var(--line);background:var(--card)}
.pulse{position:relative;flex:none;width:7px;height:7px;border-radius:50%;background:#22C55E}
.pulse::after{content:'';position:absolute;inset:0;border-radius:50%;background:#22C55E;animation:pulse 2s infinite;will-change:transform,opacity}
@keyframes pulse{0%{transform:scale(1);opacity:.7}70%,100%{transform:scale(3.2);opacity:0}}
.h1{margin:14px 0 0;font-family:var(--display);font-stretch:112%;font-weight:900;font-size:clamp(30px,2.5vw,40px);line-height:1.02;letter-spacing:-.025em}
/* texto que entra palavra por palavra */
.split>span{display:inline-block;animation:word .8s var(--ease) both;animation-delay:calc(var(--i) * 70ms)}
@keyframes word{from{opacity:0;transform:translateY(.45em) rotate(2deg);filter:blur(8px)}to{opacity:1;transform:none;filter:none}}
/* brilho que passa pelo texto */
.shine{background:linear-gradient(110deg,var(--shine-a) 35%,var(--shine-b) 50%,var(--shine-a) 65%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:word .8s var(--ease) both,shine 3.2s linear infinite;animation-delay:calc(var(--i) * 70ms),1s}
@keyframes shine{from{background-position:120% 0}to{background-position:-100% 0}}
.mt-link{display:inline-flex;align-items:center;gap:8px;margin:12px 0 0;padding:8px 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--text);font-size:14px;font-weight:600;text-decoration:none;transition:border-color .2s,background .2s}.mt-link:hover{background:var(--hover)}
.lead{margin:14px 0 0;font-size:16px;line-height:1.55;color:var(--soft);animation:word .8s .55s var(--ease) both}

/* ---------- cartões com luz que segue o ponteiro ---------- */
.card{position:relative;background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:20px;box-shadow:var(--shadow);overflow:hidden;min-width:0;transition:border-color .3s,background .35s}
.spot::before{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;transition:opacity .4s;background:radial-gradient(380px circle at var(--mx,50%) var(--my,0%),var(--spot),transparent 45%)}
.spot::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;padding:1px;opacity:0;transition:opacity .4s;background:radial-gradient(260px circle at var(--mx,50%) var(--my,0%),var(--spot-edge),transparent 60%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.spot:hover::before,.spot:hover::after{opacity:1}
.card-h{margin:0;font-family:var(--display);font-stretch:108%;font-weight:800;font-size:20px;line-height:1.15;letter-spacing:-.01em}
.card-sub{margin:6px 0 0;font-size:14px;line-height:1.45;color:var(--muted)}
.h3{margin:22px 0 10px;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}

/* resumo */
.sum-title{font-size:13px;font-weight:600;color:var(--muted)}
.sum-place{margin-top:4px;font-size:18px;font-weight:800}
.sum-num{margin-top:6px;font-family:var(--display);font-stretch:112%;font-weight:900;font-size:clamp(48px,4.6vw,68px);line-height:.95;letter-spacing:-.04em;font-variant-numeric:tabular-nums}
.sum-unit{margin-top:6px;font-size:14px;color:var(--soft)}
.bar{display:flex;height:44px;margin-top:16px;border-radius:12px;overflow:hidden;background:var(--hover);gap:2px}
.bar-seg{min-width:0;display:flex;align-items:center;padding:0 12px;font-weight:800;font-size:15px;white-space:nowrap;overflow:hidden;transition:flex .9s var(--ease)}
.legend-mini{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:12px}
.lm{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--soft)}
.sw{width:11px;height:11px;border-radius:3px;flex:none;box-shadow:0 0 0 1px var(--line-2)}

/* listas */
.rank{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:2px}
.rank-btn{display:flex;align-items:center;gap:12px;width:100%;min-height:42px;border:0;border-radius:12px;padding:5px 8px;cursor:pointer;text-align:left;transition:background .2s,transform .25s var(--ease)}
.rank-btn:hover{background:var(--hover)!important;transform:translateX(3px)}
.uf-tag{display:inline-grid;place-items:center;min-width:36px;padding:4px 6px;border-radius:7px;font-weight:800;font-size:12.5px;background:var(--hover);border:1px solid var(--line)}
.rank-bar{flex:1;height:8px;border-radius:5px;background:var(--hover);display:flex;overflow:hidden;min-width:0}
.rank-bar span{display:block;height:100%}
.rank-pct{width:46px;text-align:right;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums}
.stack{display:flex;flex-direction:column;gap:6px;margin-top:12px}
.pill-row{display:flex;align-items:center;gap:10px;width:100%;min-height:46px;padding:6px 12px;background:var(--card-2);border:1px solid var(--line);border-radius:14px;cursor:pointer;text-align:left;transition:border-color .2s,transform .25s var(--ease)}
.pill-row:hover{border-color:var(--line-2);transform:translateY(-2px)}
.pr-name{font-size:15px;font-weight:600;min-width:0}
.pr-uf{color:var(--muted);font-size:12.5px}
.lvl-chip{display:inline-block;margin-left:auto;font-weight:700;font-size:12px;padding:4px 10px;border-radius:999px;white-space:nowrap}
.dot{display:inline-block;width:11px;height:11px;border-radius:50%;flex:none;box-shadow:0 0 0 1px rgba(0,0,0,.5)}
.dot-sm{width:9px;height:9px}
.dot-lg{width:14px;height:14px}
.row-c{display:flex;align-items:center;gap:8px;min-width:0}

/* ---------- mapa (sempre escuro, como um radar) ---------- */
.mapcard{position:sticky;top:72px;border-radius:24px;overflow:hidden;border:1px solid var(--line-2);min-width:0;background:var(--map-bg);color:var(--map-text);box-shadow:var(--shadow)}
.mapbox{position:relative;contain:layout paint;overflow:hidden;height:clamp(600px,calc(100vh - 210px),900px);background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1.3px);background-size:24px 24px}
.map-canvas{position:absolute;inset:0}
.map-cover{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:var(--map-bg);padding:24px;text-align:center;color:var(--map-soft);font-size:17px;z-index:3}
.map-cover p{margin:0;max-width:36ch}
.loader{display:flex;gap:6px}
.loader span{width:9px;height:9px;border-radius:50%;background:#fff;animation:bounce 1s infinite ease-in-out}
.loader span:nth-child(2){animation-delay:.15s}
.loader span:nth-child(3){animation-delay:.3s}
@keyframes bounce{0%,80%,100%{transform:scale(.5);opacity:.4}40%{transform:scale(1);opacity:1}}
.map-search{position:absolute;top:14px;left:14px;width:min(360px,calc(100% - 28px));z-index:4}
.search-box{display:flex;align-items:center;gap:10px;padding:0 14px;min-height:50px;border-radius:14px;background:var(--map-ov);border:1px solid var(--map-line);color:var(--map-muted);transition:border-color .2s,box-shadow .2s}
.search-box:focus-within{border-color:rgba(255,255,255,.55);box-shadow:0 0 0 4px rgba(255,255,255,.08)}
.search-box input{flex:1;min-width:0;background:transparent;border:0;outline:none;color:var(--map-text);font-size:16px;min-height:48px}
.search-box input::placeholder{color:var(--map-muted)}
.busca-x{flex:none;width:30px;height:30px;margin-right:-4px;display:grid;place-items:center;border-radius:999px;border:0;background:rgba(255,255,255,.1);color:var(--map-soft);cursor:pointer}.busca-x[hidden]{display:none}.busca-x:active{transform:scale(.92)}
canvas[data-radar-map],.map-br,.tip,.timeline,.chips{-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}
canvas[data-radar-map]{-webkit-user-select:none;user-select:none}
.icon-btn,.chip,.btn-play,.btn-live,.map-leg-btn,.uf-pick,.result,.tip-go,.tip-x{touch-action:manipulation}
.uf-pick{position:relative;flex:none;display:inline-flex;align-items:center;gap:6px;height:34px;margin-right:-6px;padding:0 10px 0 11px;border-radius:999px;border:1px solid var(--map-line);background:transparent;color:var(--map-soft);font:inherit;font-size:13px;font-weight:700;letter-spacing:.01em;white-space:nowrap;cursor:pointer;transition:color .2s,border-color .2s,background .2s}
.uf-pick:hover,.uf-pick:focus-visible,.uf-pick[aria-expanded="true"]{color:var(--map-text);border-color:rgba(255,255,255,.42);outline:none}
.uf-pick.on{color:#000;background:#fff;border-color:#fff}
.uf-chev{transition:transform .25s cubic-bezier(.2,.8,.2,1)}.uf-pick[aria-expanded="true"] .uf-chev{transform:rotate(180deg)}
.uf-pop{position:fixed;z-index:120;width:360px;max-width:calc(100vw - 24px);display:flex;flex-direction:column;max-height:min(560px,calc(100vh - 120px));background:rgba(10,10,10,.96);-webkit-backdrop-filter:blur(18px) saturate(140%);backdrop-filter:blur(18px) saturate(140%);color:#F5F5F5;border:1px solid rgba(255,255,255,.12);border-radius:20px;box-shadow:0 30px 80px -24px rgba(0,0,0,.9),0 0 0 1px rgba(0,0,0,.6);overflow:hidden;opacity:0;transform:translateY(-6px) scale(.98);transform-origin:top right;transition:opacity .18s ease,transform .22s cubic-bezier(.2,.8,.2,1);pointer-events:none;font-family:var(--font)}
.uf-pop.open{opacity:1;transform:none;pointer-events:auto}
.uf-pop[hidden]{display:none}
.uf-hd{display:flex;align-items:center;gap:10px;padding:12px 12px 10px 16px;border-bottom:1px solid rgba(255,255,255,.08)}
.uf-hd strong{font-size:14px;font-weight:800;letter-spacing:-.01em;flex:1}
.uf-x{width:32px;height:32px;display:grid;place-items:center;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:transparent;color:#C8C8C8;cursor:pointer}.uf-x:hover{color:#fff;border-color:rgba(255,255,255,.35)}
.uf-q{display:flex;align-items:center;gap:8px;margin:10px 12px 4px;padding:0 12px;height:40px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);color:#8F8F8F}
.uf-q:focus-within{border-color:rgba(255,255,255,.3);color:#D4D4D4}
.uf-q input{flex:1;min-width:0;height:38px;background:transparent;border:0;outline:none;color:#F5F5F5;font:inherit;font-size:16px}.uf-q input::placeholder{color:#8F8F8F}
.uf-ls{position:relative;overflow:auto;overscroll-behavior:contain;padding:4px 6px 10px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent}
.uf-ls::-webkit-scrollbar{width:8px}.uf-ls::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:8px;border:2px solid transparent;background-clip:padding-box}
.uf-gp{position:sticky;top:0;z-index:1;margin:6px 0 2px;padding:8px 10px 6px;font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#7A7A7A;background:linear-gradient(rgba(10,10,10,.98) 70%,rgba(10,10,10,0))}
.uf-op{display:flex;align-items:center;gap:12px;width:100%;padding:9px 10px;border:0;border-radius:12px;background:transparent;color:#E8E8E8;font:inherit;font-size:14.5px;text-align:left;cursor:pointer;transition:background .12s}
.uf-op:hover,.uf-op.at{background:rgba(255,255,255,.07)}.uf-op:focus-visible{outline:2px solid rgba(255,255,255,.6);outline-offset:-2px}
.uf-op[aria-selected="true"]{background:rgba(255,255,255,.1);color:#fff}
.uf-sg{flex:none;width:34px;height:26px;display:grid;place-items:center;border-radius:8px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.08);font-size:11.5px;font-weight:800;letter-spacing:.04em;color:#D4D4D4}
.uf-op[aria-selected="true"] .uf-sg{background:#fff;color:#000;border-color:#fff}
.uf-nm{flex:1;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.uf-lv{flex:none;display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#9A9A9A;font-variant-numeric:tabular-nums}
.uf-dt{width:8px;height:8px;border-radius:50%;box-shadow:0 0 0 2px rgba(0,0,0,.6)}
.uf-ck{flex:none;width:16px;color:#fff;opacity:0}.uf-op[aria-selected="true"] .uf-ck{opacity:1}
.uf-br .uf-sg{font-size:13px}
.uf-vz{padding:22px 16px;text-align:center;color:#8F8F8F;font-size:14px}
.uf-fd{position:fixed;inset:0;z-index:119;background:rgba(0,0,0,.55);opacity:0;transition:opacity .2s;pointer-events:none}.uf-fd.open{opacity:1;pointer-events:auto}.uf-fd[hidden]{display:none}
@media (max-width:640px){.uf-pop{left:0!important;right:0!important;top:auto!important;bottom:0;width:auto;max-width:none;max-height:82vh;border-radius:22px 22px 0 0;transform:translateY(24px);transform-origin:bottom center;padding-bottom:env(safe-area-inset-bottom,0px)}.uf-pop.open{transform:none}.uf-pop::before{content:"";display:block;width:40px;height:4px;border-radius:4px;background:rgba(255,255,255,.22);margin:8px auto 0}.uf-op{padding:12px 10px;font-size:15.5px}}
body.calmo .uf-pop,body.calmo .uf-fd,body.calmo .uf-chev{transition:none}
.results{margin-top:6px;border-radius:14px;overflow:auto;overscroll-behavior:contain;max-height:min(420px,60vh);background:rgba(10,10,10,.96);border:1px solid var(--map-line);animation:pop .18s ease-out}
@keyframes pop{from{opacity:0;transform:translateY(-4px) scale(.98)}to{opacity:1;transform:none}}
.result{display:flex;align-items:center;gap:12px;width:100%;min-height:46px;padding:8px 14px;background:transparent;border:0;border-top:1px solid rgba(255,255,255,.08);text-align:left;cursor:pointer;color:var(--map-text)}
.result:first-child{border-top:0}
.result:hover{background:rgba(255,255,255,.07)}
.result-name{flex:1;min-width:0;font-size:15px}
.result .muted,.mapcard .muted{color:var(--map-muted)}
.results-empty{margin:0;padding:14px;font-size:14px;color:var(--map-muted)}
.map-tr{position:absolute;top:14px;right:14px;display:flex;flex-direction:column;align-items:flex-end;gap:8px;z-index:3;max-width:calc(100% - 28px)}
.live-chip{display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;font-weight:700;font-size:12.5px;background:var(--map-ov);border:1px solid var(--map-line);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.live-dot{width:8px;height:8px;border-radius:50%}
.chip-btn{background:var(--map-ov);border:1px solid var(--map-line);color:var(--map-soft);font-size:12px;font-weight:600;padding:6px 12px;min-height:32px;border-radius:999px;cursor:pointer}
.fail{display:flex;align-items:center;gap:10px;max-width:300px;background:#FEF3C7;color:#422006;font-weight:600;font-size:13px;line-height:1.35;padding:8px 8px 8px 12px;border-radius:14px}
.fail button{flex:none;background:#422006;color:#FEF3C7;border:0;border-radius:999px;padding:6px 12px;min-height:32px;font-size:12px;font-weight:700;cursor:pointer}
.map-hint{position:absolute;left:16px;bottom:16px;max-width:230px;pointer-events:none;font-size:13px;line-height:1.45;color:var(--map-soft);padding:10px 12px;border-radius:12px;background:rgba(10,10,10,.6);border:1px solid rgba(255,255,255,.08)}
.map-leg-wrap{position:relative;display:flex;justify-content:flex-end}.map-leg-btn{display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:999px;font:inherit;font-size:12.5px;font-weight:700;color:var(--map-soft);background:var(--map-ov);border:1px solid var(--map-line);cursor:pointer;transition:color .2s,border-color .2s}.map-leg-btn:hover,.map-leg-btn[aria-expanded="true"]{color:var(--map-text);border-color:rgba(255,255,255,.4)}.map-leg{position:absolute;right:0;bottom:calc(100% + 8px);width:min(320px,calc(100vw - 40px));max-height:min(62vh,520px);overflow:auto;overscroll-behavior:contain;padding:14px 14px 10px;border-radius:16px;background:rgba(12,12,12,.97);border:1px solid var(--map-line);color:var(--map-text);font-size:13px;line-height:1.4;box-shadow:0 20px 50px -20px rgba(0,0,0,.9);z-index:6}.map-leg[hidden]{display:none}.lg-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}.lg-h strong{font-size:14px}.lg-x{width:30px;height:30px;border-radius:999px;border:1px solid var(--map-line);background:transparent;color:var(--map-text);font-size:18px;line-height:1;cursor:pointer}.map-leg h3{margin:12px 0 6px;font-size:11.5px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--map-muted)}.map-leg p{margin:0 0 6px;color:var(--map-soft)}.map-leg ul{list-style:none;margin:0;padding:0;display:grid;gap:7px}.map-leg li{display:flex;align-items:flex-start;gap:9px}.map-leg li svg,.lg-sw{flex:none;margin-top:1px}.map-leg b{color:var(--map-text)}.map-leg .lg-row{display:flex;flex-wrap:wrap;gap:6px 12px}.map-leg .lg-row li{align-items:center;gap:5px;color:var(--map-soft)}.lg-sw{width:16px;height:16px;border-radius:4px;border:1px solid rgba(0,0,0,.6)}
.map-br{position:absolute;right:14px;bottom:14px;display:flex;flex-direction:column;align-items:flex-end;gap:8px;z-index:3}
.zoom-chip{padding:5px 12px;border-radius:999px;font-size:12.5px;color:var(--map-soft);font-variant-numeric:tabular-nums;background:var(--map-ov);border:1px solid var(--map-line)}
.icon-btn{width:46px;height:46px;display:grid;place-items:center;border-radius:13px;background:var(--map-ov);border:1px solid var(--map-line);color:var(--map-text);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);cursor:pointer;transition:transform .15s,border-color .2s,background .2s}
.icon-btn:hover{border-color:rgba(255,255,255,.5);background:rgba(30,30,30,.92)}
.icon-btn:active{transform:scale(.92)}
.tip{position:absolute;width:270px;max-width:calc(100% - 16px);pointer-events:none;z-index:5;padding:14px 16px;border-radius:14px;background:rgba(10,10,10,.94);border:1px solid var(--map-line);box-shadow:0 18px 40px -12px rgba(0,0,0,.8);animation:pop .14s ease-out;color:var(--map-text)}
.tip-name{font-weight:800;font-size:19px;margin:8px 0 10px;line-height:1.15}
.tip.dock{left:10px!important;top:auto!important;right:66px;bottom:10px;width:auto;max-width:440px;pointer-events:auto;padding:14px 14px 12px 16px;border-radius:18px;background:rgba(12,12,12,.96);-webkit-backdrop-filter:blur(16px) saturate(140%);backdrop-filter:blur(16px) saturate(140%);animation:sheet .28s var(--ease);touch-action:manipulation}
.tip.dock .tip-name{font-size:18px;margin:6px 0 8px}.tip.dock .tip-type{margin-top:8px}
@keyframes sheet{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
.tip-acts{display:flex;align-items:center;gap:8px;margin-top:12px}
.map-leg-wrap,.zoom-chip{transition:opacity .2s}.mapbox:has(.tip.dock) .map-leg-wrap,.mapbox:has(.tip.dock) .zoom-chip{opacity:0;pointer-events:none}
.tip-go{flex:1;min-height:44px;padding:8px 14px;border:0;border-radius:999px;background:#fff;color:#000;font-weight:800;font-size:14.5px;cursor:pointer;transition:transform .15s}.tip-go:active{transform:scale(.97)}
.tip-x{flex:none;width:44px;height:44px;margin-left:auto;display:grid;place-items:center;border-radius:999px;border:1px solid var(--map-line);background:transparent;color:var(--map-soft);cursor:pointer}.tip-x:active{transform:scale(.94)}
.tip-name-in{margin:0}
.tip-type{margin-top:10px;font-weight:600;font-size:15px}
.tip-big{font-weight:800;font-size:22px;font-variant-numeric:tabular-nums}
.tip-line{margin:8px 0 10px;font-size:14px;color:var(--map-soft)}
.tip-foot{margin-top:10px;font-size:12.5px;line-height:1.4;color:var(--map-muted)}
.tip .lvl-chip{margin-left:0}
.tip .uf-tag{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.12)}
.meter{display:flex;align-items:center;gap:10px;margin-top:8px;font-size:13px}
.meter-name{width:104px;color:var(--soft);flex:none}
.tip .meter-name{color:var(--map-soft)}
.meter-track{flex:1;height:8px;border-radius:5px;background:var(--hover);overflow:hidden;min-width:0}
.tip .meter-track{background:rgba(255,255,255,.1)}
.meter-track span{display:block;height:100%;border-radius:5px;transition:width .9s var(--ease)}
.meter-n{width:44px;text-align:right;font-variant-numeric:tabular-nums}

/* linha do tempo e filtros */
.timeline{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;padding:12px 16px;border-top:1px solid rgba(255,255,255,.08);background:#0A0A0A}
.btn-play{display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 18px;border:0;border-radius:999px;font-weight:700;font-size:14.5px;cursor:pointer;color:#000;background:#fff;transition:transform .15s}
.btn-play:active{transform:scale(.96)}
.tl-track{flex:1 1 240px;min-width:0}
#tl{-webkit-appearance:none;appearance:none;display:block;width:100%;height:28px;margin:0;background:transparent;cursor:pointer}
#tl::-webkit-slider-runnable-track{height:4px;border-radius:4px;background:rgba(255,255,255,.22)}
#tl::-moz-range-track{height:4px;border-radius:4px;background:rgba(255,255,255,.22)}
#tl::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;margin-top:-8px;border-radius:50%;background:#fff;border:0;box-shadow:0 0 0 5px rgba(255,255,255,.14),0 2px 10px rgba(0,0,0,.6);transition:box-shadow .2s}
#tl:active::-webkit-slider-thumb{box-shadow:0 0 0 9px rgba(255,255,255,.18)}
#tl::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#fff;border:0;box-shadow:0 0 0 5px rgba(255,255,255,.14)}
.tl-ticks{display:flex;justify-content:space-between;font-size:11.5px;color:var(--map-muted);margin-top:2px}
.tl-info{display:flex;align-items:center;gap:10px;min-width:0}
.tl-time{font-size:14px;font-weight:600;color:var(--map-soft);font-variant-numeric:tabular-nums}
.btn-live{min-height:40px;padding:6px 16px;background:transparent;color:#fff;border:1px solid #fff;border-radius:999px;font-weight:700;font-size:13.5px;cursor:pointer}
.chips{display:flex;flex-wrap:wrap;gap:8px;padding:12px 14px;border-top:1px solid rgba(255,255,255,.08);background:#0A0A0A}
.chips-g{align-items:center;padding-bottom:14px}
.chip{display:flex;align-items:center;gap:9px;min-height:40px;padding:6px 14px;border-radius:999px;background:transparent;border:1px solid rgba(255,255,255,.16);color:var(--map-text);font-size:13.5px;font-weight:600;cursor:pointer;transition:background .2s,border-color .2s,opacity .2s}
.chip:hover{background:rgba(255,255,255,.07)}
.chip[aria-pressed="true"]{border-color:rgba(255,255,255,.45)}
.chip-n{color:var(--map-muted);font-variant-numeric:tabular-nums}
.chips .sw{box-shadow:0 0 0 1px rgba(255,255,255,.3)}
.g-scale{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12px;color:var(--map-soft)}
.g-scale>span{display:inline-flex;align-items:center;gap:5px}
.g-info{flex-basis:100%;font-size:12px;color:var(--map-muted)}

/* ---------- painel ---------- */
.panel{padding:22px}
.place{margin:10px 0 14px;font-family:var(--display);font-stretch:108%;font-weight:900;font-size:clamp(26px,2.2vw,34px);line-height:1.02;letter-spacing:-.025em}
.level-hero{position:relative;border-radius:16px;padding:18px 20px;overflow:hidden;transition:background .4s,color .4s}
.level-hero::after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.28) 50%,transparent 65%);background-size:220% 100%;animation:shine 3.8s linear infinite;pointer-events:none}
.lh-level{font-weight:700;font-size:14px;opacity:.9}
.lh-action{font-family:var(--display);font-stretch:112%;font-weight:900;font-size:30px;line-height:1.05;margin:6px 0 8px;letter-spacing:-.02em}
.level-hero p{margin:0;font-size:15px;line-height:1.45}
.kv{margin:18px 0 0;display:flex;flex-direction:column;gap:12px}
.kv dt{font-size:13px;color:var(--muted)}
.kv dd{margin:2px 0 0;font-size:15.5px;line-height:1.45}
.kv-strong{font-weight:700;font-size:17px!important}
.note{margin-top:12px;padding:12px 14px;border-radius:14px;background:var(--card-2);border:1px solid var(--line)}
.note .lvl-chip{margin-left:0;margin-top:6px}
.note-row{margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.note-row .lvl-chip{margin:0}
.note-title{margin-top:6px;font-weight:700;font-size:15px}
.checks{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:10px}
.checks li{display:flex;gap:10px;font-size:14.5px;line-height:1.45;color:var(--soft)}
.checks svg{flex:none;margin-top:2px;color:var(--ink)}
.line{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);font-size:14.5px}
.line-main{flex:1;min-width:0}
.line-end{flex:none;text-align:right}
.rio-arrow{flex:none;width:16px;text-align:center;font-weight:800}
.prev-today{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px;margin-bottom:6px}
.prev-card{padding:10px 12px;border-radius:14px;background:var(--card-2);border:1px solid var(--line);font-size:13.5px;min-width:0}
.prev-top{display:flex;justify-content:space-between;gap:6px;margin-bottom:4px;flex-wrap:wrap}
.prev-day{flex:none;width:56px}
.big-pct{font-family:var(--display);font-stretch:112%;font-weight:900;font-size:60px;line-height:.95;margin-top:12px;letter-spacing:-.04em}
.meters{margin-top:14px}
.push{margin-top:22px}
.btn-primary{position:relative;display:flex;align-items:center;justify-content:center;gap:10px;border:0;border-radius:999px;padding:14px 20px;font-weight:700;font-size:16px;cursor:pointer;color:var(--ink-fg);background:var(--ink);overflow:hidden;transition:transform .15s}
.btn-primary::after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(127,127,127,.35) 50%,transparent 65%);background-size:220% 100%;background-position:120% 0;transition:background-position .7s var(--ease)}
.btn-primary:hover::after{background-position:-100% 0}
.btn-primary:active{transform:scale(.98)}
.btn-block{width:100%;margin-top:10px}
.btn-ghost{display:inline-flex;align-items:center;justify-content:center;gap:10px;margin-top:12px;min-height:44px;padding:8px 16px;background:transparent;border:1px solid var(--line-2);border-radius:999px;font-size:14.5px;font-weight:700;cursor:pointer;transition:background .2s,border-color .2s}
.btn-ghost:hover{background:var(--hover);border-color:var(--ink)}
.btn-ghost-sm{flex:none;border:1px solid var(--line-2);font-weight:700;font-size:13px;padding:6px 12px;border-radius:999px}
.wa-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;margin-top:12px;padding:15px 20px;border-radius:999px;background:#25D366;color:#052E16;font-weight:800;font-size:16.5px;text-decoration:none;transition:transform .15s,filter .2s}
.wa-btn:hover{filter:brightness(1.05)}
.wa-btn:active{transform:scale(.98)}
.wa-btn-sm{display:inline-flex;align-items:center;gap:8px;margin-top:16px;min-height:42px;padding:8px 16px;background:#25D366;color:#052E16;border-radius:999px;font-weight:700;font-size:14px;text-decoration:none}
.wa-link{display:inline-flex;align-items:center;gap:6px;margin-top:8px;color:#16A34A;font-weight:700;font-size:13px;text-decoration:none}
:root:not([data-theme="light"]) .wa-link{color:#4ADE80}

/* ---------- anúncios (cada um com as cores da própria marca) ---------- */
.ad-label{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:8px}
.ad-label-c{text-align:center}
.ad-native{display:block;text-decoration:none;padding:18px 20px}
.ad-native .ad-label{margin:0}
.ad-native-name{display:block;margin-top:6px;font-family:var(--display);font-stretch:108%;font-weight:800;font-size:22px}
.ad-native-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px}
.ad-slot{min-width:0}
.ad-slot-sf{margin:0}
.ad-sf-mobile{display:none}
.ad-sf{position:relative;display:flex;width:100%;max-width:300px;flex-direction:column;gap:12px;padding:16px 18px;border:1px solid #1E2A44;border-radius:18px;background:radial-gradient(110% 90% at 100% 0%,rgba(167,139,250,.28),transparent 55%),radial-gradient(90% 80% at 0% 100%,rgba(34,211,238,.22),transparent 60%),#0B1220;color:#F8FAFC;text-decoration:none;overflow:hidden;transition:transform .3s var(--ease),border-color .3s}
.ad-sf:hover{transform:translateY(-3px);border-color:#334155}
.ad-sf .ad-label{margin:0;color:#94A3B8}
.ad-sf-top{display:flex;align-items:center;gap:10px}
.ad-sf-top img{flex:none;display:block;width:44px;height:44px}
.ad-sf-name{display:block;font-family:var(--display);font-stretch:108%;font-weight:800;font-size:21px;line-height:1}
.ad-sf-name span{background:linear-gradient(90deg,#22D3EE,#A78BFA);-webkit-background-clip:text;background-clip:text;color:transparent}
.ad-sf-tag{display:block;font-size:12px;color:#94A3B8;margin-top:4px}
.ad-sf-text{font-size:15px;line-height:1.4;font-weight:600;color:#E2E8F0}
.ad-sf-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;color:#94A3B8}
.ad-sf-btn{flex:none;background:linear-gradient(120deg,#22D3EE,#A78BFA);color:#0B1220;font-weight:800;font-size:13px;padding:8px 14px;border-radius:999px}
.ad-speed{display:flex;flex-direction:column;justify-content:space-between;width:100%;max-width:300px;height:250px;padding:18px 20px;border:1px solid #2A1F45;border-radius:18px;background:radial-gradient(120% 90% at 100% 0%,rgba(214,51,111,.35),transparent 55%),radial-gradient(90% 80% at 0% 100%,rgba(91,110,225,.3),transparent 60%),#0C0716;color:#F1E9F4;text-decoration:none;overflow:hidden;transition:transform .3s var(--ease)}
.ad-speed:hover{transform:translateY(-3px)}
.ad-speed-top{display:flex;align-items:center;gap:10px}
.ad-speed-top img{display:block;width:46px;height:auto}
.ad-speed-name{display:block;font-family:var(--display);font-stretch:108%;font-weight:800;font-size:21px;letter-spacing:.02em;line-height:1}
.ad-speed-name span{color:#D6336F}
.ad-speed-tag{display:block;font-size:12px;color:#B09FC0;margin-top:3px}
.ad-speed-text{font-size:16px;line-height:1.4;font-weight:700}
.ad-speed-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:#B09FC0}
.ad-speed-btn{flex:none;background:linear-gradient(120deg,#D6336F,#4A2A86 55%,#5B6EE1);color:#fff;font-weight:700;font-size:13px;padding:8px 14px;border-radius:999px}
.ad-pg-esq,.ad-pg-dir{margin-top:16px}
.ad-pgf{display:flex;flex-direction:column;width:100%;max-width:300px;border:1px solid #232329;border-radius:18px;background:radial-gradient(120% 70% at 100% 100%,rgba(43,99,255,.3),transparent 60%),#070708;color:#F2F3F5;text-decoration:none;overflow:hidden;transition:transform .3s var(--ease),border-color .3s}
.ad-pgf:hover{transform:translateY(-3px);border-color:#2B63FF}
.ad-pgf .ad-label{margin:0;padding:12px 16px 10px;color:#9A9CA6}
.ad-pgf-img{display:block;margin:0 12px;border-radius:12px;overflow:hidden;border:1px solid #232329;background:#000;aspect-ratio:600/325}
.ad-pgf-img img{display:block;width:100%;height:100%;object-fit:cover;object-position:left top;transition:transform 6s ease}
.ad-pgf:hover .ad-pgf-img img{transform:scale(1.06)}
.ad-pgf-body{display:flex;flex-direction:column;gap:8px;padding:14px 16px 16px}
.ad-pgf-brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:16px}
.ad-pgf-h{font-weight:800;font-size:17px;line-height:1.25}.ad-pgf-h span{color:#8AABFF}
.ad-pgf-s{font-size:13px;line-height:1.45;color:#9A9CA6}
.ad-pgf-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;margin-top:4px;background:#2B63FF;color:#fff;font-weight:700;font-size:14px;padding:10px 14px;border-radius:10px}
@media (max-width:1180px){.ad-pgf{max-width:none}}
@media (max-width:760px){.ad-pg-esq{display:none}}
.ad-band{padding-top:12px;padding-bottom:8px}
${require('../server/preggos').CSS}
${require('../server/anuncios-interativos').CSS}
${require('../server/mapa-tempo').LANDING.CSS}

/* ---------- seções ---------- */
.section{position:relative;padding:96px 0}
.section-alt{background:var(--bg-2);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.sec-head{max-width:720px}
.h2{margin:14px 0 0;font-family:var(--display);font-stretch:108%;font-weight:900;font-size:clamp(32px,4.2vw,52px);line-height:1;letter-spacing:-.035em}
.levels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px;margin-top:40px}
.level-card{padding:0;transition:transform .35s var(--ease),border-color .3s}
.level-card:hover{transform:translateY(-4px);border-color:var(--line-2)}
.level-top{padding:24px}
.lt-color{font-weight:700;font-size:14px;opacity:.9}
.lt-name{font-family:var(--display);font-stretch:112%;font-weight:900;font-size:32px;line-height:1.02;margin-top:6px;letter-spacing:-.02em}
.level-body{padding:20px 24px 24px}
.lb-action{margin:0 0 8px;font-weight:800;font-size:18px}
.level-body .soft{margin:0;font-size:15px;line-height:1.55}
.steps{list-style:none;margin:40px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px}
.step{padding:26px}
.step-n{font-family:var(--display);font-stretch:112%;font-weight:900;font-size:56px;line-height:1;letter-spacing:-.04em;-webkit-text-stroke:1.5px var(--ink);color:transparent;transition:color .4s}
.step:hover .step-n{color:var(--ink)}
.step h3{margin:16px 0 8px;font-size:19px;font-weight:800}
.step .soft{margin:0;font-size:15.5px;line-height:1.55}
.faq{margin-top:32px;border-radius:var(--r);border:1px solid var(--line);background:var(--card);overflow:hidden}
.faq-item{border-top:1px solid var(--line)}
.faq-item:first-child{border-top:0}
.faq-q{width:100%;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 22px;background:none;border:0;text-align:left;cursor:pointer;font-weight:700;font-size:17px;transition:background .2s}
.faq-q:hover{background:var(--hover)}
.faq-q svg{flex:none;transition:transform .3s var(--ease)}
.faq-a{margin:0;padding:0 22px 22px;font-size:15.5px;line-height:1.65;color:var(--soft);max-width:68ch;animation:word .4s ease-out both}
.reveal{opacity:0;transform:translateY(26px);filter:blur(8px);transition:opacity .9s var(--ease),transform .9s var(--ease),filter .9s var(--ease)}
.reveal.in{opacity:1;transform:none;filter:none}
.levels .reveal:nth-child(2),.steps .reveal:nth-child(2){transition-delay:.1s}
.levels .reveal:nth-child(3),.steps .reveal:nth-child(3){transition-delay:.2s}
.footer{border-top:1px solid var(--line);padding:48px 0 calc(32px + var(--safe-b))}
.footer-ufs{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:28px;padding-top:20px;border-top:1px solid var(--line);font-size:13px}.footer-ufs a{color:var(--muted);text-decoration:none}.footer-ufs a:hover{color:var(--text)}.footer-ufs .fu-t{flex-basis:100%;color:var(--soft);font-weight:700}
.footer-in{display:flex;flex-wrap:wrap;justify-content:space-between;gap:32px}
.footer-main{flex:1 1 420px;min-width:0}
.footer-main p{margin:12px 0 0;font-size:14.5px;line-height:1.6;max-width:58ch}
.emerg{color:var(--text);font-weight:600}
.footer-nav{display:flex;flex-wrap:wrap;align-content:flex-start;gap:4px 22px}
.footer-nav a{color:var(--muted);padding:10px 0;text-decoration:none;font-size:14.5px;transition:color .2s}
.footer-nav a:hover{color:var(--text)}
.footer-copy{margin-top:28px;font-size:13px;color:var(--muted)}
.fab-details{display:none}

/* ---------- telas médias ---------- */
@media (max-width:1380px){.dash{grid-template-columns:280px minmax(0,1fr) 340px}}
@media (max-width:1180px){
.dash{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.mapcard{grid-column:1/-1;order:-1;position:relative;top:auto}
.mapbox{height:clamp(480px,70vh,760px)}
}
/* ---------- celular ---------- */
@media (max-width:760px){
.ad-sf-desk{display:none}
.ad-sf-mobile{display:block}
.wrap,.wrap-wide{padding:0 12px}
.topbar{padding:8px 12px}
.nav{display:none}
.brand-name{font-size:18px}
.hero{padding-top:4px}
.dash{grid-template-columns:minmax(0,1fr);gap:14px}
.mapcard{border-radius:20px}
.mapbox{height:calc(100svh - 150px);min-height:440px;max-height:720px}
.map-search{top:10px;left:10px;width:calc(100% - 20px)}
.map-tr{top:68px;right:10px;left:10px;max-width:none;align-items:flex-start;flex-direction:row;flex-wrap:wrap}
.chip-btn{display:none}
.map-hint{display:none}
.map-br{right:10px;bottom:10px}
.result{min-height:50px}
.results{max-height:52svh}
.icon-btn{width:44px;height:44px}
.timeline{padding:10px 12px;gap:10px}
.tl-track{flex-basis:100%;order:2}
.tl-info{order:1;flex:1;justify-content:flex-end}
.chips{padding:10px 12px}
.chip{min-height:38px;padding:6px 12px;font-size:13px}
.h1{font-size:clamp(28px,8vw,36px)}
.card{padding:18px}
.panel{padding:18px}
.ad-speed,.ad-sf{max-width:none}
.section{padding:64px 0}
.faq-q{padding:18px 16px;font-size:16px}
.faq-a{padding:0 16px 18px}
.col-left{order:1}.col-right{order:0}
.fab-details{display:flex;align-items:center;justify-content:center;position:fixed;left:50%;bottom:calc(14px + var(--safe-b));transform:translate(-50%,160%);z-index:60;padding:13px 22px;border-radius:999px;font-weight:800;font-size:15px;text-decoration:none;color:var(--ink-fg);background:var(--ink);box-shadow:0 14px 40px -12px rgba(0,0,0,.55);transition:transform .45s var(--ease);white-space:nowrap}
.fab-details.show{transform:translate(-50%,0)}
}
body.calmo *,body.calmo *::before,body.calmo *::after{animation:none!important;transition:none!important}
body.calmo .reveal{opacity:1;transform:none;filter:none}
@media (prefers-reduced-motion: reduce){
*,*::before,*::after{animation:none!important;transition:none!important}
html{scroll-behavior:auto}
.reveal{opacity:1;transform:none;filter:none}
}
</style>
</head>
<body>
<div id="app"></div>
<script type="application/json" id="geo">${topo}</script>
${LIGHT ? '<script type="application/json" id="bairros-muns">' + bMunsJson + '</script>' : '<script type="application/json" id="bairros-idx">' + bIdxJson + '</script>'}
${bScripts}<script>
(function () {
${runtime}
${c}
${T}
${SHELL}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
</script>
<script>${require('../server/pwa').SCRIPT}</script>
<script>${require('../server/visitas').SCRIPT}</script>
<script>${require('../server/preggos').SCRIPT}</script>
<script>${require('../server/anuncios-interativos').SCRIPT}</script>
<script>${require('../server/mapa-tempo').LANDING.SCRIPT}</script>
<script>${require('../server/anuncios').SCRIPT}</script>
<script>${require('../server/visitas').SCRIPT_VIVO}</script>
<script>(function(){var n=0,t=0;document.addEventListener('click',function(e){var c=e.target.closest&&e.target.closest('.footer-copy');if(!c)return;var a=Date.now();if(a-t>3000)n=0;t=a;if(++n>=5){n=0;location.href='/acesso'}});document.addEventListener('keydown',function(e){if(e.ctrlKey&&e.altKey&&e.shiftKey&&(e.key==='A'||e.key==='a'||e.code==='KeyA')){e.preventDefault();location.href='/acesso'}})})();</script>
</body>
</html>
`;
// logo usada pelo estilo (url(anuncio:...)) também entra embutida, uma vez só
const htmlFinal = html.replace(/url\(anuncio:([\w.-]+\.png)\)/g, (m, f) => 'url(data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'src', 'anuncios', f)).toString('base64') + ')');
fs.writeFileSync(path.join(ROOT, LIGHT ? 'tempo-e-chuva-leve.html' : 'tempo-e-chuva.html'), htmlFinal);
console.log('ok', html.length, 'regions', ALL.join(','), '| zonas', bIndex.length, 'em', bFiles.length, 'municípios', LIGHT ? '(versão leve: servir data/zonas junto)' : '(embutidas)');
