// Dados de lugares e avisos para o servidor: municípios, bairros/zonas, avisos do INMET por lugar.
//
// Usa os mesmos arquivos da página (data/brasil-municipios.topojson, data/zonas/*.json, data/avisos/atual.json)
// e as mesmas regras do mapa: só avisos de chuva, um por id_aviso (sequência mais nova), um bairro recebe os
// avisos da cidade cuja área (polígono do INMET) cobre o bairro (centro ou pontos da divisa).
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(__dirname);
const UF = {
  '11': ['RO', 'Rondônia'], '12': ['AC', 'Acre'], '13': ['AM', 'Amazonas'], '14': ['RR', 'Roraima'], '15': ['PA', 'Pará'],
  '16': ['AP', 'Amapá'], '17': ['TO', 'Tocantins'], '21': ['MA', 'Maranhão'], '22': ['PI', 'Piauí'], '23': ['CE', 'Ceará'],
  '24': ['RN', 'Rio Grande do Norte'], '25': ['PB', 'Paraíba'], '26': ['PE', 'Pernambuco'], '27': ['AL', 'Alagoas'], '28': ['SE', 'Sergipe'],
  '29': ['BA', 'Bahia'], '31': ['MG', 'Minas Gerais'], '32': ['ES', 'Espírito Santo'], '33': ['RJ', 'Rio de Janeiro'], '35': ['SP', 'São Paulo'],
  '41': ['PR', 'Paraná'], '42': ['SC', 'Santa Catarina'], '43': ['RS', 'Rio Grande do Sul'], '50': ['MS', 'Mato Grosso do Sul'],
  '51': ['MT', 'Mato Grosso'], '52': ['GO', 'Goiás'], '53': ['DF', 'Distrito Federal']
};
const LV = [
  { name: 'Sem aviso', action: 'Sem aviso', short: 'Nenhum aviso do INMET agora.', bg: '#232323', fg: '#F5F5F5' },
  { name: 'Perigo Potencial', action: 'Fique atento', short: 'Fenômeno possível, com impacto pequeno. Acompanhe a previsão.', bg: '#F2C21B', fg: '#231C00' },
  { name: 'Perigo', action: 'Prepare-se', short: 'Risco moderado de danos e transtornos. Revise seus planos.', bg: '#F07A1F', fg: '#1F1000' },
  { name: 'Grande Perigo', action: 'Proteja-se agora', short: 'Alto risco de danos graves. Siga as orientações da Defesa Civil.', bg: '#D32F2F', fg: '#FFFFFF' }
];
const KIND = { b: { one: 'bairro', many: 'bairros' }, s: { one: 'zona', many: 'zonas' }, d: { one: 'distrito', many: 'distritos' } };

// "São José dos Campos" -> "sao-jose-dos-campos"
function slug(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
}

// TopoJSON -> função que devolve os anéis [[lon,lat]...] de uma geometria
function decodificador(t) {
  const sc = t.transform.scale, tr = t.transform.translate;
  const arcs = t.arcs.map((a) => {
    let x = 0, y = 0;
    return a.map((p) => { x += p[0]; y += p[1]; return [x * sc[0] + tr[0], y * sc[1] + tr[1]]; });
  });
  const ring = (idx) => {
    const out = [];
    idx.forEach((i) => {
      const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
      a.forEach((p, k) => { if (k > 0 || !out.length) out.push(p); });
    });
    return out;
  };
  return (g) => {
    if (g.type === 'Polygon') return g.arcs.map(ring);
    if (g.type === 'MultiPolygon') return [].concat(...g.arcs.map((p) => p.map(ring)));
    return [];
  };
}

// caixa, centro (do maior anel) e até 24 pontos da divisa de cada anel
function forma(rings) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, best = null, ba = -1;
  const amostra = [];
  rings.forEach((r) => {
    let a = 0, cx = 0, cy = 0;
    const n = r.length, step = Math.max(1, Math.floor(n / 24));
    for (let i = 0; i < n; i++) {
      const [x, y] = r[i], [xx, yy] = r[(i + 1) % n];
      const c = x * yy - xx * y;
      a += c; cx += (x + xx) * c; cy += (y + yy) * c;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (i % step === 0) amostra.push([x, y]);
    }
    a /= 2;
    if (Math.abs(a) > ba && a !== 0) { ba = Math.abs(a); best = [cx / (6 * a), cy / (6 * a)]; }
  });
  return { bb: [x0, y0, x1, y1], c: best || [(x0 + x1) / 2, (y0 + y1) / 2], amostra: amostra };
}

