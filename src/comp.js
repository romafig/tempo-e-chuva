class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = {
      ready: false, err: false,
      focus: { k: 'city', id: '3106200' }, cityId: '3106200',
      hover: null, q: '', searchOpen: false,
      lvOn: { 0: true, 1: true, 2: true, 3: true },
      zoomLabel: '1,0×', zoomed: false,
      t: 0, playing: false, shareMsg: '', pushMsg: '', faq: 0,
      aStatus: 'loading', aAt: 0, bairroId: null,
      reduce: !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    };
    // avisos reais do INMET (https://apiprevmet3.inmet.gov.br/avisos/ativos)
    this.API_URL = 'https://apiprevmet3.inmet.gov.br/avisos/ativos';
    // De quantos em quantos minutos buscar os avisos de novo. Padrão 5; dá para mudar pela
    // propriedade refreshMin ou pelo endereço da página (?atualizar=15). Mínimo 1 minuto.
    const qMin = typeof location !== 'undefined' && /[?&]atualizar=(\d+(?:\.\d+)?)/.exec(location.search || '');
    this.REFRESH_MS = Math.max(1, parseFloat(qMin ? qMin[1] : props && props.refreshMin) || 1) * 60 * 1000;
    // versão leve (build com --sem-zonas): as zonas de cada cidade vêm deste endereço
    this.ZONAS_URL = (props && props.zonasUrl) || 'data/zonas/';
    // contorno detalhado de cada município (data/limites/CODIGO.json, IBGE 2022 a ~30 m), baixado ao aproximar
    this.LIMITES_URL = (props && props.limitesUrl) || 'data/limites/';
    this.lInFlight = 0;
    this.BIDX_URL = (props && props.bairrosIdxUrl) || 'data/bairros-idx.json';
    // arquivos do coletor (server/coletor.js), quando a página está num site
    this.HIST_URL = (props && props.histUrl) || 'data/avisos/historico.json';
    this.ATUAL_URL = (props && props.atualUrl) || 'data/avisos/atual.json';
    this.tMin = 0; // quantas horas dá para voltar (negativo); 0 sem histórico
    // Pluviômetros do CEMADEN: chuva medida nas últimas 24 h (arquivo JSONP público, ~10 min de atraso)
    this.CEMADEN_URL = (props && props.cemadenUrl) || 'https://resources.cemaden.gov.br/dados/311_24.json';
    this.gauges = null; this.gByMun = {}; this.gAt = 0; this.gBusy = false;
    this.showGauges = true;
    this.GCOL = ['#6B7280', '#A5D8FF', '#4DABF7', '#1C7ED6', '#9C36B5']; // 0 | até 5 | até 25 | até 50 | mais de 50 mm
    // Alertas de risco do CEMADEN (deslizamento, inundação): só pelo coletor, no site
    this.CEM_ALERT_URL = (props && props.cemAlertUrl) || 'data/avisos/cemaden-alertas.json';
    this.cemAlerts = null;
    // Níveis de rio da ANA (telemetria), gravados pelo coletor (server/ana.js): só no site
    this.ANA_URL = (props && props.anaUrl) || 'data/avisos/ana-rios.json';
    this.rios = null; this.riosByMun = {}; this.riosAt = 0;
    // Previsão do INMET por município (5 dias)
    this.PREV_URL = 'https://apiprevmet3.inmet.gov.br/previsao/';
    this.prev = {};
    this.H = 72; // linha do tempo: de agora até 72 h à frente
    // projeção plana usada por municípios, bairros e polígonos dos avisos
    this.KX = 0.9659; this.LON0 = -74.1; this.LAT0 = 5.4;
    // bairros oficiais do IBGE (Censo 2022), carregados por cidade quando o zoom passa de ZB
    this.ZB = 8;
    this.ZL = 5; // a partir deste zoom os municípios da área usam o contorno detalhado
    this.ZMAX = 400; // zoom máximo (×), alto o bastante para separar bairros pequenos
    this.bIdx = null;     // código do bairro -> nome (índice leve para a busca)
    this.bMuns = null;    // Set de municípios que têm bairros
    this.bLoaded = [];    // municípios com bairros já carregados
    this.alerts = null; // null = ainda não chegou nenhuma resposta da API
    this.now = Date.now();
    this.alertTimer = 0;
    this.alertBusy = false;
    this.playTimer = 0;
    this.playOn = false;
    this.shareTimer = 0;
    // desenho em camadas: o mapa (preenchimento e divisas) fica pintado numa imagem guardada com folga nas bordas;
    // ao arrastar, ampliar ou passar o mouse só essa imagem se move, e o mapa é repintado nítido quando para
    this.base = null;      // imagem guardada e a vista em que foi pintada
    this.baseC = null;     // canvas fora da tela
    this.solo = null;      // código IBGE do estado mostrado sozinho (null = Brasil inteiro)
    this.baseVer = 0;      // muda quando níveis, filtro, bairros ou tamanho mudam
    this.baseQ = 1;        // resolução da imagem guardada (cai sozinha em aparelho lento)
    this.baseN = 0; this.fastN = 0; this.baseJust = 0;
    this.lastMove = 0;
    this.IDLE_MS = 140;    // tempo parado para repintar nítido
    this.GEO_URL = '/_blob/ef5ec15d3095b219b2534e7c6a7efdc8';
    this.ZC = 2.4;
    this.G = null;
    this.view = { s: 1, tx: 0, ty: 0 };
    this.s0 = 1;
    this.size = { w: 800, h: 600, dpr: 1 };
    this.touched = false;
    this.raf = 0;
    this.anim = null;
    this.drag = null;
    this.pointers = {};
    this.fling = null; this.vs = []; this.lastTap = null; this.gRect = null; this.gPinch = false;
    this.hoverId = null;
    this.pendingHover = undefined;
    this.zlShown = '';
    this.lvOn = [true, true, true, true];
    this.focus = { k: 'city', id: '3106200' };
    this.boundEl = null;
    this.FILL = ['#232323', '#F2C21B', '#F07A1F', '#D32F2F'];
    this.FILL_OFF = ['#111111', '#2A2610', '#2A1D10', '#2A1214'];
    this.LV = [
      { name: 'Sem aviso', short: 'Nenhum aviso do INMET agora.', action: 'Tudo calmo', bg: '#232323', fg: '#F5F5F5' },
      { name: 'Perigo Potencial', short: 'Fenômeno possível, com impacto pequeno. Acompanhe a previsão.', action: 'Fique atento', bg: '#F2C21B', fg: '#231C00' },
      { name: 'Perigo', short: 'Risco moderado de danos e transtornos. Revise seus planos.', action: 'Prepare-se', bg: '#F07A1F', fg: '#1F1000' },
      { name: 'Grande Perigo', short: 'Alto risco de danos graves. Siga as orientações da Defesa Civil.', action: 'Proteja-se agora', bg: '#D32F2F', fg: '#FFFFFF' }
    ];
    this.UF = {
      '11': ['RO', 'Rondônia'], '12': ['AC', 'Acre'], '13': ['AM', 'Amazonas'], '14': ['RR', 'Roraima'], '15': ['PA', 'Pará'],
      '16': ['AP', 'Amapá'], '17': ['TO', 'Tocantins'], '21': ['MA', 'Maranhão'], '22': ['PI', 'Piauí'], '23': ['CE', 'Ceará'],
      '24': ['RN', 'Rio Grande do Norte'], '25': ['PB', 'Paraíba'], '26': ['PE', 'Pernambuco'], '27': ['AL', 'Alagoas'], '28': ['SE', 'Sergipe'],
      '29': ['BA', 'Bahia'], '31': ['MG', 'Minas Gerais'], '32': ['ES', 'Espírito Santo'], '33': ['RJ', 'Rio de Janeiro'], '35': ['SP', 'São Paulo'],
      '41': ['PR', 'Paraná'], '42': ['SC', 'Santa Catarina'], '43': ['RS', 'Rio Grande do Sul'], '50': ['MS', 'Mato Grosso do Sul'],
      '51': ['MT', 'Mato Grosso'], '52': ['GO', 'Goiás'], '53': ['DF', 'Distrito Federal']
    };
    this.CAPS = '1100205 1200401 1302603 1400100 1501402 1600303 1721000 2111300 2211001 2304400 2408102 2507507 2611606 2704302 2800308 2927408 3106200 3205309 3304557 3550308 4106902 4205407 4314902 5002704 5103403 5208707 5300108'.split(' ');
    this.CITIES2 = '3509502 3548500 3543402 3170206 3118601 3106705 3136702 3303302 3304904 3301702 3303500 4113700 4115200 4209102 4202404 4304606 4316907 4314407 2910800 2611101 2604106 1504208 1506807 5201405 5003702 5107602 3205002 3205200 3143302 3122306 3127701 3552205 3547809 3534401 3518800 3509007 2905701 2303709 2312908 2105302 2103000 4108304 4119905 4125506 4218707 4204202 3162500 3301009 3300456 3306305'.split(' ');
    this.CALLOUTS = ['RN', 'PB', 'PE', 'AL', 'SE', 'ES', 'RJ'];
    this.setCanvas = (el) => { if (el) this.bind(el); };
  }

  componentDidMount() {
    this.mounted = true;
    this.ensureCanvas();
    this.loadGeo();
    this.loadAlerts();
    this.loadGauges();
    this.alertTimer = setInterval(() => this.loadAlerts(), this.REFRESH_MS);
    // pluviômetros: o CEMADEN atualiza a cada ~10 min e o arquivo é grande; buscar a cada 5 min basta
    this.gaugeTimer = setInterval(() => this.loadGauges(), Math.max(this.REFRESH_MS, 5 * 60 * 1000));
  }

  ensureCanvas() {
    if (this.boundEl) return;
    const el = document.querySelector('canvas[data-radar-map]');
    if (el) this.bind(el);
  }

  componentWillUnmount() {
    this.mounted = false;
    this.stopPlay();
    if (this.alertTimer) { clearInterval(this.alertTimer); this.alertTimer = 0; }
    if (this.gaugeTimer) { clearInterval(this.gaugeTimer); this.gaugeTimer = 0; }
    if (this.shareTimer) clearTimeout(this.shareTimer);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.unbind();
  }

  /* ---------- dados ---------- */

  loadGeo() {
    this.setState({ ready: false, err: false });
    fetch(this.GEO_URL)
      .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then((t) => {
        if (!this.mounted) return;
        this.ensureCanvas();
        this.build(t);
        this.initWorker();
        this.measure();
        this.setState({ ready: true, err: false });
        this.schedule();
        // índice da busca de bairros: depois que o mapa aparece, sem disputar com a primeira pintura
        const later = typeof requestIdleCallback === 'function' ? (f) => requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 1500);
        later(() => this.loadBairroIndex());
        this.applyHash();
        if (!location.hash) { let sv = null; try { sv = localStorage.getItem('tec-estado'); } catch (e) { /* sem armazenamento */ } if (sv) this.setSoloSigla(sv, false); }
        // link colado na mesma aba (só o # muda): vai até o lugar sem recarregar
        if (!this.onHash && typeof window !== 'undefined') { this.onHash = () => { if (this.G) this.applyHash(); }; window.addEventListener('hashchange', this.onHash); }
      })
      .catch(() => { if (this.mounted) this.setState({ err: true, ready: false }); });
  }

  loadAlerts() {
    if (this.alertBusy) return;
    this.alertBusy = true;
    if (this.state.aStatus === 'err') this.setState({ aStatus: 'loading' });
    const getJson = (u) => fetch(u, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
    const hosted = typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
    // No site: a coleta do servidor (feita a cada minuto e entregue pela CDN), para que milhares de visitantes
    // num temporal não batam todos no INMET. Se a coleta tiver mais de 3 min, busca direto no INMET; se o INMET
    // também falhar, mostra a coleta antiga marcada como desatualizada. No arquivo local: direto do INMET.
    const fromInmet = () => getJson(this.API_URL).then((j) => ({ j: j, src: 'inmet', at: Date.now(), fresh: true }));
    const fromCol = () => getJson(this.ATUAL_URL).then((j) => ({ j: j, src: 'coletor', at: Date.parse(j.coletadoEm) }));
    const live = hosted
      ? fromCol().then((c) => (Date.now() - c.at < 3 * 60000 ? Object.assign(c, { fresh: true }) : fromInmet().catch(() => c)), () => fromInmet())
      : fromInmet();
    // histórico do coletor (só existe no site): permite voltar no tempo
    const hist = hosted ? getJson(this.HIST_URL).catch(() => null) : Promise.resolve(null);
    // alertas de risco do CEMADEN, gravados pelo coletor (o CEMADEN não libera leitura direta pelo navegador)
    const cem = hosted ? getJson(this.CEM_ALERT_URL).catch(() => null) : Promise.resolve(null);
    const ana = hosted ? getJson(this.ANA_URL).catch(() => null) : Promise.resolve(null);
    Promise.all([live, hist, cem, ana])
      .then(([lv, h, ca, an]) => {
        this.alertBusy = false;
        if (!this.mounted) return;
        if (ca && Array.isArray(ca.alertas)) this.setCemAlerts(ca);
        if (an && Array.isArray(an.estacoes)) this.setRios(an);
        if (!lv.j || !Array.isArray(lv.j.hoje) || !Array.isArray(lv.j.futuro)) throw new Error('resposta inválida');
        const past = h && Array.isArray(h.avisos) ? h.avisos : [];
        this.alerts = this.parseAlerts({ hoje: lv.j.hoje.concat(past), futuro: lv.j.futuro });
        this.now = Date.now();
        // só volta até a primeira coleta: antes dela o histórico pode estar incompleto
        const desde = h && Date.parse(h.desde);
        this.tMin = desde ? Math.min(0, Math.max(-24, Math.ceil((desde - this.now) / 3600000))) : 0;
        const t = Math.max(this.tMin, this.state.t || 0);
        this.state.t = t;
        this.applyTime(t, true);
        this.setState({ aStatus: lv.fresh ? 'ok' : 'stale', aAt: lv.at, t: t, tMin: this.tMin });
        this.schedule();
      })
      .catch(() => {
        this.alertBusy = false;
        if (!this.mounted) return;
        // se já havia dados, eles ficam na tela marcados como desatualizados
        this.setState({ aStatus: this.alerts ? 'stale' : 'err' });
      });
  }

  /* ---------- pluviômetros do CEMADEN ---------- */

  // O arquivo do CEMADEN é JSONP (estacoes([...])) e não libera CORS; carregar como <script> funciona
  // em qualquer lugar, inclusive com o arquivo aberto do disco. É o mesmo jeito que o mapa do CEMADEN usa.
  loadGauges() {
    if (typeof document === 'undefined' || this.gBusy) return;
    this.gBusy = true;
    const s = document.createElement('script');
    let finished = false;
    const done = (ok) => {
      if (finished) return;
      finished = true;
      this.gBusy = false;
      if (s.parentNode) s.parentNode.removeChild(s);
      try { delete window.estacoes; } catch (e) { window.estacoes = undefined; }
      if (!ok && this.mounted) this.setState({ gStatus: this.gauges ? 'stale' : 'err' });
    };
    window.estacoes = (d) => {
      try { this.setGauges(d); done(true); } catch (e) { done(false); }
    };
    s.onerror = () => done(false);
    setTimeout(() => done(false), 30000);
    s.src = this.CEMADEN_URL + '?t=' + Math.floor(Date.now() / 60000);
    document.head.appendChild(s);
  }

  setGauges(d) {
    const root = Array.isArray(d) ? d[0] : d;
    if (!root || !Array.isArray(root.estacao)) throw new Error('formato inesperado');
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(root.atualizado || '');
    const at = m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : Date.now();
    const list = [], byMun = {};
    root.estacao.forEach((e) => {
      if (!e || e.status !== 0 || e.acumulado == null || typeof e.latitude !== 'number' || typeof e.longitude !== 'number') return;
      const mm = Number(e.acumulado);
      if (!isFinite(mm) || mm < 0) return;
      const g = {
        id: String(e.codestacao || e.idestacao), name: String(e.nomeestacao || '').trim(), city: String(e.cidade || ''), uf: e.uf,
        ibge: String(e.codibge || ''), mm: mm, rede: e.sigla || 'CEMADEN',
        x: (e.longitude - this.LON0) * this.KX, y: this.LAT0 - e.latitude
      };
      list.push(g);
      (byMun[g.ibge] || (byMun[g.ibge] = [])).push(g);
    });
    list.sort((a, b) => a.mm - b.mm); // os maiores por cima no desenho
    this.gauges = list; this.gByMun = byMun; this.gAt = at;
    if (this.mounted) { this.setState({ gStatus: 'ok', gAt: at }); this.schedule(); }
  }

  gColor(mm) { return mm <= 0 ? this.GCOL[0] : mm <= 5 ? this.GCOL[1] : mm <= 25 ? this.GCOL[2] : mm <= 50 ? this.GCOL[3] : this.GCOL[4]; }

  fmtMM(mm) { return (Math.round(mm * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mm'; }

  // pluviômetros dentro de um bairro/zona; sem nenhum dentro, o mais perto até 3 km
  gaugesFor(x) {
    if (!this.gauges) return { inside: [], near: null };
    if (!x.mun) return { inside: (this.gByMun[x.id] || []).slice(), near: null };
    const pool = this.gByMun[x.mun.id] || [];
    const inside = pool.filter((g) => g.x >= x.bb[0] && g.x <= x.bb[2] && g.y >= x.bb[1] && g.y <= x.bb[3] && this.inside(x.rings, g.x, g.y));
    if (inside.length) return { inside: inside, near: null };
    let near = null, best = Infinity;
    (this.gauges || []).forEach((g) => {
      const dx = (g.x - x.c[0]) / this.KX, dy = g.y - x.c[1];
      const km = Math.sqrt(dx * dx * this.KX * this.KX + dy * dy) * 111.2;
      if (km < best) { best = km; near = g; }
    });
    return { inside: [], near: best <= 3 ? { g: near, km: best } : null };
  }

  gaugeAt(x, y) {
    if (!this.gauges || !this.showGauges || this.view.s / this.s0 < this.ZC) return null;
    const v = this.view;
    let hit = null, bd = 9 * 9;
    for (let i = 0; i < this.gauges.length; i++) {
      const g = this.gauges[i], dx = g.x * v.s + v.tx - x, dy = g.y * v.s + v.ty - y, d = dx * dx + dy * dy;
      if (d <= bd && (!this.solo || this.ufOfPt(g) === this.solo)) { bd = d; hit = g; }
    }
    return hit;
  }

  /* ---------- alertas de risco do CEMADEN ---------- */

  // { coletadoEm, alertas: [{ codibge, evento, nivel, datahoracriacao, ult_atualizacao, ... }] }
  setCemAlerts(ca) {
    const NIV = { 'moderado': 1, 'alto': 2, 'muito alto': 3 };
    const by = {};
    ca.alertas.forEach((a) => {
      if (!a || a.status === 0 || !a.codibge) return;
      const lv = NIV[String(a.nivel || '').toLowerCase()] || 1;
      const id = String(a.codibge);
      (by[id] || (by[id] = [])).push({ evento: String(a.evento || 'Alerta').trim(), nivel: String(a.nivel || ''), lv: lv, desde: String(a.datahoracriacao || '').slice(0, 16) });
    });
    Object.values(by).forEach((l) => l.sort((p, q) => q.lv - p.lv));
    this.cemAlerts = by;
    this.cemAt = Date.parse(ca.coletadoEm) || Date.now();
  }

  /* ---------- rios da ANA ---------- */

  setRios(an) {
    const list = [], by = {};
    an.estacoes.forEach((e) => {
      if (!e || typeof e.lat !== 'number' || typeof e.lon !== 'number' || e.nivel == null) return;
      const r = { cod: String(e.cod), name: String(e.nome || '').trim(), rio: String(e.rio || '').trim(), ibge: e.ibge ? String(e.ibge) : '', nivel: Number(e.nivel), var24: e.var24 == null ? null : Number(e.var24), quando: String(e.quando || ''), x: (e.lon - this.LON0) * this.KX, y: this.LAT0 - e.lat };
      list.push(r);
      if (r.ibge) (by[r.ibge] || (by[r.ibge] = [])).push(r);
    });
    this.rios = list; this.riosByMun = by; this.riosAt = Date.parse(an.coletadoEm) || Date.now();
  }

  fmtCm(cm) { return (Math.round(cm) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m'; }

  fmtVar(v) { return v == null ? 'sem dado de 24 h' : (v > 0 ? 'subiu ' : v < 0 ? 'desceu ' : 'estável, ') + Math.abs(Math.round(v)) + ' cm em 24 h'; }

  riverAt(x, y) {
    if (!this.rios || !this.showGauges || this.view.s / this.s0 < this.ZC) return null;
    const v = this.view;
    let hit = null, bd = 10 * 10;
    for (let i = 0; i < this.rios.length; i++) {
      const r = this.rios[i], dx = r.x * v.s + v.tx - x, dy = r.y * v.s + v.ty - y, d = dx * dx + dy * dy;
      if (d <= bd && (!this.solo || this.ufOfPt(r) === this.solo)) { bd = d; hit = r; }
    }
    return hit;
  }

  /* ---------- previsão do INMET por município ---------- */

  loadForecast(id) {
    if (typeof fetch === 'undefined') return;
    const c = this.prev[id];
    if (c && (c.busy || Date.now() - c.at < 30 * 60000)) return;
    this.prev[id] = { busy: true, at: Date.now(), days: c && c.days };
    fetch(this.PREV_URL + id, { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then((j) => { this.prev[id] = { at: Date.now(), days: this.parseForecast(j && j[id]) }; if (this.mounted) this.setState({ prevAt: Date.now() }); })
      .catch(() => { this.prev[id] = { at: Date.now() - 25 * 60000, err: true, days: c && c.days }; if (this.mounted) this.setState({ prevAt: Date.now() }); });
  }

  // { 'DD/MM/AAAA': { manha: {...}, tarde: {...}, noite: {...} } | {...} } -> lista enxuta (sem os ícones em base64)
  parseForecast(o) {
    if (!o || typeof o !== 'object') return [];
    const P = [['manha', 'Manhã'], ['tarde', 'Tarde'], ['noite', 'Noite']];
    const one = (p) => ({ resumo: String(p.resumo || '').trim(), tmax: p.temp_max, tmin: p.temp_min, umax: p.umidade_max, umin: p.umidade_min, vento: [p.int_vento, p.dir_vento].filter(Boolean).join(' ') });
    return Object.keys(o).map((date) => {
      const d = o[date] || {};
      const parts = P.filter(([k]) => d[k]).map(([k, label]) => Object.assign({ p: label }, one(d[k])));
      const base = parts.length ? d.manha || d.tarde || d.noite : d;
      return { date: date, dia: String(base.dia_semana || '').split('-')[0], parts: parts, all: parts.length ? null : one(d) };
    });
  }

  // "AAAA-MM-DD HH:MM" no horário de Brasília (UTC-3) -> milissegundos
  parseBR(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s || '');
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]);
  }

  // Todos os avisos do INMET: chuva, tempestade, granizo, vendaval, onda de calor, baixa umidade, frio, geada...
  // ícone do tipo de risco (aparece antes do nome do aviso)
  iconOf(t) { return ((t) => /granizo/i.test(t) ? '🧊' : /tempestade/i.test(t) ? '⛈️' : /chuva/i.test(t) ? '🌧️' : /calor/i.test(t) ? '🌡️' : /umidade/i.test(t) ? '🏜️' : /geada|frio|decl[ií]nio/i.test(t) ? '❄️' : /costeir|ressaca/i.test(t) ? '🌊' : /tornado/i.test(t) ? '🌪️' : /vent|vendaval|ciclone/i.test(t) ? '💨' : '⚠️')(String(t || '')); }

  parseAlerts(j) {
    const SEV = { 6: 1, 7: 2, 8: 3 };
    const SEVN = { 'Perigo Potencial': 1, 'Perigo': 2, 'Grande Perigo': 3 };
    const clean = (arr) => (Array.isArray(arr) ? arr : []).map((x) => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
    // um aviso por id_aviso: quando o INMET atualiza um aviso, a sequência mais nova substitui a antiga
    const best = {};
    ['hoje', 'futuro'].forEach((k) => (j && Array.isArray(j[k]) ? j[k] : []).forEach((a) => {
      if (!a || a.id == null) return;
      const key = String(a.id_aviso != null ? a.id_aviso : 'id' + a.id);
      if (!best[key] || (a.id_sequencia || 0) > (best[key].id_sequencia || 0)) best[key] = a;
    }));
    const seen = {};
    const out = [];
    [Object.values(best)].forEach((list) => {
      list.forEach((a) => {
        if (!a || seen[a.id] || a.encerrado) return;
        if (!String(a.descricao || '').trim()) return;
        const lv = SEV[a.id_severidade] || SEVN[a.severidade];
        if (!lv) return;
        const t0 = this.parseBR(a.inicio), t1 = this.parseBR(a.fim);
        if (!(t1 > t0)) return;
        const ids = String(a.geocodes || '').split(',').map((s) => s.trim()).filter((s) => /^\d{7}$/.test(s));
        if (!ids.length) return;
        seen[a.id] = true;
        out.push({
          id: a.id, type: String(a.descricao).trim(), ic: this.iconOf(a.descricao), sev: this.LV[lv].name, lv: lv, t0: t0, t1: t1,
          ids: ids, idSet: new Set(ids), risks: clean(a.riscos), tips: clean(a.instrucoes),
          poly: this.alertPoly(a.poligono)
        });
      });
    });
    return out;
  }

  // área do aviso (GeoJSON em texto) -> anéis na projeção do mapa; null se não der para ler
  alertPoly(txt) {
    let g;
    try { g = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { return null; }
    if (!g || !g.coordinates) return null;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null;
    if (!polys) return null;
    const rs = [];
    polys.forEach((p) => p.forEach((r) => {
      const o = new Float64Array(r.length * 2);
      r.forEach((pt, i) => { o[i * 2] = (pt[0] - this.LON0) * this.KX; o[i * 2 + 1] = this.LAT0 - pt[1]; });
      rs.push(o);
    }));
    return rs.length ? { rings: rs, bb: this.geomOf(rs).bb } : null;
  }

  /* ---------- bairros e zonas (IBGE, Censo 2022) ----------
     Cada município usa bairros oficiais (k "b"); sem eles, subdistritos (k "s") ou distritos (k "d").
     Internamente tudo se chama "bairro"; o rótulo na tela vem de kindOf(). */

  kindOf(k) {
    return k === 'd' ? { one: 'Distrito', many: 'distritos', of: 'Distrito de ' }
      : k === 's' ? { one: 'Zona', many: 'zonas', of: 'Zona de ' }
      : { one: 'Bairro', many: 'bairros', of: 'Bairro de ' };
  }

  // índice leve embutido na página: [[código, nome, tipo], ...]
  // Na versão para hospedar, a página traz só a lista de cidades com bairros (id="bairros-muns") e o índice
  // completo vem de BIDX_URL logo depois que o mapa aparece (ou quando a pessoa começa a buscar).
  bairroIndex() {
    if (this.bIdx) return this.bIdx;
    let list = [], muns = null;
    try {
      const el = typeof document !== 'undefined' && document.getElementById('bairros-idx');
      if (el) list = JSON.parse(el.textContent);
      else {
        const em = typeof document !== 'undefined' && document.getElementById('bairros-muns');
        if (em) muns = JSON.parse(em.textContent);
      }
    } catch (e) { list = []; }
    this.setBairroIndex(list);
    if (muns) { muns.forEach((id) => this.bMuns.add(String(id))); this.bIdxLazy = true; }
    return this.bIdx;
  }

  loadBairroIndex() {
    this.bairroIndex();
    if (!this.bIdxLazy || this.bIdxBusy || typeof fetch === 'undefined') return;
    this.bIdxBusy = true;
    fetch(this.BIDX_URL)
      .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then((list) => {
        const muns = this.bMuns;
        this.setBairroIndex(list);
        muns.forEach((id) => this.bMuns.add(id));
        this.bIdxLazy = false;
        if (this.state.q) this.setState({ q: this.state.q });
      })
      .catch(() => { this.bIdxBusy = false; });
  }

  setBairroIndex(list) {
    this.bIdx = {}; this.bMuns = new Set(); this.bList = [];
    list.forEach((r) => {
      const code = String(r[0]), name = String(r[1]), k = r[2] || 'b';
      this.bIdx[code] = name;
      this.bMuns.add(code.slice(0, 7));
      this.bList.push({ code: code, name: name, k: k, n: this.norm(name), mun: code.slice(0, 7) });
    });
  }

  hasBairros(id) { this.bairroIndex(); return this.bMuns.has(id); }

  // texto TopoJSON das zonas de um município: embutido na página (<script id="b-CODIGO">) ou,
  // na versão leve para hospedar, baixado de data/zonas/CODIGO.json
  bairroText(id) {
    const el = typeof document !== 'undefined' && document.getElementById('b-' + id);
    return el ? el.textContent : null;
  }

  fetchZonas(m) {
    if (m.bFetching || typeof fetch === 'undefined') return;
    m.bFetching = true;
    fetch(this.ZONAS_URL + m.id + '.json')
      .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.text(); })
      .then((txt) => { m.bText = txt; delete m.B; this.bairrosOf(m); this.schedule(); this.setState({ zonasAt: Date.now() }); })
      .catch(() => { m.bFetching = false; m.bFailAt = Date.now(); });
  }

  // contorno detalhado do município (anéis) ou null enquanto não chegou; pede ao servidor sob demanda
  limOf(m) {
    if (!m) return null;
    if (m.L) return m.L;
    if (m.L === null) return null;
    if (!m.lFetching && (!m.lFailAt || Date.now() - m.lFailAt > 30000) && this.lInFlight < 24 && typeof fetch !== 'undefined') {
      m.lFetching = true; this.lInFlight++;
      fetch(this.LIMITES_URL + m.id + '.json')
        .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then((tp) => {
          const rings = this.decodeTopo(tp), obj = tp.objects[Object.keys(tp.objects)[0]];
          let rs = [];
          obj.geometries.forEach((g) => { rs = rs.concat(rings(g)); });
          if (rs.length) { m.L = rs; m.pl = this.pathOf(rs); } else m.L = null;
          m.lSent = false;
        })
        .catch(() => { m.lFailAt = Date.now(); })
        .then(() => { m.lFetching = false; this.lInFlight--; this.baseVer++; this.schedule(); });
    }
    return null;
  }

  // municípios da área com contorno detalhado já carregado (pede os que faltam); o em foco e os maiores primeiro
  limCities(wx0, wy0, wx1, wy1) {
    const G = this.G, cand = [], out = [];
    for (let i = 0; i < G.muns.length; i++) {
      const m = G.muns[i], b = m.bb;
      if (b[2] < wx0 || b[0] > wx1 || b[3] < wy0 || b[1] > wy1) continue;
      if (this.solo && m.uf !== this.solo) continue;
      const ov = (Math.min(b[2], wx1) - Math.max(b[0], wx0)) * (Math.min(b[3], wy1) - Math.max(b[1], wy0));
      cand.push({ m: m, o: this.focus && this.focus.id === m.id ? Infinity : ov });
    }
    cand.sort((p, q) => q.o - p.o);
    for (let i = 0; i < cand.length && i < 260; i++) if (this.limOf(cand[i].m)) out.push(cand[i].m);
    return out;
  }

  bairrosOf(m) {
    if (!m) return null;
    if (m.B !== undefined) return m.B;
    if (!this.hasBairros(m.id)) { m.B = null; return null; }
    const txt = m.bText || this.bairroText(m.id);
    if (!txt) {
      // ainda não chegou: tenta baixar (de novo só depois de 30 s se falhou) e não guarda o resultado vazio
      if (!m.bFailAt || Date.now() - m.bFailAt > 30000) this.fetchZonas(m);
      return null;
    }
    m.B = null;
    try {
      const t = JSON.parse(txt);
      const rings = this.decodeTopo(t);
      const obj = t.objects[Object.keys(t.objects)[0]];
      const list = [];
      obj.geometries.forEach((g) => {
        const rs = rings(g);
        if (!rs.length || !g.properties) return;
        const gm = this.geomOf(rs);
        list.push({ id: String(g.properties.b), name: String(g.properties.n), k: g.properties.k || 'b', mun: m, rings: rs, bb: gm.bb, c: gm.c, p: this.pathOf(rs), lv: 0, al: [] });
      });
      m.B = list;
      m.bById = {};
      list.forEach((b) => { m.bById[b.id] = b; });
      this.bLoaded.push(m);
      this.levelBairros(m);
      this.baseVer++;
    } catch (e) { m.B = null; }
    return m.B;
  }

  // um bairro recebe os avisos da cidade cuja área (polígono do INMET) cobre o bairro
  levelBairros(m) {
    if (!m.B) return false;
    // quais avisos da cidade cobrem cada bairro não depende do horário: calcula uma vez por lista de avisos
    if (m.bAlFor !== this.alerts) {
      const all = this.alertIndex()[m.id] || [];
      m.B.forEach((b) => { b.alSet = new Set(all.filter((a) => this.touches(a.poly, b))); });
      m.bAlFor = this.alerts;
      m.bPaths = null;
    }
    let changed = !m.bPaths;
    m.B.forEach((b) => {
      b.al = m.al.filter((a) => b.alSet.has(a));
      const lv = b.al.length ? b.al[0].lv : 0;
      if (lv !== b.lv) changed = true;
      b.lv = lv;
    });
    if (!changed) return false;
    const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    m.B.forEach((b) => paths[b.lv].addPath(b.p));
    m.bPaths = paths;
    if (!m.bAll) { const all = new Path2D(); m.B.forEach((b) => all.addPath(b.p)); m.bAll = all; }
    return true;
  }

  touches(poly, b) {
    if (!poly) return true; // sem polígono legível, vale a lista de municípios do aviso
    const pb = poly.bb, bb = b.bb;
    if (bb[2] < pb[0] || bb[0] > pb[2] || bb[3] < pb[1] || bb[1] > pb[3]) return false;
    if (this.inside(poly.rings, b.c[0], b.c[1])) return true;
    for (let q = 0; q < b.rings.length; q++) {
      const r = b.rings[q], n = r.length / 2, step = Math.max(1, Math.floor(n / 24));
      for (let i = 0; i < n; i += step) if (this.inside(poly.rings, r[i * 2], r[i * 2 + 1])) return true;
    }
    return false;
  }

  bairroAt(m, wx, wy) {
    const B = this.bairrosOf(m);
    if (!B) return null;
    for (let i = 0; i < B.length; i++) {
      const bb = B[i].bb;
      if (wx < bb[0] || wx > bb[2] || wy < bb[1] || wy > bb[3]) continue;
      if (this.inside(B[i].rings, wx, wy)) return B[i];
    }
    return null;
  }

  focusBairro(code, zoom) {
    const G = this.G;
    const m = G && G.byId[String(code).slice(0, 7)];
    if (!m) return;
    this.soloSegue(m.uf);
    this.focus = { k: 'city', id: m.id };
    this.setState({ focus: this.focus, cityId: m.id, bairroId: String(code), q: '', searchOpen: false });
    const b = this.bairrosOf(m) && m.bById[String(code)];
    if (b) this.avisaLugar(this.LAT0 - (b.bb[1] + b.bb[3]) / 2, (b.bb[0] + b.bb[2]) / 2 / this.KX + this.LON0, b.name + ', ' + m.name);
    else this.avisaLugar(m.lat, m.lon, m.name);
    this.marca('Abriu ' + (b ? b.name + ', ' : 'bairro de ') + m.name + ' - ' + this.UF[m.uf][0]);
    if (zoom && b) {
      const w = this.size.w, h = this.size.h;
      const bw = Math.max(0.004, b.bb[2] - b.bb[0]), bh = Math.max(0.004, b.bb[3] - b.bb[1]);
      let s = Math.min((0.35 * w) / bw, (0.35 * h) / bh);
      s = Math.min(this.s0 * this.ZMAX, Math.max(this.s0 * this.ZB * 1.7, s));
      this.animateTo({ cx: (b.bb[0] + b.bb[2]) / 2, cy: (b.bb[1] + b.bb[3]) / 2, s: s });
    } else if (zoom) this.zoomToCity(m);
    this.schedule();
  }

  // partes de data no horário de Brasília
  brt(ms) {
    const d = new Date(ms - 3 * 3600000);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: d.getUTCDay() };
  }

  hhmm(ms) {
    const p = this.brt(ms), pad = (n) => String(n).padStart(2, '0');
    return pad(p.h) + ':' + pad(p.mi);
  }

  dayName(ms) {
    const a = this.brt(ms), b = this.brt(this.now);
    const diff = Math.round((Date.UTC(a.y, a.mo, a.d) - Date.UTC(b.y, b.mo, b.d)) / 86400000);
    if (diff === 0) return 'hoje';
    if (diff === 1) return 'amanhã';
    if (diff === -1) return 'ontem';
    const pad = (n) => String(n).padStart(2, '0');
    return ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][a.wd] + ' ' + pad(a.d) + '/' + pad(a.mo + 1);
  }

  fmtRange(a) {
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const d0 = this.dayName(a.t0), d1 = this.dayName(a.t1);
    return cap(d0) + ', ' + this.hhmm(a.t0) + ' até ' + (d1 === d0 ? '' : d1 + ', ') + this.hhmm(a.t1);
  }

  norm(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  /* ---------- TopoJSON -> anéis na projeção do mapa ---------- */

  // devolve uma função rings(geometria) -> [Float64Array x,y,x,y...]
  decodeTopo(t) {
    const KX = this.KX, LON0 = this.LON0, LAT0 = this.LAT0;
    const sc = t.transform.scale, tr = t.transform.translate;
    const arcs = t.arcs.map((a) => {
      let x = 0, y = 0;
      const o = new Float64Array(a.length * 2);
      for (let i = 0; i < a.length; i++) {
        x += a[i][0]; y += a[i][1];
        o[i * 2] = (x * sc[0] + tr[0] - LON0) * KX;
        o[i * 2 + 1] = LAT0 - (y * sc[1] + tr[1]);
      }
      return o;
    });
    const ring = (idx) => {
      const pts = [];
      idx.forEach((ai, j) => {
        if (ai >= 0) {
          const a = arcs[ai];
          for (let i = j ? 1 : 0; i < a.length / 2; i++) pts.push(a[i * 2], a[i * 2 + 1]);
        } else {
          const a = arcs[~ai];
          const n = a.length / 2;
          for (let i = j ? n - 2 : n - 1; i >= 0; i--) pts.push(a[i * 2], a[i * 2 + 1]);
        }
      });
      return Float64Array.from(pts);
    };
    return (g) => {
      if (!g || !g.arcs) return [];
      if (g.type === 'Polygon') return g.arcs.map(ring);
      if (g.type === 'MultiPolygon') { const r = []; g.arcs.forEach((p) => p.forEach((rr) => r.push(ring(rr)))); return r; }
      return [];
    };
  }

  // caixa, centroide (do maior anel) e área
  geomOf(rs) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, best = null, ba = -1;
      rs.forEach((r) => {
        let a = 0, cx = 0, cy = 0;
        const n = r.length / 2;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const x = r[i * 2], y = r[i * 2 + 1], xx = r[j * 2], yy = r[j * 2 + 1];
          const c = x * yy - xx * y;
          a += c; cx += (x + xx) * c; cy += (y + yy) * c;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        a /= 2;
        if (Math.abs(a) > ba && a !== 0) { ba = Math.abs(a); best = [cx / (6 * a), cy / (6 * a)]; }
      });
      if (!best) best = [(x0 + x1) / 2, (y0 + y1) / 2];
      return { bb: [x0, y0, x1, y1], c: best, area: ba };
  }

  pathOf(rs) {
    const p = new Path2D();
    rs.forEach((r) => {
      const n = r.length / 2;
      if (!n) return;
      p.moveTo(r[0], r[1]);
      for (let i = 1; i < n; i++) p.lineTo(r[i * 2], r[i * 2 + 1]);
      p.closePath();
    });
    return p;
  }

  build(t) {
    const KX = this.KX, LON0 = this.LON0, LAT0 = this.LAT0;
    const rings = this.decodeTopo(t);
    const geom = (rs) => this.geomOf(rs);
    const pathOf = (rs) => this.pathOf(rs);

    const muns = [];
    const byId = {};
    t.objects.mun.geometries.forEach((g) => {
      const rs = rings(g);
      if (!rs.length) return;
      const gm = geom(rs);
      const m = { id: g.properties.id, name: g.properties.name, uf: g.properties.uf, rings: rs, bb: gm.bb, c: gm.c };
      m.n = this.norm(m.name);
      m.lon = m.c[0] / KX + LON0; m.lat = LAT0 - m.c[1];
      m.lv = 0; m.al = [];
      m.p = pathOf(rs);
      muns.push(m);
      byId[m.id] = m;
    });

    const allPath = new Path2D();
    const allByUF = {}, munsByUF = {};
    let bb = [1e9, 1e9, -1e9, -1e9];
    muns.forEach((m) => {
      allPath.addPath(m.p);
      (allByUF[m.uf] || (allByUF[m.uf] = new Path2D())).addPath(m.p);
      (munsByUF[m.uf] || (munsByUF[m.uf] = [])).push(m);
      if (m.bb[0] < bb[0]) bb[0] = m.bb[0];
      if (m.bb[1] < bb[1]) bb[1] = m.bb[1];
      if (m.bb[2] > bb[2]) bb[2] = m.bb[2];
      if (m.bb[3] > bb[3]) bb[3] = m.bb[3];
    });

    const statePath = new Path2D();
    const ufPaths = {}, ufBB = {}, ufC = {}, ufRings = {};
    t.objects.estados.geometries.forEach((g) => {
      const rs = rings(g);
      const gm = geom(rs);
      const uf = g.properties.uf;
      const p = pathOf(rs);
      ufPaths[uf] = p; ufBB[uf] = gm.bb; ufC[uf] = gm.c; ufRings[uf] = rs;
      statePath.addPath(p);
    });
    // ajustes finos de posição do rótulo (DF fica no centro do quadrilátero)
    const cityOf = (ids) => ids.map((id) => byId[id]).filter(Boolean);
    const caps = cityOf(this.CAPS), cities2 = cityOf(this.CITIES2);
    caps.concat(cities2).forEach((m) => { m.major = true; });
    muns.forEach((m, i) => { m.i = i; });
    this.G = { muns, byId, lvByUF: null, allPath, allByUF, munsByUF, ufRings, statePath, ufPaths, ufBB, ufC, stats: null, bb, caps: caps, cities2: cities2 };
    this.s0 = 1;
    this.applyTime(this.state.t || 0, true);
  }

  /* ---------- tempo: recalcula o nível de cada município ---------- */

  // t em horas, de 0 (agora) até this.H (à frente). Nível = maior aviso do INMET valendo naquele horário.
  applyTime(t, force) {
    const G = this.G;
    if (!G) return;
    const T = this.now + t * 3600000;
    const idx = this.alertIndex();
    if (this.lvFor !== this.alerts) { this.lvFor = this.alerts; force = true; }
    const stats = { tot: G.muns.length, c: [0, 0, 0, 0], uf: {} };
    const dirty = {};
    G.muns.forEach((m) => {
      const all = idx[m.id];
      const list = all ? all.filter((a) => a.t0 <= T && T < a.t1) : [];
      m.al = list;
      const lv = list.length ? list[0].lv : 0;
      if (lv !== m.lv) dirty[m.uf] = true;
      m.lv = lv;
      stats.c[lv]++;
      const u = stats.uf[m.uf] || (stats.uf[m.uf] = { tot: 0, c: [0, 0, 0, 0] });
      u.tot++; u.c[lv]++;
    });
    G.stats = stats;
    let changed = false;
    this.bLoaded.forEach((m) => { if (this.levelBairros(m)) changed = true; });
    // refaz só os estados em que algum município mudou de nível
    if (force || !G.lvByUF) { G.lvByUF = {}; Object.keys(G.munsByUF).forEach((uf) => { dirty[uf] = true; }); }
    Object.keys(dirty).forEach((uf) => {
      const ps = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
      G.munsByUF[uf].forEach((m) => ps[m.lv].addPath(m.p));
      G.lvByUF[uf] = ps;
      changed = true;
    });
    if (changed) this.baseVer++;
  }

  // avisos de cada município (todos os horários), em ordem de nível; refeito só quando chega uma lista nova
  alertIndex() {
    if (this.alIdx && this.alIdxFor === this.alerts) return this.alIdx;
    const idx = {};
    (this.alerts || []).forEach((a) => a.ids.forEach((id) => { (idx[id] || (idx[id] = [])).push(a); }));
    Object.keys(idx).forEach((id) => idx[id].sort((x, y) => y.lv - x.lv || x.t0 - y.t0));
    this.alIdx = idx; this.alIdxFor = this.alerts;
    return idx;
  }

  setTime(t, keepPlay) {
    t = Math.max(this.tMin, Math.min(this.H, t));
    if (!keepPlay) this.stopPlay();
    this.applyTime(t);
    this.setState({ t: t });
    this.schedule();
  }

  // barra da linha do tempo: junta os movimentos do dedo/mouse num recálculo por quadro
  setTimeSoon(t) {
    this.tWant = t;
    if (this.tRaf) return;
    this.tRaf = requestAnimationFrame(() => { this.tRaf = 0; this.setTime(this.tWant); });
  }

  startPlay() {
    if (!this.G) return;
    if (this.state.t > this.H - 0.05) this.setTime(this.tMin, true);
    this.stopPlay();
    this.playOn = true;
    this.setState({ playing: true });
    const reduce = this.state.reduce;
    const step = reduce ? 3 : 1, gap = reduce ? 700 : 120;
    const next = () => { this.playTimer = setTimeout(go, gap); };
    const go = () => {
      this.playTimer = 0;
      if (!this.playOn) return;
      const t = Math.min(this.H, this.state.t + step);
      this.setTime(t, true);
      if (t >= this.H) { this.stopPlay(); return; }
      // espera o mapa novo aparecer antes do próximo passo: em aparelho lento a animação desacelera em vez de travar
      if (typeof document !== 'undefined' && typeof requestAnimationFrame === 'function') {
        const want = this.baseVer, t0 = Date.now();
        const wait = () => { if (!this.wkReady || (this.base && this.base.ver >= want) || Date.now() - t0 > 1500) requestAnimationFrame(next); else requestAnimationFrame(wait); };
        requestAnimationFrame(wait);
      } else next();
    };
    next();
  }

  stopPlay() {
    this.playOn = false;
    if (this.playTimer) { clearTimeout(this.playTimer); this.playTimer = 0; }
    if (this.state && this.state.playing) this.setState({ playing: false });
  }

  /* ---------- link compartilhado (#c=código IBGE ou #e=UF) ---------- */

  applyHash() {
    const h = (typeof location !== 'undefined' && location.hash) || '';
    const mc = /^#c=(\d{7})$/.exec(h), me = /^#e=([A-Za-z]{2})$/.exec(h), mb = /^#b=(\d{9,})$/.exec(h), ms = /^#s=([A-Za-z]{2})$/.exec(h);
    if (ms) { this.setSoloSigla(ms[1], true); return; }
    if (mb && this.G.byId[mb[1].slice(0, 7)]) this.focusBairro(mb[1], true);
    else if (mc && this.G.byId[mc[1]]) this.focusCity(mc[1], true);
    else if (me) {
      const code = Object.keys(this.UF).find((k) => this.UF[k][0] === me[1].toUpperCase());
      if (code) this.focusUF(code);
    }
  }

  // no site (http/https): link curto para a página do lugar (/c/CODIGO, /b/CODIGO); no arquivo local: null
  siteBase() {
    return typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? location.origin : null;
  }

  // site no ar (domínio público, não localhost/rede local)? Só aí os links curtos valem para outras pessoas
  publicBase() {
    const o = this.siteBase();
    if (!o) return null;
    const h = location.hostname;
    if (/^(localhost|127\.|0\.0\.0\.0|\[?::1\]?$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || /\.(localhost|local|test)$/.test(h)) return null;
    return o;
  }

  // link do lugar: no ar, a página curta (/c/, /b/); local, null (quem chama usa o link do mapa com #)
  linkOf(f) {
    const o = this.publicBase();
    if (!o || !f) return null;
    if (f.k === 'br') return o + '/';
    if (f.k === 'uf') return o + '/chuva/' + this.UF[f.id][0].toLowerCase();
    const bid = this.state.bairroId;
    if (bid && bid.slice(0, 7) === f.id) return o + '/b/' + bid;
    return o + '/c/' + f.id;
  }

  // texto para o WhatsApp: lugar, aviso, período, o que fazer e o link
  waLink(lugar, a, link) {
    const L = this.LV;
    let txt;
    if (a) txt = '⚠️ Aviso do INMET para ' + lugar + ': ' + a.ic + ' ' + a.type + ' (' + L[a.lv].name + ').\n' + this.fmtRange(a) + ' (horário de Brasília).\n' + L[a.lv].action + ': ' + L[a.lv].short;
    else txt = 'Avisos do INMET para ' + lugar + ': nenhum aviso agora.';
    if (link) txt += '\n\nVeja no Tempo e Chuva: ' + link;
    return 'https://wa.me/?text=' + encodeURIComponent(txt);
  }

  /* ---------- notificações push (só no site) ---------- */

  pushOK() {
    return !!this.siteBase() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
  }

  pushList() {
    try { return JSON.parse(localStorage.getItem('rc-push') || '[]'); } catch (e) { return []; }
  }

  async pushToggle(lugar, nome) {
    const msg = (t) => this.setState({ pushMsg: t });
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      const on = this.pushList();
      let sub = await reg.pushManager.getSubscription();
      if (on.includes(lugar)) {
        if (sub) await fetch('/api/push/cancelar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint, lugar: lugar }) });
        try { localStorage.setItem('rc-push', JSON.stringify(on.filter((x) => x !== lugar))); } catch (e) { /* ignore */ }
        return msg('Alerta desligado para ' + nome + '.');
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return msg('As notificações estão bloqueadas no navegador. Libere nas configurações do site para receber alertas.');
      if (!sub) {
        const k = await fetch('/api/push/chave').then((r) => r.json());
        const b = atob(k.chave.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((k.chave.length + 3) % 4));
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(b, (ch) => ch.charCodeAt(0)) });
      }
      const r = await fetch('/api/push/inscrever', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inscricao: sub.toJSON(), lugar: lugar }) });
      if (!r.ok) throw new Error('http ' + r.status);
      try { localStorage.setItem('rc-push', JSON.stringify(on.concat([lugar]))); } catch (e) { /* ignore */ }
      msg('Pronto! Avisamos neste aparelho quando o INMET publicar aviso de Perigo ou Grande Perigo (chuva, temporal, granizo, calor, vento ou frio) para ' + nome + '.');
    } catch (e) {
      msg('Não foi possível ativar o alerta agora. Tente de novo mais tarde.');
    }
  }

  share() {
    const f = this.focus, G = this.G;
    if (!G) return;
    let title, hash;
    if (f.k === 'br') { title = 'Avisos do tempo no Brasil'; hash = ''; }
    else if (f.k === 'uf') { title = 'Avisos do tempo em ' + this.UF[f.id][1]; hash = '#e=' + this.UF[f.id][0]; }
    else {
      const m = G.byId[f.id], bid = this.state.bairroId;
      const bz = bid && bid.slice(0, 7) === m.id && m.bById ? m.bById[bid] : null;
      if (bz) { title = 'Avisos do tempo em ' + bz.name + ', ' + m.name + ' - ' + this.UF[m.uf][0]; hash = '#b=' + bz.id; }
      else { title = 'Avisos do tempo em ' + m.name + ', ' + this.UF[m.uf][0]; hash = '#c=' + m.id; }
    }
    const base = typeof location !== 'undefined' ? location.href.split('#')[0] : '';
    const url = this.linkOf(f) || base + hash;
    const done = (msg) => {
      this.setState({ shareMsg: msg });
      if (this.shareTimer) clearTimeout(this.shareTimer);
      this.shareTimer = setTimeout(() => this.setState({ shareMsg: '' }), 2500);
    };
    const copy = () => {
      const fallback = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          done(ok ? 'Link copiado!' : 'Não foi possível copiar');
        } catch (err) { done('Não foi possível copiar'); }
      };
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => done('Link copiado!'), fallback);
      } else fallback();
    };
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({ title: title + ' · Tempo e Chuva', text: title, url: url }).catch((err) => { if (!err || err.name !== 'AbortError') copy(); });
    } else copy();
  }

  /* ---------- geometria da vista ---------- */

  fitView(bb, pad, padR, padL) {
    const w = this.size.w, h = this.size.h;
    const pl = padL == null ? pad : padL;
    const aw = Math.max(40, w - pl - (padR == null ? pad : padR)), ah = Math.max(40, h - 2 * pad);
    const bw = bb[2] - bb[0], bh = bb[3] - bb[1];
    const s = Math.min(aw / bw, ah / bh);
    return { s: s, tx: pl + (aw - bw * s) / 2 - bb[0] * s, ty: pad + (ah - bh * s) / 2 - bb[1] * s };
  }

  basePad() {
    const w = this.size.w;
    return { pad: Math.max(20, Math.min(w, this.size.h) * 0.05), padR: w >= 760 ? 96 : 20 };
  }

  measure() {
    const el = this.canvas;
    if (!el || !el.parentElement) return;
    const p = el.parentElement;
    const w = Math.max(200, p.clientWidth), h = Math.max(200, p.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    this.size = { w: w, h: h, dpr: dpr };
    this.baseVer++;
    if (this.G) {
      const bp = this.basePad();
      const f = this.fitView(this.G.bb, bp.pad, bp.padR, bp.padR);
      this.s0 = f.s;
      // com um estado escolhido, a tela nova enquadra o estado (não o Brasil)
      if (this.solo && this.G.ufBB[this.solo] && (!this.touched || (this.focus && this.focus.k === 'uf'))) {
        const ub = this.G.ufBB[this.solo], pad = 48;
        const s = Math.min((w - 2 * pad) / (ub[2] - ub[0]), (h - 2 * pad) / (ub[3] - ub[1]));
        this.anim = null;
        this.view = { s: s, tx: w / 2 - ((ub[0] + ub[2]) / 2) * s, ty: h / 2 - ((ub[1] + ub[3]) / 2) * s };
      } else if (!this.touched) this.view = f;
    }
    this.schedule();
  }

  clampView() {
    const v = this.view, G = this.G;
    if (!G) return;
    const w = this.size.w, h = this.size.h, m = 80;
    const bb = (this.solo && G.ufBB[this.solo]) || G.bb;
    const x0 = bb[0] * v.s + v.tx, x1 = bb[2] * v.s + v.tx;
    const y0 = bb[1] * v.s + v.ty, y1 = bb[3] * v.s + v.ty;
    if (x1 < m) v.tx += m - x1;
    if (x0 > w - m) v.tx -= x0 - (w - m);
    if (y1 < m) v.ty += m - y1;
    if (y0 > h - m) v.ty -= y0 - (h - m);
  }

  zoomAt(x, y, f) {
    const v = this.view;
    const s2 = Math.min(this.s0 * this.ZMAX, Math.max(this.s0 * 0.9, v.s * f));
    const wx = (x - v.tx) / v.s, wy = (y - v.ty) / v.s;
    v.tx = x - wx * s2; v.ty = y - wy * s2; v.s = s2;
    this.touched = true;
    this.lastMove = performance.now();
    this.clampView();
    this.schedule();
  }

  animateTo(t) {
    this.touched = true;
    const w = this.size.w, h = this.size.h, v = this.view;
    const s1 = Math.min(this.s0 * this.ZMAX, Math.max(this.s0 * 0.9, t.s));
    const reduce = this.state.reduce;
    if (reduce) {
      this.view = { s: s1, tx: w / 2 - t.cx * s1, ty: h / 2 - t.cy * s1 };
      this.clampView();
      this.schedule();
      return;
    }
    this.fling = null;
    // caminho de câmera suave (van Wijk e Nuij): para lugares longe, afasta um pouco, desliza e aproxima
    const path = this.zoomPath([(w / 2 - v.tx) / v.s, (h / 2 - v.ty) / v.s, w / v.s], [t.cx, t.cy, w / s1]);
    const dur = Math.max(360, Math.min(950, path.S * 330));
    this.anim = { path: path, t0: performance.now(), dur: dur };
    this.schedule();
  }

  // interpolação de zoom e deslocamento (centro x, y e largura visível); devolve a função e o "comprimento" S do caminho
  zoomPath(p0, p1) {
    const rho = Math.SQRT2, rho2 = 2, rho4 = 4;
    const ux0 = p0[0], uy0 = p0[1], w0 = p0[2], ux1 = p1[0], uy1 = p1[1], w1 = p1[2];
    const dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy;
    let f, S;
    if (d2 < 1e-12 || !isFinite(d2)) {
      S = Math.abs(Math.log(w1 / w0)) / rho;
      const L = Math.log(w1 / w0);
      f = (t) => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(L * t)];
    } else {
      const d1 = Math.sqrt(d2);
      const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1);
      const b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
      const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
      S = (r1 - r0) / rho;
      const ch0 = Math.cosh(r0), sh0 = Math.sinh(r0);
      f = (t) => {
        const s = t * S, u = (w0 / (rho2 * d1)) * (ch0 * Math.tanh(rho * s + r0) - sh0);
        return [ux0 + u * dx, uy0 + u * dy, (w0 * ch0) / Math.cosh(rho * s + r0)];
      };
    }
    f.S = isFinite(S) ? Math.abs(S) : 1;
    return f;
  }

  // escala em que o estado inteiro cabe na tela
  ufFitScale(uf) {
    const bb = this.G && this.G.ufBB[uf];
    if (!bb) return 0;
    const w = this.size.w, h = this.size.h, pad = 48;
    return Math.min((w - 2 * pad) / (bb[2] - bb[0]), (h - 2 * pad) / (bb[3] - bb[1]));
  }

  // afastou além do estado em foco: volta ao mapa do Brasil inteiro
  checkZoomOut(s) {
    const f = this.focus, G = this.G;
    if (!G || !f || f.k === 'br') return false;
    const uf = f.k === 'uf' ? f.id : (G.byId[f.id] || {}).uf;
    const lim = Math.max(this.s0 * 1.05, this.ufFitScale(uf) * 0.75);
    if (s >= lim) return false;
    if (this.solo) { this.focusUF(this.solo); return true; }
    this.focusBR();
    return true;
  }

  zoomBy(f) {
    if (f < 1 && this.checkZoomOut(this.view.s * f)) return;
    const w = this.size.w, h = this.size.h, v = this.view;
    this.animateTo({ cx: (w / 2 - v.tx) / v.s, cy: (h / 2 - v.ty) / v.s, s: v.s * f });
  }

  resetView() {
    if (this.solo && this.G) { this.zoomToUF(this.solo); this.touched = false; return; }
    const bp = this.basePad();
    const f = this.fitView(this.G.bb, bp.pad, bp.padR, bp.padR);
    const w = this.size.w, h = this.size.h;
    this.animateTo({ cx: (w / 2 - f.tx) / f.s, cy: (h / 2 - f.ty) / f.s, s: f.s });
    if (this.anim) this.anim.reset = true;
    this.touched = false;
  }

  zoomToUF(uf) {
    const bb = this.G.ufBB[uf];
    if (!bb) return;
    const w = this.size.w, h = this.size.h, pad = 48;
    const s = Math.min((w - 2 * pad) / (bb[2] - bb[0]), (h - 2 * pad) / (bb[3] - bb[1]));
    this.animateTo({ cx: (bb[0] + bb[2]) / 2, cy: (bb[1] + bb[3]) / 2, s: s });
  }

  zoomToCity(m) {
    const w = this.size.w, h = this.size.h;
    // cidade com bairros/zonas: enquadra a área dos bairros (não o município inteiro, que pode ter zona rural enorme)
    // e garante zoom suficiente para os bairros aparecerem
    const B = this.hasBairros(m.id) ? this.bairrosOf(m) : null;
    let bb = m.bb, minK = 6, frac = 0.5;
    if (B && B.length) {
      bb = [1e9, 1e9, -1e9, -1e9];
      B.forEach((b) => { bb[0] = Math.min(bb[0], b.bb[0]); bb[1] = Math.min(bb[1], b.bb[1]); bb[2] = Math.max(bb[2], b.bb[2]); bb[3] = Math.max(bb[3], b.bb[3]); });
      minK = this.ZB * 1.15; frac = 0.85;
    }
    const bw = Math.max(0.005, bb[2] - bb[0]), bh = Math.max(0.005, bb[3] - bb[1]);
    let s = Math.min((frac * w) / bw, (frac * h) / bh);
    s = Math.min(this.s0 * this.ZMAX * 0.5, Math.max(this.s0 * minK, s));
    this.animateTo({ cx: (bb[0] + bb[2]) / 2, cy: (bb[1] + bb[3]) / 2, s: s });
  }

  /* ---------- foco ---------- */

  focusCity(id, zoom) {
    if (this.G && this.G.byId[id]) this.soloSegue(this.G.byId[id].uf);
    this.focus = { k: 'city', id: id };
    this.setState({ focus: this.focus, cityId: id, bairroId: null, q: '', searchOpen: false, pushMsg: '' });
    if (this.G && this.G.byId[id]) this.avisaLugar(this.G.byId[id].lat, this.G.byId[id].lon, this.G.byId[id].name + ' - ' + this.UF[this.G.byId[id].uf][0]);
    if (this.G && this.G.byId[id]) this.marca('Abriu ' + this.G.byId[id].name + ' - ' + this.UF[this.G.byId[id].uf][0]);
    if (zoom && this.G && this.G.byId[id]) this.zoomToCity(this.G.byId[id]);
    this.schedule();
  }

  sumScope(f) {
    const G = this.G, st = G.stats;
    if (f && f.k === 'uf' && st.uf[f.id]) return { place: this.UF[f.id][1], many: 'municípios', tot: st.uf[f.id].tot, c: st.uf[f.id].c };
    if (f && f.k === 'city' && G.byId[f.id]) {
      const m = G.byId[f.id];
      if (this.hasBairros(m.id) && this.bairrosOf(m) && m.B.length) {
        const c = [0, 0, 0, 0];
        m.B.forEach((b) => { c[b.lv || 0]++; });
        return { place: m.name, many: this.kindOf(m.B[0].k).many, tot: m.B.length, c: c };
      }
      const u = st.uf[m.uf];
      if (u) return { place: this.UF[m.uf][1], many: 'municípios', tot: u.tot, c: u.c };
    }
    return { place: 'Brasil', many: 'municípios', tot: st.tot, c: st.c };
  }

  /* ---------- só um estado ---------- */

  // sigla ("MG") -> código IBGE ("31")
  ufCode(sig) { const s = String(sig || '').toUpperCase(); return Object.keys(this.UF).find((k) => this.UF[k][0] === s) || null; }
  ufOk(code) { return !this.solo || code === this.solo; }
  // estado de um ponto do mapa (pluviômetro, rio): pelo código IBGE quando há, senão pela divisa
  ufOfPt(o) {
    if (o.ufc !== undefined) return o.ufc;
    let u = o.ibge ? String(o.ibge).slice(0, 2) : '';
    if (!this.UF[u] && this.G) {
      u = '';
      for (const k of Object.keys(this.G.ufRings)) { const b = this.G.ufBB[k]; if (b && o.x >= b[0] && o.x <= b[2] && o.y >= b[1] && o.y <= b[3] && this.inside(this.G.ufRings[k], o.x, o.y)) { u = k; break; } }
    }
    o.ufc = u;
    return u;
  }
  setSoloSigla(sig, salvar) { const code = this.ufCode(sig); if (code || !sig) this.setSolo(code, salvar); }
  // escolhe o estado (ou null para o Brasil inteiro); salvar: lembra neste aparelho para a próxima visita
  setSolo(code, salvar) {
    code = code && this.UF[code] ? code : null;
    const mudou = code !== this.solo;
    this.solo = code;
    if (mudou) { this.baseVer++; this.hoverId = null; this.hoverB = null; this.hoverG = null; this.hoverR = null; }
    if (salvar !== false) { try { if (code) localStorage.setItem('tec-estado', this.UF[code][0]); else localStorage.removeItem('tec-estado'); } catch (e) { /* sem armazenamento */ } }
    this.setState({ solo: code });
    if (mudou && salvar !== false) this.marca('Escolheu ' + (code ? 'o estado ' + this.UF[code][1] : 'o Brasil inteiro'));
    if (code) this.focusUF(code); else this.focusBR();
  }
  // conta para a central do dono o que a pessoa abriu no mapa (cidade, bairro, estado); sem dado pessoal
  marca(k) { try { if (typeof window !== 'undefined' && window.tecEv) window.tecEv(k); } catch (e) { /* ignore */ } }
  // foco em lugar de outro estado (busca, ranking) com o modo estado ligado: troca o estado mostrado
  soloSegue(code) { if (this.solo && code && code !== this.solo) { this.solo = code; this.baseVer++; try { localStorage.setItem('tec-estado', this.UF[code][0]); } catch (e) { /* ignore */ } this.setState({ solo: code }); } }

  // avisa o mapa mundi (server/mapa-tempo.js) do lugar escolhido na busca ou no mapa (fica lembrado até escolher outro)
  avisaLugar(lat, lon, nome) {
    if (typeof window === 'undefined') return;
    const d = lat == null || !isFinite(lat) || !isFinite(lon) ? null : { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, nome: String(nome || '') };
    window.tecLugar = d;
    try { if (d) localStorage.setItem('tec-lugar', JSON.stringify(d)); else localStorage.removeItem('tec-lugar'); } catch (e) { /* sem armazenamento */ }
    try { window.dispatchEvent(new CustomEvent('tec-lugar', { detail: d })); } catch (e) { /* navegador antigo */ }
  }

  focusBR() {
    if (this.solo) { this.solo = null; this.baseVer++; try { localStorage.removeItem('tec-estado'); } catch (e) { /* ignore */ } this.setState({ solo: null }); }
    this.focus = { k: 'br', id: 'BR' };
    this.hoverId = null; this.hoverB = null; this.hoverG = null; this.hoverR = null; this.pendingHover = undefined;
    this.setState({ focus: this.focus, bairroId: null, searchOpen: false, hover: null });
    if (this.G) this.resetView();
    this.schedule();
  }

  focusUF(uf) {
    this.soloSegue(uf);
    if (this.UF[uf]) this.marca('Abriu o estado ' + this.UF[uf][1]);
    this.focus = { k: 'uf', id: uf };
    this.setState({ focus: this.focus, bairroId: null, searchOpen: false });
    if (this.G) this.zoomToUF(uf);
    this.schedule();
  }

  /* ---------- hit test ---------- */

  inside(rs, x, y) {
    let c = false;
    for (let q = 0; q < rs.length; q++) {
      const r = rs[q], n = r.length / 2;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = r[i * 2], yi = r[i * 2 + 1], xj = r[j * 2], yj = r[j * 2 + 1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
    }
    return c;
  }

  pick(x, y) {
    const G = this.G;
    if (!G) return null;
    const v = this.view, wx = (x - v.tx) / v.s, wy = (y - v.ty) / v.s;
    const ms = G.muns;
    let fall = null; // contorno simplificado: só se nenhum detalhado bater
    for (let i = 0; i < ms.length; i++) {
      const b = ms[i].bb;
      if (wx < b[0] - 0.02 || wx > b[2] + 0.02 || wy < b[1] - 0.02 || wy > b[3] + 0.02) continue;
      if (this.solo && ms[i].uf !== this.solo) continue;
      if (ms[i].L) { if (this.inside(ms[i].L, wx, wy)) return ms[i]; continue; }
      if (!fall && this.inside(ms[i].rings, wx, wy)) fall = ms[i];
    }
    return fall;
  }

  /* ---------- eventos ---------- */
  // Gestos como num app de mapa: arrastar com inércia, pinça que também move, dois toques para aproximar,
  // toque com dois dedos para afastar. No celular, tocar num lugar abre um cartão no rodapé do mapa.

  bind(el) {
    if (this.boundEl === el) return;
    this.unbind();
    this.canvas = el;
    this.boundEl = el;
    const rect = () => el.getBoundingClientRect();
    // a posição do mapa na página é lida uma vez por gesto (ler a cada movimento força o navegador a recalcular a página)
    const pos = (e) => { const r = this.gRect || rect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const two = () => {
      const ids = Object.keys(this.pointers), a = this.pointers[ids[0]], b = this.pointers[ids[1]];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    };
    const startDrag = (id, p, type, moved) => {
      const t = performance.now();
      this.drag = { id: id, x0: p.x, y0: p.y, lx: p.x, ly: p.y, moved: !!moved, type: type, t0: t };
      this.vs = [{ t: t, x: p.x, y: p.y }];
    };
    this.h = {
      wheel: (e) => {
        if (!this.G) return;
        e.preventDefault();
        this.fling = null;
        const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        // durante a volta ao Brasil, novos giros para fora não interrompem a animação
        if (d > 0 && this.anim && this.anim.reset) return;
        const r = rect();
        if (d > 0 && this.checkZoomOut(this.view.s * Math.max(0.8, Math.exp(-d * 0.0018)))) return;
        this.anim = null;
        this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.min(1.25, Math.max(0.8, Math.exp(-d * 0.0018))));
        this.moveHover(e.clientX - r.left, e.clientY - r.top);
      },
      down: (e) => {
        if (!this.G) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.anim = null; this.fling = null;
        if (!Object.keys(this.pointers).length) { this.gRect = rect(); this.gPinch = false; }
        const p = pos(e);
        this.pointers[e.pointerId] = p;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        this.lastType = e.pointerType;
        this.dismissSearch();
        const n = Object.keys(this.pointers).length;
        if (n === 2) {
          const c = two();
          this.pinch = { cx: c.x, cy: c.y, d: c.d, sx: c.x, sy: c.y, sd: c.d, t0: performance.now(), moved: false };
          this.gPinch = true;
          this.drag = null;
          this.lastTap = null;
        } else if (n === 1) startDrag(e.pointerId, p, e.pointerType, false);
        // o quadro do mouse some ao apertar; o cartão aberto por um toque fica até fechar ou tocar em outro lugar
        if (!(this.state.hover && this.state.hover.dock)) { this.pendingHover = null; this.hoverId = null; }
        this.schedule();
      },
      move: (e) => {
        if (!this.G) return;
        const tracked = !!this.pointers[e.pointerId];
        let p;
        if (tracked) { p = pos(e); this.pointers[e.pointerId] = p; } else { const r = rect(); p = { x: e.clientX - r.left, y: e.clientY - r.top }; }
        const n = Object.keys(this.pointers).length;
        const P = this.pinch;
        if (P && n >= 2) {
          const c = two();
          if (!P.moved && (Math.abs(c.d - P.sd) > 8 || Math.hypot(c.x - P.sx, c.y - P.sy) > 8)) P.moved = true;
          // os dois dedos movem e ampliam ao mesmo tempo, sem tranco
          this.view.tx += c.x - P.cx; this.view.ty += c.y - P.cy;
          this.zoomAt(c.x, c.y, c.d / P.d);
          P.cx = c.x; P.cy = c.y; P.d = c.d;
          return;
        }
        const d = this.drag;
        if (d && d.id === e.pointerId) {
          if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) > (d.type === 'mouse' ? 4 : 8)) { d.moved = true; el.style.cursor = 'grabbing'; }
          if (d.moved) {
            this.view.tx += p.x - d.lx; this.view.ty += p.y - d.ly;
            d.lx = p.x; d.ly = p.y;
            this.touched = true;
            const t = performance.now();
            this.lastMove = t;
            this.vs.push({ t: t, x: p.x, y: p.y });
            while (this.vs.length > 2 && t - this.vs[0].t > 100) this.vs.shift();
            this.clampView();
            this.schedule();
          }
          return;
        }
        if (e.pointerType === 'mouse' && !n) this.moveHover(p.x, p.y);
      },
      up: (e) => {
        const had = this.pointers[e.pointerId];
        const p = had ? pos(e) : null;
        const P = this.pinch, d = this.drag;
        delete this.pointers[e.pointerId];
        const ids = Object.keys(this.pointers);
        el.style.cursor = 'grab';
        if (P) {
          if (ids.length < 2) {
            this.pinch = null;
            const quick = !P.moved && e.type === 'pointerup' && performance.now() - P.t0 < 350;
            if (quick) { this.drag = null; this.zoomBy(1 / 2); }
            // tirou um dedo: o outro continua arrastando, sem o mapa travar
            else if (ids.length === 1) startDrag(Number(ids[0]), this.pointers[ids[0]], this.lastType, true);
          }
        } else if (d && d.id === e.pointerId) {
          this.drag = null;
          if (!d.moved && e.type === 'pointerup' && p) this.tap(p.x, p.y, d.type);
          else if (d.moved) this.startFling();
        }
        if (!ids.length) {
          this.gRect = null;
          if (this.gPinch) this.settleZoom();
          this.gPinch = false;
        }
      },
      leave: (e) => {
        if (e.pointerType === 'mouse' && !this.drag && !(this.state.hover && this.state.hover.dock)) { this.hoverId = null; this.pendingHover = null; this.setState({ hover: null }); this.schedule(); }
      },
      dbl: (e) => {
        // no toque, os dois toques são tratados em tap()
        if (!this.G || this.lastType !== 'mouse') return;
        const r = rect();
        this.zoomPointBy(e.clientX - r.left, e.clientY - r.top, 2.2);
      }
    };
    el.style.cursor = 'grab';
    el.addEventListener('wheel', this.h.wheel, { passive: false });
    el.addEventListener('pointerdown', this.h.down);
    el.addEventListener('pointermove', this.h.move);
    el.addEventListener('pointerup', this.h.up);
    el.addEventListener('pointercancel', this.h.up);
    el.addEventListener('pointerleave', this.h.leave);
    el.addEventListener('dblclick', this.h.dbl);
    if (window.ResizeObserver && el.parentElement) {
      this.ro = new ResizeObserver(() => this.measure());
      this.ro.observe(el.parentElement);
    }
    this.measure();
  }

  unbind() {
    const el = this.boundEl;
    if (el && this.h) {
      el.removeEventListener('wheel', this.h.wheel);
      el.removeEventListener('pointerdown', this.h.down);
      el.removeEventListener('pointermove', this.h.move);
      el.removeEventListener('pointerup', this.h.up);
      el.removeEventListener('pointercancel', this.h.up);
      el.removeEventListener('pointerleave', this.h.leave);
      el.removeEventListener('dblclick', this.h.dbl);
    }
    if (this.ro) { this.ro.disconnect(); this.ro = null; }
    this.boundEl = null;
  }

  // soltou o dedo em movimento: o mapa continua deslizando e para devagar
  startFling() {
    if (this.state.reduce) return;
    const vs = this.vs;
    if (!vs || vs.length < 2) return;
    const a = vs[0], b = vs[vs.length - 1], now = performance.now();
    const dt = b.t - a.t;
    if (now - b.t > 70 || dt < 12) return;
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
    const sp = Math.hypot(vx, vy);
    if (sp < 0.25) return;
    if (sp > 3.5) { vx *= 3.5 / sp; vy *= 3.5 / sp; }
    this.fling = { vx: vx, vy: vy, t: now };
    this.schedule();
  }

  // depois da pinça: afastou além do Brasil (ou do estado escolhido), volta ao enquadramento
  settleZoom() {
    if (!this.G || this.pinch || Object.keys(this.pointers).length) return;
    if (this.checkZoomOut(this.view.s)) return;
    const min = this.solo ? this.ufFitScale(this.solo) : this.s0;
    if (this.view.s < min * 0.98) this.resetView();
  }

  // amplia mantendo parado o ponto tocado (dois toques, duplo clique)
  zoomPointBy(x, y, f) {
    const v = this.view;
    const s1 = Math.min(this.s0 * this.ZMAX, Math.max(this.s0 * 0.9, v.s * f));
    this.touched = true; this.fling = null;
    if (this.state.reduce) { this.anim = null; this.zoomAt(x, y, s1 / v.s); return; }
    this.anim = { pt: true, x: x, y: y, wx: (x - v.tx) / v.s, wy: (y - v.ty) / v.s, l0: Math.log(v.s), l1: Math.log(s1), t0: performance.now(), dur: 320 };
    this.schedule();
  }

  // fecha a lista da busca e o teclado ao mexer no mapa
  dismissSearch() {
    const a = typeof document !== 'undefined' ? document.activeElement : null;
    if (a && a.id === 'busca' && a.blur) a.blur();
    if (this.state.searchOpen) this.setState({ searchOpen: false });
  }

  // toque (dedo ou caneta): seleciona na hora; dois toques seguidos aproximam
  tap(x, y, type) {
    if (type === 'mouse') { this.click(x, y); return; }
    const now = performance.now(), L = this.lastTap;
    if (L && now - L.t < 320 && Math.hypot(x - L.x, y - L.y) < 40) {
      this.lastTap = null;
      // longe (país ou estado) o primeiro toque já aproxima o estado; perto, o segundo toque amplia ali
      if (!this.anim && this.view.s / this.s0 >= this.ZC) this.zoomPointBy(x, y, 2.2);
      return;
    }
    this.lastTap = { t: now, x: x, y: y };
    this.tapAt(x, y);
  }

  tapAt(x, y) {
    const rv = this.riverAt(x, y);
    const g = rv ? null : this.gaugeAt(x, y);
    if (rv || g) {
      this.hoverR = rv; this.hoverG = g; this.hoverId = null; this.hoverB = null;
      this.sheet({ gid: g ? g.id : null, rid: rv ? rv.cod : null });
      return;
    }
    const m = this.pick(x, y);
    if (!m) { this.closeSheet(); return; }
    this.hoverR = null; this.hoverG = null; this.hoverId = null; this.hoverB = null;
    const k = this.view.s / this.s0;
    const b = this.pickBairro(m, x, y);
    if (k < this.ZC) { this.focusUF(m.uf); this.sheet({ id: m.id, kind: 'uf' }); }
    else {
      if (b) this.focusBairro(b.id, false); else this.focusCity(m.id, false);
      this.sheet({ id: m.id, bid: b ? b.id : null, kind: 'city' });
    }
  }

  // cartão do lugar no rodapé do mapa (celular)
  sheet(o) { this.pendingHover = undefined; this.setState({ hover: Object.assign({ x: 0, y: 0, dock: true, id: null, bid: null, gid: null, rid: null }, o) }); this.schedule(); }
  closeSheet() {
    this.hoverG = null; this.hoverR = null; this.hoverB = null; this.hoverId = null;
    this.pendingHover = undefined;
    if (this.state.hover) this.setState({ hover: null });
    this.schedule();
  }
  // escolheu na busca: fecha o teclado e, no celular, mostra o cartão do lugar no mapa
  afterSearch(o) {
    const a = typeof document !== 'undefined' ? document.activeElement : null;
    if (a && a.id === 'busca' && a.blur && this.coarse()) a.blur();
    if (this.coarse()) { this.hoverR = null; this.hoverG = null; this.sheet(o); }
  }
  coarse() { return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches; }

  // bairro sob o ponteiro, só quando o zoom já mostra bairros
  pickBairro(m, x, y) {
    if (!m || this.view.s / this.s0 < this.ZB || !this.hasBairros(m.id)) return null;
    const v = this.view;
    return this.bairroAt(m, (x - v.tx) / v.s, (y - v.ty) / v.s);
  }

  moveHover(x, y) {
    const rv = this.riverAt(x, y);
    const g = rv ? null : this.gaugeAt(x, y);
    const m = this.pick(x, y);
    const b = g || rv ? null : this.pickBairro(m, x, y);
    this.hoverG = g; this.hoverR = rv;
    this.hoverId = m ? m.id : null;
    this.hoverB = b;
    this.pendingHover = m || g || rv ? { id: m ? m.id : null, bid: b ? b.id : null, gid: g ? g.id : null, rid: rv ? rv.cod : null, x: x, y: y } : null;
    this.schedule();
  }

  click(x, y) {
    const m = this.pick(x, y);
    if (!m) return;
    const k = this.view.s / this.s0;
    const b = this.pickBairro(m, x, y);
    if (k < this.ZC) this.focusUF(m.uf);
    else if (b) this.focusBairro(b.id, false);
    else this.focusCity(m.id, false);
  }

  /* ---------- desenho ---------- */

  schedule() {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
  }

  tick() {
    this.raf = 0;
    const now = performance.now();
    // quanto o último repinte do mapa levou até o quadro seguinte: se pesou, a próxima imagem sai em resolução menor
    if (this.baseJust && !this.wkReady) {
      const gap = now - this.baseJust;
      this.baseJust = 0;
      if (this.baseN > 2 && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
        if (gap > 110 && this.baseQ > 0.5) { this.baseQ = Math.max(0.5, this.baseQ - 0.25); this.fastN = 0; }
        else if (gap < 40 && this.baseQ < 1) { if (++this.fastN >= 3) { this.baseQ = Math.min(1, this.baseQ + 0.25); this.fastN = 0; } }
        else this.fastN = 0;
      }
    }
    let again = false;
    const a = this.anim;
    if (a) {
      this.lastMove = now;
      const p = Math.min(1, (now - a.t0) / a.dur);
      if (a.pt) {
        // zoom em volta de um ponto: o lugar tocado fica parado sob o dedo
        const e = 1 - Math.pow(1 - p, 3);
        const s = Math.exp(a.l0 + (a.l1 - a.l0) * e);
        this.view = { s: s, tx: a.x - a.wx * s, ty: a.y - a.wy * s };
        this.clampView();
      } else {
        // voos curtos (botões + e −) saem rápido; voos longos aceleram e freiam
        const e = a.dur <= 420 ? 1 - Math.pow(1 - p, 3) : (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
        const z = a.path(e), s = this.size.w / z[2];
        this.view = { s: s, tx: this.size.w / 2 - z[0] * s, ty: this.size.h / 2 - z[1] * s };
      }
      if (p >= 1) this.anim = null; else again = true;
    }
    // inércia: depois de soltar, o mapa desliza e perde velocidade aos poucos
    const fl = this.fling;
    if (fl && !a) {
      const dt = Math.min(48, Math.max(1, now - fl.t)), tau = 325, decay = Math.exp(-dt / tau);
      fl.t = now;
      const ox = this.view.tx, oy = this.view.ty;
      this.view.tx += fl.vx * tau * (1 - decay); this.view.ty += fl.vy * tau * (1 - decay);
      this.clampView();
      if (Math.abs(this.view.tx - ox) < 0.01) fl.vx = 0;
      if (Math.abs(this.view.ty - oy) < 0.01) fl.vy = 0;
      fl.vx *= decay; fl.vy *= decay;
      this.lastMove = now;
      if (Math.hypot(fl.vx, fl.vy) < 0.02) this.fling = null; else again = true;
    }
    if (this.draw()) again = true;
    const k = this.view.s / this.s0;
    const zl = k.toFixed(1).replace('.', ',') + '×';
    // o selo do zoom é texto da página: durante o gesto atualiza no máximo ~6 vezes por segundo
    const busy = !!(this.anim || this.fling || this.pinch || (this.drag && this.drag.moved));
    if (this.G && zl !== this.zlShown && (!busy || now - (this.zlAt || 0) > 160)) { this.zlShown = zl; this.zlAt = now; this.setState({ zoomLabel: zl, zoomed: k > 1.15 }); }
    if (busy && zl !== this.zlShown) again = true;
    if (this.pendingHover !== undefined) { const hv = this.pendingHover; this.pendingHover = undefined; this.setState({ hover: hv }); }
    if (again) this.schedule();
  }

  // cidades da área com bairros/zonas; a cidade em foco e as que mais ocupam a área vêm primeiro (até 60)
  bairroCities(wx0, wy0, wx1, wy1, load) {
    const G = this.G, cand = [], out = [];
    for (let i = 0; i < G.muns.length; i++) {
      const m = G.muns[i], b = m.bb;
      if (b[2] < wx0 || b[0] > wx1 || b[3] < wy0 || b[1] > wy1) continue;
      if (this.solo && m.uf !== this.solo) continue;
      if (!this.hasBairros(m.id) || (!load && !m.B)) continue;
      const ov = (Math.min(b[2], wx1) - Math.max(b[0], wx0)) * (Math.min(b[3], wy1) - Math.max(b[1], wy0));
      cand.push({ m: m, o: this.focus && this.focus.id === m.id ? Infinity : ov });
    }
    cand.sort((p, q) => q.o - p.o);
    for (let i = 0; i < cand.length && out.length < 60; i++) if (load ? this.bairrosOf(cand[i].m) : cand[i].m.B) out.push(cand[i].m);
    return out;
  }

  // pinta a camada do mapa (níveis, divisas, bairros) numa imagem fora da tela, com folga de 25% em volta
  renderBase() {
    const G = this.G, w = this.size.w, h = this.size.h, dpr = this.size.dpr;
    const bp = Math.max(0.75, dpr * this.baseQ);
    const M = Math.round(Math.max(w, h) * 0.25 * bp);
    const cw = Math.round(w * bp) + 2 * M, ch = Math.round(h * bp) + 2 * M;
    const bc = this.baseC || (this.baseC = document.createElement('canvas'));
    if (bc.width !== cw) bc.width = cw;
    if (bc.height !== ch) bc.height = ch;
    const ctx = bc.getContext('2d');
    const v = { s: this.view.s, tx: this.view.tx, ty: this.view.ty }, s = v.s, k = s / this.s0, mw = M / bp;
    const wx0 = (-mw - v.tx) / s, wy0 = (-mw - v.ty) / s, wx1 = (w + mw - v.tx) / s, wy1 = (h + mw - v.ty) / s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(bp * s, 0, 0, bp * s, bp * v.tx + M, bp * v.ty + M);
    ctx.lineJoin = 'round';
    // só os estados que aparecem na área
    const ufAll = this.solo && G.lvByUF[this.solo] ? [this.solo] : Object.keys(G.lvByUF);
    const ufs = ufAll.filter((uf) => { const b = G.ufBB[uf]; return !b || !(b[2] < wx0 || b[0] > wx1 || b[3] < wy0 || b[1] > wy1); });
    const every = !this.solo && ufs.length === ufAll.length;
    for (let l = 0; l < 4; l++) {
      ctx.fillStyle = this.lvOn[l] ? this.FILL[l] : this.FILL_OFF[l];
      for (let i = 0; i < ufs.length; i++) ctx.fill(G.lvByUF[ufs[i]][l]);
    }
    // divisas dos municípios
    ctx.lineWidth = (0.45 + 0.14 * Math.min(k, 8)) / s;
    ctx.strokeStyle = 'rgba(0, 0, 0, ' + (0.3 + Math.min(k, 6) * 0.07).toFixed(2) + ')';
    if (every) ctx.stroke(G.allPath); else ufs.forEach((uf) => { if (G.allByUF[uf]) ctx.stroke(G.allByUF[uf]); });
    // perto: contorno detalhado dos municípios da área por cima do simplificado (mesma malha do IBGE dos bairros)
    const lc = k >= this.ZL ? this.limCities(wx0, wy0, wx1, wy1) : [];
    lc.forEach((m) => { ctx.fillStyle = this.lvOn[m.lv] ? this.FILL[m.lv] : this.FILL_OFF[m.lv]; ctx.fill(m.pl, 'evenodd'); });
    // bairros das cidades na área (carregados sob demanda), recortados pelo contorno do município
    if (k >= this.ZB) {
      const fade = Math.min(1, (k - this.ZB) / 2 + 0.35);
      this.bairroCities(wx0, wy0, wx1, wy1, true).forEach((m) => {
        if (!m.bPaths) return;
        ctx.save();
        if (m.pl) ctx.clip(m.pl, 'evenodd');
        ctx.globalAlpha = fade;
        for (let l = 0; l < 4; l++) {
          ctx.fillStyle = this.lvOn[l] ? this.FILL[l] : this.FILL_OFF[l];
          ctx.fill(m.bPaths[l]);
        }
        ctx.globalAlpha = 1;
        ctx.lineWidth = 0.9 / s; ctx.strokeStyle = 'rgba(0, 0, 0, ' + (0.35 + 0.4 * fade).toFixed(2) + ')';
        ctx.stroke(m.bAll);
        ctx.restore();
        if (!m.pl) { ctx.lineWidth = 1.6 / s; ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'; ctx.stroke(m.p); }
      });
    }
    if (lc.length) {
      ctx.lineWidth = Math.max(1.2, 0.45 + 0.14 * Math.min(k, 8)) / s; ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
      lc.forEach((m) => ctx.stroke(m.pl));
    }
    // divisas dos estados: faixa escura com fio claro por cima
    const spx = 1.1 + 0.25 * Math.min(k, 6);
    const states = (fn) => { if (every) fn(G.statePath); else ufs.forEach((uf) => { if (G.ufPaths[uf]) fn(G.ufPaths[uf]); }); };
    ctx.lineWidth = (spx + 1.4) / s;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    states((p) => ctx.stroke(p));
    ctx.lineWidth = (spx * 0.5) / s;
    ctx.strokeStyle = 'rgba(235, 235, 235, 0.85)';
    states((p) => ctx.stroke(p));
    this.base = { c: bc, s: v.s, tx: v.tx, ty: v.ty, bp: bp, M: M, cw: cw, ch: ch, dw: this.canvas.width, dh: this.canvas.height, q: this.baseQ, ver: this.baseVer, at: performance.now() };
    this.baseN++;
  }


  /* ---------- desenho em processo paralelo (Web Worker) ---------- */
  // A repintura nítida do mapa (5.570 municípios, bairros e divisas) roda fora da página, num OffscreenCanvas;
  // a página só recebe a imagem pronta e nunca congela. Sem suporte, a mesma pintura é feita na página.
  initWorker() {
    if (this.wk !== undefined || !this.G) return;
    this.wk = null; this.wkReady = false; this.wkBusy = false; this.wkJob = 0;
    try {
      if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return;
      const src = '(' + this.workerMain.toString().replace(/^workerMain\s*\(\)/, 'function ()') + ')()';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const wk = new Worker(url);
      URL.revokeObjectURL(url);
      wk.onmessage = (e) => this.onWorker(e.data);
      wk.onerror = () => this.dropWorker();
      const G = this.G;
      wk.postMessage({
        type: 'geo',
        muns: G.muns.map((m) => ({ uf: m.uf, rings: m.rings })),
        states: Object.keys(G.ufPaths).map((uf) => ({ uf: uf, rings: G.ufRings[uf], bb: G.ufBB[uf] }))
      });
      this.wk = wk;
    } catch (e) { this.dropWorker(); }
  }

  dropWorker() {
    if (this.wk) { try { this.wk.terminate(); } catch (e) { /* ignore */ } }
    this.wk = null; this.wkReady = false; this.wkBusy = false;
    if (this.G) this.G.muns.forEach((m) => { m.bSent = false; m.lSent = false; });
    this.schedule();
  }

  requestBase() {
    if (!this.wkReady) return;
    if (this.wkBusy) { this.wkAgain = true; return; }
    const G = this.G, w = this.size.w, h = this.size.h, dpr = this.size.dpr;
    const bp = Math.max(0.75, dpr * this.baseQ);
    const M = Math.round(Math.max(w, h) * 0.25 * bp);
    const cw = Math.round(w * bp) + 2 * M, ch = Math.round(h * bp) + 2 * M;
    const v = { s: this.view.s, tx: this.view.tx, ty: this.view.ty }, s = v.s, k = s / this.s0, mw = M / bp;
    const levels = new Uint8Array(G.muns.length);
    for (let i = 0; i < G.muns.length; i++) levels[i] = G.muns[i].lv;
    const bc = [], lc = [];
    const wx0 = (-mw - v.tx) / s, wy0 = (-mw - v.ty) / s, wx1 = (w + mw - v.tx) / s, wy1 = (h + mw - v.ty) / s;
    if (k >= this.ZL) {
      this.limCities(wx0, wy0, wx1, wy1).forEach((m) => {
        if (!m.lSent) { this.wk.postMessage({ type: 'lim', mi: m.i, rings: m.L }); m.lSent = true; }
        lc.push(m.i);
      });
    }
    if (k >= this.ZB) {
      this.bairroCities(wx0, wy0, wx1, wy1, true).forEach((m) => {
        if (!m.B || !m.bPaths) return;
        if (!m.bSent) { this.wk.postMessage({ type: 'bairros', id: m.id, mi: m.i, rings: m.B.map((b) => b.rings) }); m.bSent = true; }
        const lv = new Uint8Array(m.B.length);
        m.B.forEach((b, i) => { lv[i] = b.lv; });
        bc.push({ id: m.id, lv: lv });
      });
    }
    const job = ++this.wkJob;
    this.wkMeta = { job: job, s: v.s, tx: v.tx, ty: v.ty, bp: bp, M: M, cw: cw, ch: ch, dw: this.canvas.width, dh: this.canvas.height, q: this.baseQ, ver: this.baseVer };
    this.wkBusy = true; this.wkAgain = false;
    this.wk.postMessage({
      type: 'render', job: job, view: v, bp: bp, M: M, cw: cw, ch: ch, w: w, h: h, k: k, ZB: this.ZB, lc: lc,
      lvOn: this.lvOn.slice(), FILL: this.FILL, FILL_OFF: this.FILL_OFF, levels: levels, bc: bc, solo: this.solo
    }, [levels.buffer]);
  }

  onWorker(d) {
    if (!d) return;
    if (d.type === 'ready') { this.wkReady = true; return; }
    if (d.type === 'fail') { this.dropWorker(); return; }
    if (d.type !== 'base') return;
    this.wkBusy = false;
    const meta = this.wkMeta;
    if (!meta || meta.job !== d.job) { if (d.bmp && d.bmp.close) d.bmp.close(); return; }
    const old = this.base;
    this.base = Object.assign({ c: d.bmp, at: performance.now() }, meta);
    if (old && old.c && old.c !== this.baseC && old.c.close) old.c.close();
    this.baseN++;
    // tempo de pintura no processo paralelo: se pesou, a próxima imagem sai em resolução menor
    if (d.ms > 160 && this.baseQ > 0.5) { this.baseQ = Math.max(0.5, this.baseQ - 0.25); this.fastN = 0; }
    else if (d.ms < 50 && this.baseQ < 1) { if (++this.fastN >= 3) { this.baseQ = Math.min(1, this.baseQ + 0.25); this.fastN = 0; } }
    this.schedule();
  }

  // código do processo paralelo (vira texto e roda num Worker; não enxerga nada da página)
  workerMain() {
    let muns = null, idxByUF = {}, allPath = null, allByUF = {}, statePath = null, ufPaths = {}, ufBB = {}, lvByUF = {}, levels = null, canvas = null;
    const cities = {}, lims = {};
    const pathOf = (rs) => {
      const p = new Path2D();
      for (let q = 0; q < rs.length; q++) {
        const r = rs[q], n = r.length / 2;
        if (!n) continue;
        p.moveTo(r[0], r[1]);
        for (let i = 1; i < n; i++) p.lineTo(r[i * 2], r[i * 2 + 1]);
        p.closePath();
      }
      return p;
    };
    self.onmessage = (e) => {
      const d = e.data;
      try {
        if (d.type === 'geo') {
          if (typeof Path2D === 'undefined' || !new OffscreenCanvas(1, 1).getContext('2d')) throw new Error('sem canvas');
          muns = d.muns.map((m) => ({ uf: m.uf, p: pathOf(m.rings) }));
          allPath = new Path2D();
          muns.forEach((m, i) => {
            allPath.addPath(m.p);
            (allByUF[m.uf] || (allByUF[m.uf] = new Path2D())).addPath(m.p);
            (idxByUF[m.uf] || (idxByUF[m.uf] = [])).push(i);
          });
          statePath = new Path2D();
          d.states.forEach((s) => { const p = pathOf(s.rings); ufPaths[s.uf] = p; ufBB[s.uf] = s.bb; statePath.addPath(p); });
          self.postMessage({ type: 'ready' });
          return;
        }
        if (d.type === 'lim') { lims[d.mi] = pathOf(d.rings); return; }
        if (d.type === 'bairros') {
          const B = d.rings.map(pathOf), all = new Path2D();
          B.forEach((p) => all.addPath(p));
          cities[d.id] = { B: B, all: all, p: muns[d.mi].p, mi: d.mi, key: '', paths: null };
          return;
        }
        if (d.type !== 'render') return;
        const t0 = performance.now();
        const L = d.levels, dirty = {};
        if (!levels) Object.keys(idxByUF).forEach((uf) => { dirty[uf] = true; });
        else for (let i = 0; i < L.length; i++) if (L[i] !== levels[i]) dirty[muns[i].uf] = true;
        levels = L;
        Object.keys(dirty).forEach((uf) => {
          const ps = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
          idxByUF[uf].forEach((i) => ps[L[i]].addPath(muns[i].p));
          lvByUF[uf] = ps;
        });
        if (!canvas) canvas = new OffscreenCanvas(d.cw, d.ch);
        if (canvas.width !== d.cw) canvas.width = d.cw;
        if (canvas.height !== d.ch) canvas.height = d.ch;
        const ctx = canvas.getContext('2d');
        const v = d.view, s = v.s, k = d.k, bp = d.bp, M = d.M, mw = M / bp;
        const wx0 = (-mw - v.tx) / s, wy0 = (-mw - v.ty) / s, wx1 = (d.w + mw - v.tx) / s, wy1 = (d.h + mw - v.ty) / s;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, d.cw, d.ch);
        ctx.setTransform(bp * s, 0, 0, bp * s, bp * v.tx + M, bp * v.ty + M);
        ctx.lineJoin = 'round';
        const ufAll = d.solo && lvByUF[d.solo] ? [d.solo] : Object.keys(lvByUF);
        const ufs = ufAll.filter((uf) => { const b = ufBB[uf]; return !b || !(b[2] < wx0 || b[0] > wx1 || b[3] < wy0 || b[1] > wy1); });
        const every = !d.solo && ufs.length === ufAll.length;
        for (let l = 0; l < 4; l++) {
          ctx.fillStyle = d.lvOn[l] ? d.FILL[l] : d.FILL_OFF[l];
          for (let i = 0; i < ufs.length; i++) ctx.fill(lvByUF[ufs[i]][l]);
        }
        ctx.lineWidth = (0.45 + 0.14 * Math.min(k, 8)) / s;
        ctx.strokeStyle = 'rgba(0, 0, 0, ' + (0.3 + Math.min(k, 6) * 0.07).toFixed(2) + ')';
        if (every) ctx.stroke(allPath); else ufs.forEach((uf) => { if (allByUF[uf]) ctx.stroke(allByUF[uf]); });
        const lc = (d.lc || []).filter((i) => lims[i]);
        lc.forEach((i) => { ctx.fillStyle = d.lvOn[L[i]] ? d.FILL[L[i]] : d.FILL_OFF[L[i]]; ctx.fill(lims[i], 'evenodd'); });
        if (k >= d.ZB) {
          const fade = Math.min(1, (k - d.ZB) / 2 + 0.35);
          d.bc.forEach((b) => {
            const cy = cities[b.id];
            if (!cy) return;
            const key = b.lv.join('');
            if (key !== cy.key) {
              const ps = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
              for (let i = 0; i < cy.B.length; i++) ps[b.lv[i] || 0].addPath(cy.B[i]);
              cy.paths = ps; cy.key = key;
            }
            const lp = lims[cy.mi];
            ctx.save();
            if (lp) ctx.clip(lp, 'evenodd');
            ctx.globalAlpha = fade;
            for (let l = 0; l < 4; l++) {
              ctx.fillStyle = d.lvOn[l] ? d.FILL[l] : d.FILL_OFF[l];
              ctx.fill(cy.paths[l]);
            }
            ctx.globalAlpha = 1;
            ctx.lineWidth = 0.9 / s; ctx.strokeStyle = 'rgba(0, 0, 0, ' + (0.35 + 0.4 * fade).toFixed(2) + ')';
            ctx.stroke(cy.all);
            ctx.restore();
            if (!lp) { ctx.lineWidth = 1.6 / s; ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'; ctx.stroke(cy.p); }
          });
        }
        if (lc.length) {
          ctx.lineWidth = Math.max(1.2, 0.45 + 0.14 * Math.min(k, 8)) / s; ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
          lc.forEach((i) => ctx.stroke(lims[i]));
        }
        const spx = 1.1 + 0.25 * Math.min(k, 6);
        const states = (fn) => { if (every) fn(statePath); else ufs.forEach((uf) => { if (ufPaths[uf]) fn(ufPaths[uf]); }); };
        ctx.lineWidth = (spx + 1.4) / s;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
        states((pp) => ctx.stroke(pp));
        ctx.lineWidth = (spx * 0.5) / s;
        ctx.strokeStyle = 'rgba(235, 235, 235, 0.85)';
        states((pp) => ctx.stroke(pp));
        const bmp = canvas.transferToImageBitmap();
        self.postMessage({ type: 'base', job: d.job, bmp: bmp, ms: performance.now() - t0 }, [bmp]);
      } catch (err) {
        self.postMessage({ type: 'fail', msg: String(err) });
      }
    };
  }

  // como a imagem guardada se encaixa na vista atual (escala e deslocamento em pixels do aparelho)
  baseXf(b) {
    const v = this.view, dpr = this.size.dpr, r = v.s / b.s, A = (dpr * v.s) / (b.bp * b.s);
    return { r: r, A: A, ex: dpr * v.tx - dpr * r * b.tx - A * b.M, ey: dpr * v.ty - dpr * r * b.ty - A * b.M };
  }

  baseFits(b) {
    const x = this.baseXf(b), c = this.canvas;
    if (x.r > 2 || x.r < 0.5) return false;
    return -x.ex / x.A >= 0 && -x.ey / x.A >= 0 && (c.width - x.ex) / x.A <= b.cw && (c.height - x.ey) / x.A <= b.ch;
  }

  // devolve true se precisa de outro quadro
  draw() {
    const c = this.canvas, G = this.G;
    if (!c || !G || !G.lvByUF) return false;
    const now = performance.now();
    const v = this.view;
    const moving = !!(this.anim || this.pinch || (this.drag && this.drag.moved)) || now - this.lastMove < this.IDLE_MS;
    let b = this.base, more = false;
    let redo = !b || b.ver !== this.baseVer || b.dw !== c.width || b.dh !== c.height || b.q !== this.baseQ;
    if (!redo && (v.s !== b.s || v.tx !== b.tx || v.ty !== b.ty)) {
      if (!moving) redo = true;
      else if (now - b.at > 250 && !this.baseFits(b)) redo = true;
    }
    if (redo) {
      if (b && this.wkReady) this.requestBase();
      else { this.renderBase(); b = this.base; this.baseJust = now; more = true; }
    }
    if (moving) { clearTimeout(this.idleT); this.idleT = setTimeout(() => this.schedule(), this.IDLE_MS + 20); }
    const ctx = c.getContext('2d');
    const w = this.size.w, h = this.size.h, dpr = this.size.dpr;
    const s = v.s, k = s / this.s0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const xf = this.baseXf(b);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = moving ? 'low' : 'high';
    ctx.setTransform(xf.A, 0, 0, xf.A, xf.ex, xf.ey);
    ctx.drawImage(b.c, 0, 0);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * v.tx, dpr * v.ty);
    ctx.lineJoin = 'round';
    // bairro escolhido e bairro sob o mouse
    if (k >= this.ZB) {
      const fb = this.state.bairroId && G.byId[this.state.bairroId.slice(0, 7)];
      const sel = fb && fb.bById && fb.bById[this.state.bairroId];
      if (sel) { ctx.lineWidth = 4 / s; ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)'; ctx.stroke(sel.p); ctx.lineWidth = 2.2 / s; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(sel.p); }
      if (this.hoverB) { ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'; ctx.fill(this.hoverB.p); ctx.lineWidth = 1.6 / s; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(this.hoverB.p); }
    }

    // destaque do foco e do passar do mouse
    const f = this.focus;
    if (f && f.k === 'uf' && G.ufPaths[f.id] && k < this.ZC) {
      ctx.lineWidth = 2.2 / s; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(G.ufPaths[f.id]);
    }
    if (f && f.k === 'city' && G.byId[f.id] && k >= this.ZC) {
      const m = G.byId[f.id];
      const mp = m.pl || m.p;
      ctx.lineWidth = 4.5 / s; ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)'; ctx.stroke(mp);
      ctx.lineWidth = 2.4 / s; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(mp);
    }
    if (this.hoverId && G.byId[this.hoverId]) {
      const hm = G.byId[this.hoverId];
      if (k >= this.ZC) {
        const hp = hm.pl || hm.p;
        if (!this.hoverB) { ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'; ctx.fill(hp, 'evenodd'); }
        ctx.lineWidth = 2 / s; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(hp);
      } else if (G.ufPaths[hm.uf]) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.13)'; ctx.fill(G.ufPaths[hm.uf]);
        ctx.lineWidth = 2.4 / s; ctx.strokeStyle = '#FFFFFF'; ctx.stroke(G.ufPaths[hm.uf]);
      }
    }

    // rótulos, pluviômetros, rios e alertas (em pixels de tela). Pintados numa camada guardada com folga nas bordas:
    // durante o gesto só essa imagem acompanha o mapa; parado, é repintada nítida.
    this.drawLabelLayer(ctx, moving);
    return more;
  }

  drawLabelLayer(ctx, moving) {
    const c = this.canvas, v = this.view, dpr = this.size.dpr, sw = this.size.w, sh = this.size.h;
    let L = this.lb;
    const r = L ? v.s / L.s : 1;
    const fits = L && L.dw === c.width && L.dh === c.height && L.ver === this.baseVer && r > 0.7 && r < 1.45 && this.lbCovers(L);
    // o que muda os rótulos parado: vista, mouse, lugar escolhido e dados novos
    const key = moving ? '' : [v.s, v.tx, v.ty, c.width, c.height, this.baseVer, this.hoverId, this.hoverG && this.hoverG.id, this.hoverR && this.hoverR.cod, this.focus && this.focus.k, this.focus && this.focus.id, this.solo, this.showGauges, this.gAt, this.gauges && this.gauges.length, this.riosAt, this.cemAt, this.bLoaded.length, this.alerts && this.alerts.length, this.state.t].join('|');
    if (!moving && L && L.key === key) { /* nada mudou: só desenha a camada guardada */ } else if (!moving || !fits) {
      const M = Math.round(Math.max(sw, sh) * 0.2);
      const W = sw + 2 * M, H = sh + 2 * M;
      const lc = this.lbC || (this.lbC = document.createElement('canvas'));
      const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
      if (lc.width !== cw) lc.width = cw;
      if (lc.height !== ch) lc.height = ch;
      const lx = lc.getContext('2d');
      lx.setTransform(1, 0, 0, 1, 0, 0);
      lx.clearRect(0, 0, cw, ch);
      this.drawLabels(lx, dpr, W, H, M);
      L = this.lb = { s: v.s, tx: v.tx, ty: v.ty, M: M, dw: c.width, dh: c.height, ver: this.baseVer, key: key };
    }
    const k = v.s / L.s;
    ctx.setTransform(k, 0, 0, k, dpr * (v.tx - k * (L.M + L.tx)), dpr * (v.ty - k * (L.M + L.ty)));
    ctx.imageSmoothingQuality = moving ? 'low' : 'high';
    ctx.drawImage(this.lbC, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // a camada guardada ainda cobre a tela inteira na vista atual?
  lbCovers(L) {
    const v = this.view, k = v.s / L.s, sw = this.size.w, sh = this.size.h;
    // canto da camada (em pixels de tela da vista atual)
    const x0 = v.tx - k * (L.M + L.tx), y0 = v.ty - k * (L.M + L.ty);
    const x1 = x0 + k * (sw + 2 * L.M), y1 = y0 + k * (sh + 2 * L.M);
    return x0 <= 0 && y0 <= 0 && x1 >= sw && y1 >= sh;
  }

  drawLabels(ctx, dpr, w, h, ox) {
    const G = this.G, v = this.view, s = v.s, k = s / this.s0, f = this.focus;
    const vx0 = (-ox - v.tx) / s, vy0 = (-ox - v.ty) / s;
    const bVis = k >= this.ZB ? this.bairroCities(vx0, vy0, vx0 + w / s, vy0 + h / s, false) : [];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textBaseline = 'middle';
    const fam = '"Public Sans", system-ui, sans-serif';
    const halo = (txt, x, y, px) => {
      ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)'; ctx.strokeText(txt, x, y);
      ctx.fillStyle = '#FFFFFF'; ctx.fillText(txt, x, y);
    };
    const sx = (x) => x * s + v.tx + ox, sy = (y) => y * s + v.ty + ox;

    // alertas de risco do CEMADEN: triângulo no centro do município
    if (this.cemAlerts) {
      Object.keys(this.cemAlerts).forEach((id) => {
        const m = G.byId[id];
        if (!m || !this.ufOk(m.uf)) return;
        const x = sx(m.c[0]), y = sy(m.c[1]);
        if (x < -10 || x > w + 10 || y < -10 || y > h + 10) return;
        const lv = this.cemAlerts[id][0].lv, r = 7 + Math.min(4, k * 0.3);
        ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.95, y + r * 0.65); ctx.lineTo(x - r * 0.95, y + r * 0.65); ctx.closePath();
        ctx.fillStyle = this.FILL[lv]; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#000000'; ctx.stroke();
        ctx.fillStyle = lv === 3 ? '#FFFFFF' : '#000000'; ctx.font = '800 ' + Math.round(r) + 'px ' + fam; ctx.textAlign = 'center';
        ctx.fillText('!', x, y + r * 0.2);
      });
      ctx.textAlign = 'left';
    }

    // estações de rio da ANA: quadrado com seta (sobe/desce em 24 h)
    if (this.rios && this.showGauges && k >= this.ZC) {
      const z = Math.min(7, 3.5 + k * 0.06), showVal = k >= this.ZB;
      ctx.font = '700 10px ' + fam;
      this.rios.forEach((r) => {
        const x = sx(r.x), y = sy(r.y);
        if (x < -8 || x > w + 8 || y < -8 || y > h + 8) return;
        if (this.solo && this.ufOfPt(r) !== this.solo) return;
        const zz = r === this.hoverR ? z + 2 : z;
        ctx.fillStyle = '#F5F5F5'; ctx.fillRect(x - zz, y - zz, zz * 2, zz * 2);
        ctx.lineWidth = 1.4; ctx.strokeStyle = '#000000'; ctx.strokeRect(x - zz, y - zz, zz * 2, zz * 2);
        ctx.beginPath();
        if (r.var24 != null && r.var24 > 5) { ctx.moveTo(x, y - zz * 0.7); ctx.lineTo(x + zz * 0.6, y + zz * 0.5); ctx.lineTo(x - zz * 0.6, y + zz * 0.5); }
        else if (r.var24 != null && r.var24 < -5) { ctx.moveTo(x, y + zz * 0.7); ctx.lineTo(x + zz * 0.6, y - zz * 0.5); ctx.lineTo(x - zz * 0.6, y - zz * 0.5); }
        else { ctx.rect(x - zz * 0.5, y - zz * 0.18, zz, zz * 0.36); }
        ctx.closePath(); ctx.fillStyle = '#000000'; ctx.fill();
        if (showVal && r.var24 != null) {
          const t = (r.var24 > 0 ? '+' : '') + Math.round(r.var24) + ' cm';
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'; ctx.strokeText(t, x + zz + 3, y);
          ctx.fillStyle = '#FFFFFF'; ctx.fillText(t, x + zz + 3, y);
        }
      });
    }

    // pluviômetros do CEMADEN (chuva medida em 24 h), a partir do zoom de cidade
    if (this.gauges && this.showGauges && k >= this.ZC) {
      const rad = Math.min(6, 2.2 + k * 0.08);
      const showVal = k >= this.ZB * 1.4;
      ctx.font = '700 10px ' + fam;
      for (let i = 0; i < this.gauges.length; i++) {
        const g = this.gauges[i], x = sx(g.x), y = sy(g.y);
        if (x < -6 || x > w + 6 || y < -6 || y > h + 6) continue;
        if (this.solo && this.ufOfPt(g) !== this.solo) continue;
        ctx.beginPath(); ctx.arc(x, y, g === this.hoverG ? rad + 2 : rad, 0, Math.PI * 2);
        ctx.fillStyle = this.gColor(g.mm); ctx.fill();
        ctx.lineWidth = 1.2; ctx.strokeStyle = '#000000'; ctx.stroke();
        if (showVal && g.mm > 0) {
          const t = String(Math.round(g.mm * 10) / 10).replace('.', ',');
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'; ctx.strokeText(t, x + rad + 3, y);
          ctx.fillStyle = '#CFE8FF'; ctx.fillText(t, x + rad + 3, y);
        }
      }
    }
    const ufInfo = (uf) => {
      const u = G.stats.uf[uf];
      let dom = 0;
      for (let l = 3; l >= 1; l--) { if (u.c[l] >= Math.max(2, u.tot * 0.04)) { dom = l; break; } }
      return { dom: dom, pct: Math.round(((u.tot - u.c[0]) / u.tot) * 100) };
    };

    if (k < 3.6 && !this.solo) {
      const alpha = Math.min(1, Math.max(0, (3.6 - k) / 1.2));
      ctx.globalAlpha = alpha;
      const callouts = [];
      // tela estreita: os estados com mais aviso escrevem primeiro; quem sobrepõe fica só com o ponto colorido
      const narrow = this.size.w < 760;
      const ufBoxes = [];
      const codes = Object.keys(this.UF);
      if (narrow) codes.sort((a, b) => { const ia = ufInfo(a), ib = ufInfo(b); return ib.dom - ia.dom || ib.pct - ia.pct; });
      codes.forEach((code) => {
        const sig = this.UF[code][0];
        const info = ufInfo(code);
        const p = G.ufC[code];
        if (!p) return;
        const x = sx(p[0]), y = sy(p[1]);
        if (x < -40 || x > w + 40 || y < -40 || y > h + 40) return;
        if (this.size.w >= 760 && k < 2.4 && this.CALLOUTS.indexOf(sig) >= 0) { callouts.push({ sig: sig, x: x, y: y, info: info }); return; }
        if (sig === 'DF' && k < 2.4) return;
        ctx.font = '700 12px ' + fam;
        ctx.textAlign = 'left';
        const label = sig + '  ' + info.pct + '%';
        const tw = ctx.measureText(label).width;
        const lx = x - tw / 2 + 5;
        let room = true;
        if (narrow) {
          const bx = [lx - 13, y - 9, lx + tw + 2, y + 9];
          room = !ufBoxes.some((q) => bx[0] < q[2] && bx[2] > q[0] && bx[1] < q[3] && bx[3] > q[1]);
          if (room) ufBoxes.push(bx);
        }
        ctx.beginPath(); ctx.arc(room ? lx - 8 : x, y, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = this.FILL[info.dom] === this.FILL[0] ? '#8A8A8A' : this.FILL[info.dom];
        ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
        if (room) halo(label, lx, y);
      });
      if (callouts.length) {
        let right = 0;
        const gb = G.bb;
        right = sx(gb[2]) + 26;
        right = Math.min(right, ox + this.size.w - 86);
        const groupA = callouts.filter((o) => ['RN', 'PB', 'PE', 'AL', 'SE'].indexOf(o.sig) >= 0)
          .sort((a, b) => ['RN', 'PB', 'PE', 'AL', 'SE'].indexOf(a.sig) - ['RN', 'PB', 'PE', 'AL', 'SE'].indexOf(b.sig));
        const groupB = callouts.filter((o) => ['ES', 'RJ'].indexOf(o.sig) >= 0)
          .sort((a, b) => ['ES', 'RJ'].indexOf(a.sig) - ['ES', 'RJ'].indexOf(b.sig));
        const place = (grp) => {
          if (!grp.length) return;
          let y0 = grp[0].y - 6;
          grp.forEach((o, i) => { o.py = y0 + i * 30; });
        };
        place(groupA); place(groupB);
        groupA.concat(groupB).forEach((o) => {
          const bx = right, by = o.py;
          ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(bx, by);
          ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(225, 225, 225, 0.5)'; ctx.stroke();
          ctx.fillStyle = '#0A0A0A';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx, by - 12, 74, 24, 8); else ctx.rect(bx, by - 12, 74, 24);
          ctx.fill();
          ctx.lineWidth = 1; ctx.strokeStyle = '#3A3A3A'; ctx.stroke();
          ctx.beginPath(); ctx.arc(bx + 12, by, 4, 0, Math.PI * 2);
          ctx.fillStyle = o.info.dom ? this.FILL[o.info.dom] : '#8A8A8A'; ctx.fill();
          ctx.font = '700 12px ' + fam; ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF';
          ctx.fillText(o.sig + ' ' + o.info.pct + '%', bx + 22, by + 0.5);
        });
      }
      ctx.globalAlpha = 1;
    }

    if (k >= 1.9 || this.solo) {
      const placed = [];
      ctx.font = '600 12px ' + fam;
      ctx.textAlign = 'left';
      const put = (m, force) => {
        if (!this.ufOk(m.uf)) return;
        const x = sx(m.c[0]), y = sy(m.c[1]);
        if (x < 6 || x > w - 6 || y < 6 || y > h - 6) return;
        const tw = m.tw12 || (m.tw12 = ctx.measureText(m.name).width);
        const box = [x - 6, y - 10, x + 12 + tw, y + 10];
        if (!force) {
          for (let i = 0; i < placed.length; i++) {
            const b = placed[i];
            if (box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]) return;
          }
        }
        placed.push(box);
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = m.lv ? this.FILL[m.lv] : '#BDBDBD'; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
        halo(m.name, x + 9, y);
      };
      if (f && f.k === 'city' && G.byId[f.id]) put(G.byId[f.id], true);
      if (this.hoverId && G.byId[this.hoverId] && (!f || f.id !== this.hoverId)) put(G.byId[this.hoverId], true);
      G.caps.forEach((m) => put(m, false));
      if (k >= 4.5 || this.solo) G.cities2.forEach((m) => put(m, false));
      // nomes dos bairros: maiores primeiro, sem sobrepor
      if (bVis.length && k >= this.ZB * 1.4) {
        ctx.font = '600 11px ' + fam;
        const cand = [];
        bVis.forEach((m) => m.B.forEach((b) => {
          const bw = (b.bb[2] - b.bb[0]) * s, bh = (b.bb[3] - b.bb[1]) * s;
          if (bw * bh > 900) cand.push({ b: b, a: bw * bh });
        }));
        cand.sort((p, q) => q.a - p.a);
        for (let i = 0; i < cand.length && i < 400; i++) {
          const b = cand[i].b, x = sx(b.c[0]), y = sy(b.c[1]);
          if (x < 6 || x > w - 6 || y < 6 || y > h - 6) continue;
          const tw = b.tw11 || (b.tw11 = ctx.measureText(b.name).width);
          const box = [x - tw / 2 - 3, y - 8, x + tw / 2 + 3, y + 8];
          let hit = false;
          for (let j = 0; j < placed.length; j++) { const pb = placed[j]; if (box[0] < pb[2] && box[2] > pb[0] && box[1] < pb[3] && box[3] > pb[1]) { hit = true; break; } }
          if (hit) continue;
          placed.push(box);
          ctx.textAlign = 'center';
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'; ctx.strokeText(b.name, x, y);
          ctx.fillStyle = '#F0F0F0'; ctx.fillText(b.name, x, y);
        }
        ctx.textAlign = 'left';
      }
    }

  }

  /* ---------- informações do aviso ---------- */

  // aviso real do INMET que vale para o município no horário escolhido (o de maior nível)
  info(m) {
    const a = m.al && m.al[0];
    if (!a) return null;
    return {
      type: a.ic + ' ' + a.type, when: this.fmtRange(a), risks: a.risks.join(' '), tips: a.tips,
      others: m.al.slice(1).map((o) => ({ name: o.ic + ' ' + o.type, level: this.LV[o.lv].name, bg: this.LV[o.lv].bg, fg: this.LV[o.lv].fg, when: this.fmtRange(o), a: o }))
    };
  }

  // próximo aviso que ainda vai começar para o município (ou bairro)
  nextAlert(x) {
    const T = this.now + (this.state.t || 0) * 3600000;
    const id = x.mun ? x.mun.id : x.id;
    let best = null;
    (this.alerts || []).forEach((a) => {
      if (a.t0 <= T || !a.idSet.has(id)) return;
      if (x.mun && !this.touches(a.poly, x)) return;
      if (!best || a.t0 < best.t0 || (a.t0 === best.t0 && a.lv > best.lv)) best = a;
    });
    return best;
  }

  fmt(n) { return n.toLocaleString('pt-BR'); }

  /* ---------- dados para o template ---------- */

  renderVals() {
    const s = this.state, G = this.G;
    const accent = this.props.accent ?? '#FFFFFF';
    const hx = accent.replace('#', '');
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const lum = 0.2126 * lin(parseInt(hx.substr(0, 2), 16) / 255) + 0.7152 * lin(parseInt(hx.substr(2, 2), 16) / 255) + 0.0722 * lin(parseInt(hx.substr(4, 2), 16) / 255);
    const showAds = this.props.showAds ?? true;
    const LV = this.LV;
    const v = {
      accent: accent, accentFg: lum > 0.4 ? '#000000' : '#FFFFFF', showAds: showAds,
      ready: s.ready, loading: !s.ready && !s.err, err: s.err,
      zoomLabel: s.zoomLabel,
      touchAction: s.zoomed ? 'none' : 'pan-y',
      setCanvas: this.setCanvas,
      retry: () => this.loadGeo(),
      zoomIn: () => this.zoomBy(1.8),
      zoomOut: () => this.zoomBy(1 / 1.8),
      zoomReset: () => { if (this.G) this.resetView(); },
      q: s.q,
      showHint: !s.zoomed && s.ready
    };
    if (!G) {
      Object.assign(v, {
        totAlert: '–', totMun: '–', sumPlace: 'Brasil', sumUnit: 'municípios com aviso', sumBar: [], sumLegend: [], barAria: '', ranking: [], featured: [], featNone: false, legend: [], results: [], showResults: false,
        hasTip: false, tipCity: false, tipUF: false, isCity: true, isUF: false,
        onQ: () => {}, onKey: () => {}
      });
      return this.finishVals(v, s);
    }
    const st = G.stats;
    const cap0 = (x) => x.charAt(0).toUpperCase() + x.slice(1);
    // o resumo acompanha o local em foco: Brasil, estado ou bairros/zonas da cidade (ou o estado dela)
    const sc = this.sumScope(s.focus);
    v.sumPlace = sc.place;
    v.totAlert = this.alerts ? this.fmt(sc.tot - sc.c[0]) : '–';
    v.totMun = this.fmt(sc.tot);
    v.sumUnit = sc.many + ' com aviso, de ' + this.fmt(sc.tot);
    v.sumBar = [1, 2, 3].map((l) => ({ n: sc.c[l], bg: LV[l].bg, fg: LV[l].fg, label: sc.c[l] ? this.fmt(sc.c[l]) : '' }));
    v.sumLegend = [1, 2, 3].map((l) => ({ name: LV[l].name, bg: LV[l].bg, n: this.fmt(sc.c[l]) }));
    v.barAria = cap0(sc.many) + ' com aviso em ' + sc.place + ': ' + [1, 2, 3].map((l) => LV[l].name + ' ' + this.fmt(sc.c[l])).join(', ');

    // ranking
    v.ranking = Object.keys(st.uf).map((code) => {
      const u = st.uf[code];
      const al = u.tot - u.c[0];
      return { code: code, al: al, pctN: al / u.tot, u: u };
    }).sort((a, b) => b.pctN - a.pctN).slice(0, 10).map((r) => {
      const act = this.focus && this.focus.k === 'uf' && this.focus.id === r.code;
      return {
        uf: this.UF[r.code][0],
        pct: Math.round(r.pctN * 100) + '%',
        bg: act ? 'var(--hover)' : 'transparent',
        segs: [1, 2, 3].map((l) => ({ w: (r.u.c[l] / r.u.tot * 100).toFixed(2) + '%', bg: LV[l].bg })),
        pick: () => this.focusUF(r.code)
      };
    });

    // em destaque: cidades grandes com maior nível agora
    const feat = G.caps.concat(G.cities2).filter((m) => m.lv > 0)
      .sort((a, b) => b.lv - a.lv).slice(0, 8); // sort estável: capitais primeiro dentro do mesmo nível
    v.featured = feat.map((m) => ({
      name: m.name, uf: this.UF[m.uf][0], level: LV[m.lv].name, bg: LV[m.lv].bg, fg: LV[m.lv].fg,
      pick: () => this.focusCity(m.id, true)
    }));
    v.featNone = feat.length === 0;

    // legenda dos pluviômetros (chuva medida) e botão para mostrar/esconder
    v.gScale = [['0', 0], ['até 5', 5], ['até 25', 25], ['até 50', 50], ['mais de 50', 51]].map(([t, mm]) => ({ t: t, bg: this.gColor(mm) }));
    v.gPressed = this.showGauges ? 'true' : 'false';
    v.gOpacity = this.showGauges ? '1' : '0.5';
    v.gToggle = () => { this.showGauges = !this.showGauges; this.hoverG = null; this.setState({ gShow: this.showGauges }); this.schedule(); };
    v.gInfo = this.gauges ? this.fmt(this.gauges.length) + ' pluviômetros do CEMADEN · 24 h até ' + this.hhmm(this.gAt)
      + (this.rios ? ' · ' + this.fmt(this.rios.length) + ' estações de rio da ANA (▲ subindo, ▼ descendo)' : '') + ' · aproxime para ver'
      : s.gStatus === 'err' ? 'Pluviômetros do CEMADEN indisponíveis agora' : 'Buscando pluviômetros do CEMADEN…';

    // legenda e filtro
    v.legend = [0, 1, 2, 3].map((l) => {
      const on = !!s.lvOn[l];
      return {
        name: l === 0 ? 'Sem aviso' : LV[l].name,
        n: this.fmt(st.c[l]),
        dot: l === 0 ? '#3A3A3A' : LV[l].bg,
        pressed: on ? 'true' : 'false',
        opacity: on ? '1' : '0.5',
        toggle: () => {
          const nxt = Object.assign({}, s.lvOn); nxt[l] = !on;
          this.lvOn = [!!nxt[0], !!nxt[1], !!nxt[2], !!nxt[3]];
          this.baseVer++;
          this.setState({ lvOn: nxt });
          this.schedule();
        }
      };
    });

    // busca
    const q = this.norm(s.q.trim());
    let res = [];
    if (q.length >= 2) {
      const a = [], b = [];
      for (let i = 0; i < G.muns.length; i++) {
        const m = G.muns[i], ix = m.n.indexOf(q);
        if (ix === 0) a.push(m); else if (ix > 0) b.push(m);
      }
      const rank = (x, y) => (y.major ? 1 : 0) - (x.major ? 1 : 0) || x.n.length - y.n.length;
      a.sort(rank); b.sort(rank);
      res = a.concat(b).slice(0, 5).map((m) => ({
        name: m.name, uf: this.UF[m.uf][0], lv: m.lv, go: () => { this.focusCity(m.id, true); this.afterSearch({ id: m.id, kind: 'city' }); }
      }));
      // bairros oficiais (IBGE): começa com o texto primeiro
      if (q.length >= 3) {
        this.loadBairroIndex();
        const ba = [], bb = [];
        for (let i = 0; i < this.bList.length; i++) {
          const r = this.bList[i], ix = r.n.indexOf(q);
          if (ix === 0) ba.push(r); else if (ix > 0) bb.push(r);
        }
        // nome exato primeiro, depois capitais e cidades grandes, depois nome mais curto
        const capSet = this.capSet || (this.capSet = new Set(this.CAPS));
        const big = (r) => (capSet.has(r.mun) ? 2 : G.byId[r.mun] && G.byId[r.mun].major ? 1 : 0);
        const rk = (x, y) => (y.n === q) - (x.n === q) || big(y) - big(x) || x.n.length - y.n.length;
        ba.sort(rk); bb.sort(rk);
        ba.concat(bb).slice(0, Math.max(3, 8 - res.length)).forEach((r) => {
          const m = G.byId[r.mun];
          if (!m) return;
          const bz = m.bById && m.bById[r.code];
          res.push({ name: r.name + ', ' + m.name, uf: this.UF[m.uf][0], lv: bz ? bz.lv : m.lv, go: () => { this.focusBairro(r.code, true); this.afterSearch({ id: m.id, bid: r.code, kind: 'city' }); } });
        });
      }
    }
    v.results = res.map((r) => ({
      name: r.name, uf: r.uf, bg: r.lv ? this.FILL[r.lv] : '#8A8A8A', pick: r.go
    }));
    v.showResults = s.searchOpen && s.q.trim().length >= 2;
    v.noResults = v.showResults && res.length === 0;
    v.onQ = (e) => this.setState({ q: e.target.value, searchOpen: true });
    v.onKey = (e) => { if (e.key === 'Enter' && res.length) res[0].go(); };

    // dica ao passar o mouse
    const hv = s.hover;
    const k = this.view.s / this.s0;
    const hg = hv && hv.gid && this.hoverG && this.hoverG.id === hv.gid ? this.hoverG : null;
    const hr = hv && hv.rid && this.hoverR && this.hoverR.cod === hv.rid ? this.hoverR : null;
    v.hasTip = !!(hv && (hg || hr || G.byId[hv.id]));
    v.tipCity = false; v.tipUF = false; v.tipGauge = false; v.tipRiver = false;
    // cartão do toque (preso no rodapé do mapa, com botões) ou quadro do mouse (segue o ponteiro)
    const dock = !!(hv && hv.dock);
    v.tipDock = dock; v.tipHover = !dock;
    v.tipCls = dock ? 'tip dock' : 'tip';
    v.tipAria = dock ? 'false' : 'true';
    v.tipClose = () => this.closeSheet();
    v.tipMore = () => {
      const d = typeof document !== 'undefined' && document.getElementById('detalhes');
      if (!d) return;
      const y = d.getBoundingClientRect().top + (window.scrollY || 0) - 76;
      window.scrollTo({ top: Math.max(0, y), behavior: s.reduce ? 'auto' : 'smooth' });
    };
    v.tipHasMore = false;
    if (v.hasTip) {
      const m = G.byId[hv.id];
      const cw = this.size.w, ch = this.size.h;
      v.tipLeft = dock ? '' : (hv.x + 18 + 270 > cw ? Math.max(8, hv.x - 18 - 270) : hv.x + 18) + 'px';
      v.tipTop = dock ? '' : (hv.y + 18 + 190 > ch ? Math.max(8, hv.y - 18 - 190) : hv.y + 18) + 'px';
      const asCity = hv.kind ? hv.kind === 'city' : k >= this.ZC;
      v.tipHasMore = dock && !hg && !hr;
      v.tipMoreLabel = asCity ? 'Ver avisos e previsão' : 'Ver resumo do estado';
      if (hr) {
        v.tipRiver = true;
        v.tName = hr.rio || 'Rio'; v.tState = 'Estação ' + hr.name;
        v.tLevel = this.fmtCm(hr.nivel); v.tVar = this.fmtVar(hr.var24);
        v.tRSrc = 'ANA, leitura das ' + hr.quando.slice(11, 16) + ' de ' + hr.quando.slice(8, 10) + '/' + hr.quando.slice(5, 7) + '. Esta fonte não traz a cota de alerta do rio.';
      } else if (hg) {
        v.tipGauge = true;
        v.tName = hg.name || 'Pluviômetro'; v.tState = hg.city + ' - ' + hg.uf;
        v.tMM = this.fmtMM(hg.mm); v.tGBg = this.gColor(hg.mm);
        v.tGSrc = 'Pluviômetro ' + hg.rede + ' · chuva das últimas 24 h, medida até ' + this.hhmm(this.gAt);
      } else if (asCity) {
        v.tipCity = true;
        const hb = hv.bid && m.bById ? m.bById[hv.bid] : null;
        const x = hb || m;
        const inf = this.info(x);
        v.tName = x.name; v.tUF = this.UF[m.uf][0]; v.tState = hb ? this.kindOf(hb.k).of + m.name : this.UF[m.uf][1];
        v.tBg = LV[x.lv].bg; v.tFg = LV[x.lv].fg; v.tLevel = LV[x.lv].name;
        const nx = inf ? null : this.nextAlert(x);
        v.tType = inf ? inf.type : !this.alerts ? 'Avisos do INMET indisponíveis' : 'Nenhum aviso neste horário';
        v.tWhen = inf ? inf.when : nx ? 'Próximo: ' + nx.ic + ' ' + nx.type + ' (' + nx.sev + '), ' + this.dayName(nx.t0) + ' às ' + this.hhmm(nx.t0) : '';
      } else {
        v.tipUF = true;
        const u = st.uf[m.uf];
        v.tName = this.UF[m.uf][1]; v.tUF = this.UF[m.uf][0];
        v.tAlerted = this.fmt(u.tot - u.c[0]) + ' de ' + this.fmt(u.tot) + ' municípios com aviso';
        v.tBars = [1, 2, 3].map((l) => ({ name: LV[l].name, n: this.fmt(u.c[l]), bg: LV[l].bg, w: Math.max(2, u.c[l] / u.tot * 100).toFixed(1) + '%' }));
      }
    }

    // painel de detalhe
    const f = s.focus;
    v.isCity = f.k === 'city';
    v.isUF = f.k === 'uf' || f.k === 'br';
    const cm = G.byId[s.cityId] || G.byId['3106200'];
    if (v.isCity) {
      const mc = G.byId[f.id] || cm;
      const bz = s.bairroId && s.bairroId.slice(0, 7) === mc.id && this.bairrosOf(mc) ? mc.bById[s.bairroId] : null;
      const m = bz || mc;
      const inf = this.info(m);
      v.cName = m.name; v.cUF = this.UF[mc.uf][0]; v.cState = bz ? this.kindOf(bz.k).of + mc.name : this.UF[mc.uf][1];
      v.cBg = LV[m.lv].bg; v.cFg = LV[m.lv].fg; v.cLevel = LV[m.lv].name; v.cAction = LV[m.lv].action; v.cShort = LV[m.lv].short;
      // resumo dos bairros da cidade
      v.cHasB = false; v.cBackCity = false;
      if (bz) { v.cBackCity = true; v.cBackLabel = 'Ver a cidade inteira'; v.backCity = () => this.focusCity(mc.id, false); }
      else if (this.hasBairros(mc.id) && this.bairrosOf(mc)) {
        const n = mc.B.length, al = mc.B.filter((b) => b.lv > 0).length;
        v.cHasB = true;
        const kd = this.kindOf(mc.B[0].k);
        v.cBLine = this.fmt(al) + ' de ' + this.fmt(n) + ' ' + kd.many + ' com aviso do INMET. Aproxime o mapa ou busque ' + (kd.many === 'bairros' ? 'seu bairro' : 'pelo nome') + ' para ver o detalhe.';
      }
      v.cHasAlert = !!inf; v.cNoAlert = !inf;
      const lugarNome = (bz ? bz.name + ', ' : '') + mc.name + ' - ' + this.UF[mc.uf][0];
      const link = this.linkOf(f);
      v.waUrl = this.waLink(lugarNome, m.al && m.al[0], link);
      // alerta push para este bairro/cidade
      const pid = bz ? bz.id : mc.id;
      v.canPush = this.pushOK();
      v.pushLabel = this.pushList().includes(pid) ? 'Alerta ativado neste aparelho · desligar' : 'Receber alerta de temporal ' + (bz ? 'neste ' + this.kindOf(bz.k).one : 'nesta cidade');
      v.pushToggle = () => this.pushToggle(pid, bz ? bz.name : mc.name);
      v.pushMsg = s.pushMsg || '';
      v.hasPushMsg = !!s.pushMsg;
      v.tips = [];
      if (inf) {
        v.cType = inf.type; v.cWhen = inf.when; v.cRisks = inf.risks; v.cHasRisks = !!inf.risks;
        v.tips = inf.tips; v.cOthers = inf.others; v.cHasOthers = inf.others.length > 0;
        v.cWa = this.waLink(lugarNome, m.al[0], link);
        v.cOthers.forEach((o) => { o.wa = this.waLink(lugarNome, o.a, link); });
      }
      v.cHasTips = v.tips.length > 0;
      const nx = inf ? null : this.nextAlert(m);
      v.cNoAlertText = !this.alerts
        ? (s.aStatus === 'loading' ? 'Buscando os avisos do INMET…' : 'Não foi possível buscar os avisos do INMET agora.')
        : 'Nenhum aviso do INMET para ' + (bz ? 'este bairro' : 'esta cidade') + (s.t > 0.05 ? ' neste horário.' : ' agora.');
      v.cHasNext = !!nx;
      if (nx) { v.cNext = nx.ic + ' ' + nx.type + ' · ' + nx.sev; v.cNextWhen = this.fmtRange(nx); v.cNextBg = LV[nx.lv].bg; v.cNextFg = LV[nx.lv].fg; }

      // chuva medida pelos pluviômetros do CEMADEN
      const gf = this.gaugesFor(m);
      const gl = gf.inside.sort((p, q) => q.mm - p.mm);
      v.cHasG = !!this.gauges && (gl.length > 0 || !!gf.near);
      v.cGNone = !!this.gauges && !v.cHasG;
      v.cGTitle = 'Chuva medida nas últimas 24 h';
      v.cGNote = this.gauges ? 'Pluviômetros do CEMADEN, medição até ' + this.hhmm(this.gAt) + '.' : '';
      v.cGNoneText = 'Nenhum pluviômetro do CEMADEN ' + (bz ? 'neste ' + this.kindOf(bz.k).one.toLowerCase() + ' nem a até 3 km.' : 'nesta cidade.');
      v.cGRows = (gl.length ? gl.slice(0, 5) : gf.near ? [gf.near.g] : []).map((g) => ({ name: g.name, mm: this.fmtMM(g.mm), bg: this.gColor(g.mm) }));
      if (!gl.length && gf.near) v.cGNote = 'Nenhum pluviômetro dentro; este é o mais perto, a ' + String(Math.round(gf.near.km * 10) / 10).replace('.', ',') + ' km. ' + v.cGNote;
      else if (gl.length > 5) v.cGNote = 'Os 5 maiores de ' + gl.length + ' pluviômetros. ' + v.cGNote;

      // rios da ANA no município
      const rl = (this.riosByMun[mc.id] || []).slice().sort((p, q) => (q.var24 || 0) - (p.var24 || 0));
      v.cHasRios = rl.length > 0;
      v.cRios = rl.slice(0, 6).map((r) => ({ rio: r.rio, name: r.name, nivel: this.fmtCm(r.nivel), vr: this.fmtVar(r.var24), up: r.var24 != null && r.var24 > 5 ? '▲' : r.var24 != null && r.var24 < -5 ? '▼' : '■' }));
      v.cRiosNote = 'Telemetria da ANA, coletada às ' + this.hhmm(this.riosAt) + '. Mostra quanto o rio subiu ou desceu; a cota de alerta não vem nesta fonte.';

      // alerta de risco do CEMADEN para o município
      const ca = this.cemAlerts && this.cemAlerts[mc.id];
      v.cHasCem = !!(ca && ca.length);
      if (v.cHasCem) v.cCem = ca.map((a) => ({ evento: a.evento, bg: LV[a.lv].bg, fg: LV[a.lv].fg, nivel: a.nivel, desde: a.desde ? 'desde ' + a.desde.slice(8, 10) + '/' + a.desde.slice(5, 7) : '' }));

      // previsão do INMET (5 dias) para o município
      this.loadForecast(mc.id);
      const pv = this.prev[mc.id];
      v.cHasPrev = !!(pv && pv.days && pv.days.length);
      v.cPrevLoading = !v.cHasPrev && !(pv && pv.err);
      v.cPrevErr = !v.cHasPrev && !!(pv && pv.err);
      if (v.cHasPrev) {
        const deg = (n) => (n == null || n === '' ? '' : n + '°');
        const d0 = pv.days[0];
        v.cPrevToday = (d0.parts.length ? d0.parts : [Object.assign({ p: 'Hoje' }, d0.all)]).map((p) => ({ p: p.p, resumo: p.resumo, temp: [deg(p.tmin), deg(p.tmax)].filter(Boolean).join(' a ') }));
        v.cPrevDays = pv.days.slice(1).map((d) => {
          const a = d.all || d.parts[1] || d.parts[0] || {};
          const tmin = Math.min.apply(null, (d.all ? [d.all] : d.parts).map((p) => p.tmin).filter((n) => n != null));
          const tmax = Math.max.apply(null, (d.all ? [d.all] : d.parts).map((p) => p.tmax).filter((n) => n != null));
          return { dia: d.dia || d.date.slice(0, 5), resumo: a.resumo, temp: (isFinite(tmin) ? tmin + '°' : '') + (isFinite(tmax) ? ' a ' + tmax + '°' : '') };
        });
      }
    } else {
      const br = f.k === 'br';
      const code = f.id, u = br ? st : st.uf[code];
      const al = u.tot - u.c[0];
      v.uName = br ? 'Brasil' : this.UF[code][1]; v.uUF = br ? 'BR' : this.UF[code][0];
      v.uKind = br ? 'País inteiro' : 'Estado';
      v.uNoneText = br ? 'Nenhum aviso ativo no Brasil neste horário.' : 'Nenhum aviso ativo neste estado agora.';
      v.uPct = Math.round(al / u.tot * 100) + '%';
      v.uLine = this.fmt(al) + ' de ' + this.fmt(u.tot) + ' municípios com aviso';
      v.uSegs = [1, 2, 3].map((l) => ({ name: LV[l].name, n: this.fmt(u.c[l]), bg: LV[l].bg, w: (u.c[l] / u.tot * 100).toFixed(2) + '%' }));
      v.uTop = (br ? G.caps.concat(G.cities2) : G.muns.filter((m) => m.uf === code)).filter((m) => m.lv > 0)
        .sort((a, b) => b.lv - a.lv || (b.major ? 1 : 0) - (a.major ? 1 : 0)).slice(0, 6)
        .map((m) => ({ name: m.name, level: LV[m.lv].name, bg: LV[m.lv].bg, fg: LV[m.lv].fg, pick: () => this.focusCity(m.id, true) }));
      v.uHasTop = v.uTop.length > 0;
      v.uNone = al === 0;
    }
    return this.finishVals(v, s);
  }

  finishVals(v, s) {
    const t = s.t || 0, live = Math.abs(t) < 0.05;
    const at = this.now + t * 3600000;
    const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
    const when = cap(this.dayName(at)) + ', ' + this.hhmm(at);
    const hrs = String(Math.round(Math.abs(t) * 10) / 10).replace('.', ',');
    v.timeLabel = live ? 'Agora, ' + this.hhmm(this.now) : (t < 0 ? 'Há ' : 'Daqui a ') + hrs + ' h · ' + when;
    // marcas embaixo da linha do tempo (o começo depende de quanto histórico o coletor tem)
    const tm = this.tMin;
    v.tlMin = tm;
    v.tlTicks = (tm < 0 ? [(tm + ' h').replace('-', '−'), 'agora'] : ['agora']).concat(['+24 h', '+48 h', '+72 h']);
    v.tlAria = tm < 0 ? 'Horário do mapa, de ' + (-tm) + ' horas atrás até 72 horas à frente, horário de Brasília' : 'Horário do mapa, de agora até 72 horas à frente, horário de Brasília';
    v.showLiveBtn = !live;
    v.sumTitle = live ? 'Avisos do INMET agora' : 'Avisos do INMET · ' + when;
    v.featTitle = live ? 'Em destaque agora' : 'Em destaque · ' + when;
    v.aFail = s.aStatus === 'err' || s.aStatus === 'stale';
    v.aFailText = s.aStatus === 'stale'
      ? 'Falha ao atualizar. Mostrando os avisos das ' + this.hhmm(s.aAt) + '.'
      : 'Não foi possível buscar os avisos do INMET.';
    v.retryAlerts = () => this.loadAlerts();
    v.goLive = () => this.setTime(0);
    v.playText = s.playing ? 'Pausar' : 'Reproduzir';
    v.playPath = s.playing ? 'M8 5v14M16 5v14' : 'M7 4l13 8-13 8z';
    v.togglePlay = () => { if (this.playOn) this.stopPlay(); else this.startPlay(); };
    const ok = s.aStatus === 'ok';
    v.liveDot = live && ok ? '#2EC46B' : '#8A8A8A';
    v.dotAnim = live && ok && !s.reduce ? 'blink 1.4s ease-in-out infinite' : 'none';
    v.liveText = s.aStatus === 'loading' && !this.alerts ? 'Buscando avisos do INMET…'
      : !this.alerts ? 'Sem dados do INMET'
      : live ? 'Ao vivo · atualizado às ' + this.hhmm(s.aAt) : (t < 0 ? 'Histórico do INMET · ' : 'Previsão do INMET · ') + when;
    v.reducePressed = s.reduce ? 'true' : 'false';
    v.reduceLabel = s.reduce ? 'Movimento reduzido: ligado' : 'Reduzir movimento';
    v.toggleReduce = () => { this.setState({ reduce: !s.reduce }); };
    v.shareLabel = s.shareMsg || 'Copiar link';
    const G = this.G;
    if (!v.waUrl && G && s.focus && s.focus.k !== 'city') {
      const fu = s.focus, u = fu.k === 'uf' ? G.stats.uf[fu.id] : G.stats;
      const nome = fu.k === 'uf' ? this.UF[fu.id][1] : 'Brasil';
      const lk = this.linkOf(fu);
      const txt = 'Avisos do INMET em ' + nome + ': ' + this.fmt(u.tot - u.c[0]) + ' de ' + this.fmt(u.tot) + ' municípios com aviso agora (Grande Perigo: ' + this.fmt(u.c[3]) + ', Perigo: ' + this.fmt(u.c[2]) + ', Perigo Potencial: ' + this.fmt(u.c[1]) + ').' + (lk ? '\n\nVeja no Tempo e Chuva: ' + lk : '');
      v.waUrl = 'https://wa.me/?text=' + encodeURIComponent(txt);
    }
    if (!v.waUrl) v.waUrl = 'https://wa.me/';
    v.share = () => this.share();
    const faqData = [
      { q: 'Os avisos são oficiais?', a: 'Os avisos vêm do Instituto Nacional de Meteorologia (INMET), órgão do governo federal. O Tempo e Chuva organiza e entrega essas informações, mas não é um canal da Defesa Civil.' },
      { q: 'Quanto custa?', a: 'Nada. O serviço é gratuito e mantido por anúncios exibidos no site.' },
      { q: 'Com que frequência os avisos são atualizados?', a: 'A página consulta os avisos do INMET ao abrir e de novo a cada minuto. O selo Ao vivo mostra o horário da última consulta. Se a consulta falhar, a página avisa.' },
      { q: 'Como uso a linha do tempo?', a: 'Arraste o controle embaixo do mapa para ver os avisos que o INMET já publicou para as próximas 72 horas, ou aperte Reproduzir. O botão Ao vivo volta para agora. Os horários são de Brasília.' },
      { q: 'Posso mandar o mapa de uma cidade para alguém?', a: 'Pode. Escolha a cidade ou o estado e use o botão Compartilhar. Quem abrir o link já vê o mapa naquele lugar.' },
      { q: 'O que fazer em uma emergência?', a: 'Ligue 199 para a Defesa Civil ou 193 para o Corpo de Bombeiros. Também vale cadastrar seu CEP no SMS 40199, o serviço oficial de alertas da Defesa Civil.' }
    ];
    v.faqs = faqData.map((f, i) => {
      const open = s.faq === i;
      return { q: f.q, a: f.a, open: open, expanded: open ? 'true' : 'false', chevron: open ? 'rotate(180deg)' : 'rotate(0deg)', toggle: () => this.setState({ faq: open ? -1 : i }) };
    });
    v.levelList = [1, 2, 3].map((l) => ({
      color: ['', 'Amarelo', 'Laranja', 'Vermelho'][l], name: this.LV[l].name, bg: this.LV[l].bg, fg: this.LV[l].fg,
      action: this.LV[l].action, desc: ['', 'Fenômeno possível, com impacto pequeno. Acompanhe a previsão e evite exposição desnecessária.',
        'Risco moderado de danos e transtornos, como alagamentos e queda de árvores. Revise seus planos para o período.',
        'Alto risco de danos graves e acidentes. Siga as orientações da Defesa Civil e evite sair se não for necessário.'][l]
    }));
    return v;
  }
}
