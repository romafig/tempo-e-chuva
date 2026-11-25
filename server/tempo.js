// Temperatura medida agora: METAR dos aeroportos brasileiros (aviationweather.gov, serviço público da NOAA).
// É a medição real da estação do aeroporto (feita a cada hora), não previsão. Responde buscas como
// "quantos graus em Belo Horizonte" usando a estação mais próxima do lugar (até MAX_KM).
//
//   estações: lista de aeroportos do Brasil com METAR, guardada em data/metar-estacoes.json (renovada a cada 7 dias)
//   leituras: uma chamada por lote de 100 aeroportos, guardada 15 min em memória; se falhar, usa a última
const fs = require('fs');
const path = require('path');

const ARQ = path.join(path.dirname(__dirname), 'data', 'metar-estacoes.json');
const API = 'https://aviationweather.gov/api/data/';
const MAX_KM = 45;
const VALIDADE = 15 * 60000;
const VELHA = 3 * 3600000; // leitura com mais de 3 h não é "agora"

let EST = null, LEIT = null, buscando = null, tLeit = 0;

async function json(url, ms) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms || 8000), headers: { 'user-agent': 'TempoEChuva/1.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const t = await r.text();
  return t.trim() ? JSON.parse(t) : [];
}

async function estacoes() {
  if (EST) return EST;
  try {
    const st = fs.statSync(ARQ);
    if (Date.now() - st.mtimeMs < 7 * 86400000) return (EST = JSON.parse(fs.readFileSync(ARQ, 'utf8')));
  } catch (e) { /* sem arquivo */ }
  try {
    const s = await json(API + 'stationinfo?bbox=-34,-74,6,-34&format=json', 12000);
    const l = s.filter((x) => x.country === 'BR' && (x.siteType || []).includes('METAR') && isFinite(x.lat) && isFinite(x.lon))
      .map((x) => ({ id: x.icaoId, nome: String(x.site || x.icaoId), uf: x.state || '', lat: +x.lat, lon: +x.lon }));
    if (l.length > 50) {
      fs.mkdirSync(path.dirname(ARQ), { recursive: true });
      fs.writeFileSync(ARQ + '.tmp', JSON.stringify(l)); fs.renameSync(ARQ + '.tmp', ARQ);
      return (EST = l);
    }
  } catch (e) { console.error('tempo: estações', e.message); }
  try { return (EST = JSON.parse(fs.readFileSync(ARQ, 'utf8'))); } catch (e) { return []; }
}

// céu e tempo a partir do METAR, em português simples
function ceu(x) {
  const wx = String(x.wxString || '');
  if (/TS/.test(wx)) return 'trovoada';
  if (/\+RA|\+SHRA/.test(wx)) return 'chuva forte';
  if (/RA|SH/.test(wx)) return 'chuva';
  if (/DZ/.test(wx)) return 'garoa';
  if (/FG|BR/.test(wx)) return 'neblina';
  const c = String(x.cover || '');
  if (c === 'OVC' || c === 'OVX') return 'nublado';
  if (c === 'BKN') return 'muitas nuvens';
  if (c === 'SCT') return 'poucas nuvens';
  if (c === 'FEW') return 'quase sem nuvens';
  if (c === 'CLR' || c === 'SKC' || c === 'CAVOK' || c === 'NSC') return 'céu limpo';
  return '';
}
// umidade relativa pela fórmula de Magnus (temperatura e ponto de orvalho)
function umidade(t, d) {
  if (!isFinite(t) || !isFinite(d)) return null;
  const f = (v) => Math.exp((17.625 * v) / (243.04 + v));
  return Math.max(1, Math.min(100, Math.round((100 * f(d)) / f(t))));
}

async function atualizar() {
  const E = await estacoes();
  if (!E.length) return;
  const por = {}; E.forEach((e) => { por[e.id] = e; });
  const ids = E.map((e) => e.id), novo = {};
  for (let i = 0; i < ids.length; i += 100) {
    const j = await json(API + 'metar?ids=' + ids.slice(i, i + 100).join(',') + '&format=json');
    j.forEach((x) => {
      const e = por[x.icaoId];
      if (!e || !isFinite(x.temp) || !isFinite(x.obsTime)) return;
      const ant = novo[x.icaoId];
      if (ant && ant.t >= x.obsTime * 1000) return;
      novo[x.icaoId] = { id: e.id, nome: e.nome, uf: e.uf, lat: e.lat, lon: e.lon, temp: Math.round(x.temp), ur: umidade(x.temp, x.dewp),
        vento: isFinite(x.wspd) ? Math.round(x.wspd * 1.852) : null, ceu: ceu(x), t: x.obsTime * 1000 };
    });
  }
  if (Object.keys(novo).length) { LEIT = novo; tLeit = Date.now(); }
}

// leituras atuais; espera no máximo `ms` pela primeira busca e renova em segundo plano depois
async function leituras(ms) {
  if (!LEIT || Date.now() - tLeit > VALIDADE) {
    if (!buscando) buscando = atualizar().catch((e) => { console.error('tempo: METAR', e.message); tLeit = Date.now() - VALIDADE + 120000; }).finally(() => { buscando = null; });
    if (!LEIT) await Promise.race([buscando, new Promise((r) => setTimeout(r, ms == null ? 3500 : ms))]);
  }
  const agora = Date.now();
  return LEIT ? Object.values(LEIT).filter((x) => agora - x.t < VELHA) : [];
}

function km(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

// medição mais próxima de [lon, lat]; null se nenhuma a até MAX_KM
async function perto(c, maxKm) {
  if (!c) return null;
  const L = await leituras();
  let best = null;
  L.forEach((x) => { const d = km(c[1], c[0], x.lat, x.lon); if (!best || d < best.km) best = Object.assign({}, x, { km: d }); });
  return best && best.km <= (maxKm || MAX_KM) ? Object.assign(best, { km: Math.round(best.km) }) : null;
}

// "Belo Horizonte/Pampulha" -> "aeroporto de Belo Horizonte/Pampulha"
function onde(x) { return 'aeroporto de ' + String(x.nome).replace(/\s+(Intl|Airport|Arpt)\b.*$/i, '').replace(/\s+/g, ' ').trim(); }

module.exports = { leituras, perto, onde, umidade, ceu, km, MAX_KM };