function dentro(rings, x, y) {
  let c = false;
  rings.forEach((r) => {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
  });
  return c;
}

/* ---------- municípios e bairros ---------- */

let LUG = null;
function lugares() {
  if (LUG) return LUG;
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'brasil-municipios.topojson'), 'utf8'));
  const dec = decodificador(t);
  const lista = [], byId = {}, bySlug = {}, byUf = {};
  t.objects.mun.geometries.forEach((g) => {
    const p = g.properties || {};
    if (!p.id || !UF[p.uf]) return;
    const f = forma(dec(g));
    const m = { id: String(p.id), nome: String(p.name), uf: p.uf, sigla: UF[p.uf][0], estado: UF[p.uf][1], slug: slug(p.name), c: f.c, B: null };
    m.url = '/chuva/' + m.sigla.toLowerCase() + '/' + m.slug;
    lista.push(m); byId[m.id] = m;
    bySlug[m.sigla.toLowerCase() + '/' + m.slug] = m;
    (byUf[m.sigla.toLowerCase()] = byUf[m.sigla.toLowerCase()] || []).push(m);
  });
  Object.values(byUf).forEach((l) => l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
  // bairros, zonas e distritos (data/zonas/CODIGO.json)
  const dirZ = path.join(ROOT, 'data', 'zonas');
  let nB = 0;
  (fs.existsSync(dirZ) ? fs.readdirSync(dirZ) : []).forEach((f) => {
    const mm = /^(\d{7})\.json$/.exec(f);
    const m = mm && byId[mm[1]];
    if (!m) return;
    try {
      const z = JSON.parse(fs.readFileSync(path.join(dirZ, f), 'utf8'));
      const dz = decodificador(z);
      const obj = Object.values(z.objects)[0];
      const usados = {};
      m.B = [];
      obj.geometries.forEach((g) => {
        const p = g.properties;
        if (!p) return;
        const fz = forma(dz(g));
        let s = slug(p.n);
        if (usados[s]) s += '-' + String(p.b).slice(-4); // nomes repetidos na mesma cidade
        usados[s] = true;
        m.B.push({ id: String(p.b), nome: String(p.n), k: p.k || 'b', slug: s, mun: m, bb: fz.bb, c: fz.c, amostra: fz.amostra, url: m.url + '/' + s });
      });
      m.B.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      m.bySlug = {}; m.B.forEach((b) => { m.bySlug[b.slug] = b; });
      nB += m.B.length;
    } catch (e) { m.B = null; }
  });
  LUG = { lista: lista, byId: byId, bySlug: bySlug, byUf: byUf, nBairros: nB };
  return LUG;
}

function bairroPorCodigo(code) {
  const m = lugares().byId[String(code).slice(0, 7)];
  return m && m.B ? m.B.find((b) => b.id === String(code)) || null : null;
}

/* ---------- avisos ---------- */

const parseBR = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]) : NaN;
};

function poligono(txt) {
  let g;
  try { g = typeof txt === 'string' ? JSON.parse(txt) : txt; } catch (e) { return null; }
  if (!g || !g.coordinates) return null;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null;
  if (!polys) return null;
  const rings = [].concat(...polys);
  if (!rings.length) return null;
  return { rings: rings, bb: forma(rings).bb };
}

// ícone do tipo de risco (mesma regra de comp.js iconOf)
const icone = (t) => /granizo/i.test(t) ? '🧊' : /tempestade/i.test(t) ? '⛈️' : /chuva/i.test(t) ? '🌧️' : /calor/i.test(t) ? '🌡️' : /umidade/i.test(t) ? '🏜️' : /geada|frio|decl[ií]nio/i.test(t) ? '❄️' : /costeir|ressaca/i.test(t) ? '🌊' : /tornado/i.test(t) ? '🌪️' : /vent|vendaval|ciclone/i.test(t) ? '💨' : '⚠️';

// mesma regra da página (comp.js parseAlerts): todos os avisos do INMET (chuva, calor, umidade, vento, frio...)
function lerAvisos(j) {
  const SEV = { 6: 1, 7: 2, 8: 3 }, SEVN = { 'Perigo Potencial': 1, 'Perigo': 2, 'Grande Perigo': 3 };
  const clean = (arr) => (Array.isArray(arr) ? arr : []).map((x) => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const best = {};
  ['hoje', 'futuro'].forEach((k) => (j && Array.isArray(j[k]) ? j[k] : []).forEach((a) => {
    if (!a || a.id == null) return;
    const key = String(a.id_aviso != null ? a.id_aviso : 'id' + a.id);
    if (!best[key] || (a.id_sequencia || 0) > (best[key].id_sequencia || 0)) best[key] = a;
  }));
  const out = [];
  Object.values(best).forEach((a) => {
    if (a.encerrado || !String(a.descricao || '').trim()) return;
    const lv = SEV[a.id_severidade] || SEVN[a.severidade];
    if (!lv) return;
    const t0 = parseBR(a.inicio), t1 = parseBR(a.fim);
    if (!(t1 > t0)) return;
    const ids = String(a.geocodes || '').split(',').map((s) => s.trim()).filter((s) => /^\d{7}$/.test(s));
    if (!ids.length) return;
    out.push({
      id: a.id, aviso: String(a.id_aviso != null ? a.id_aviso : a.id), seq: a.id_sequencia || 0,
      tipo: String(a.descricao).trim(), ic: icone(String(a.descricao)), chuva: /chuva|tempestade|granizo/i.test(a.descricao), lv: lv, t0: t0, t1: t1, idSet: new Set(ids),
      riscos: clean(a.riscos).join(' '), instrucoes: clean(a.instrucoes), poly: poligono(a.poligono)
    });
  });
  return out;
}

// o aviso cobre o bairro? (sem polígono legível, vale a lista de municípios do aviso)
function cobre(poly, b) {
  if (!poly) return true;
  const pb = poly.bb, bb = b.bb;
  if (bb[2] < pb[0] || bb[0] > pb[2] || bb[3] < pb[1] || bb[1] > pb[3]) return false;
  if (dentro(poly.rings, b.c[0], b.c[1])) return true;
  return b.amostra.some((p) => dentro(poly.rings, p[0], p[1]));
}

let AV = { mtime: -1 };
// avisos atuais (relidos quando o coletor grava um atual.json novo)
function avisos(dir) {
  const f = path.join(dir || path.join(ROOT, 'data', 'avisos'), 'atual.json');
  let st;
  try { st = fs.statSync(f); } catch (e) { return { lista: [], coletadoEm: null, versao: 'sem-dados', ok: false }; }
  if (st.mtimeMs !== AV.mtime) {
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      AV = { mtime: st.mtimeMs, lista: lerAvisos(j), coletadoEm: j.coletadoEm || st.mtime.toISOString(), versao: String(Math.round(st.mtimeMs)), ok: true };
    } catch (e) { if (AV.mtime < 0) return { lista: [], coletadoEm: null, versao: 'erro', ok: false }; }
  }
  return AV;
}

// avisos que valem no momento T para um município ou bairro, do mais grave para o menos
function avisosDe(lugar, T, lista) {
  const id = lugar.mun ? lugar.mun.id : lugar.id;
  return lista.filter((a) => a.idSet.has(id) && a.t0 <= T && T < a.t1 && (!lugar.mun || cobre(a.poly, lugar)))
    .sort((a, b) => b.lv - a.lv || a.t0 - b.t0);
}
// avisos que ainda vão começar (próximas 72 h)
function proximosDe(lugar, T, lista) {
  const id = lugar.mun ? lugar.mun.id : lugar.id;
  return lista.filter((a) => a.idSet.has(id) && a.t0 > T && a.t0 < T + 72 * 3600000 && (!lugar.mun || cobre(a.poly, lugar)))
    .sort((a, b) => a.t0 - b.t0 || b.lv - a.lv);
}

/* ---------- datas no horário de Brasília ---------- */

function brt(ms) {
  const d = new Date(ms - 3 * 3600000);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), wd: d.getUTCDay() };
}
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const p = brt(ms); return pad(p.h) + ':' + pad(p.mi); };
function dia(ms, agora) {
  const a = brt(ms), b = brt(agora);
  const diff = Math.round((Date.UTC(a.y, a.mo, a.d) - Date.UTC(b.y, b.mo, b.d)) / 86400000);
  if (diff === 0) return 'hoje';
  if (diff === 1) return 'amanhã';
  if (diff === -1) return 'ontem';
  return ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][a.wd] + ' ' + pad(a.d) + '/' + pad(a.mo + 1);
}
function periodo(a, agora) {
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const d0 = dia(a.t0, agora), d1 = dia(a.t1, agora);
  return cap(d0) + ', ' + hhmm(a.t0) + ' até ' + (d1 === d0 ? '' : d1 + ', ') + hhmm(a.t1);
}

module.exports = { UF, LV, KIND, slug, lugares, bairroPorCodigo, avisos, lerAvisos, avisosDe, proximosDe, cobre, parseBR, hhmm, dia, periodo, brt };
