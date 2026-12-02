// Dados do globo do tempo (o globo 3D próprio do site, desenhado em WebGL no navegador).
//
// Fonte: METAR de cerca de 5.000 aeroportos do mundo todo, do arquivo público da NOAA
// (aviationweather.gov/data/cache/metars.cache.csv.gz, atualizado a cada minuto, domínio público).
// É medição real feita no chão (a cada hora ou menos), não previsão de modelo.
//
// Daqui sai uma grade de 1° (360 x 180) para cada grandeza, preenchida só perto das estações:
// cada célula usa a média ponderada (1/d²) das estações a até RAIO km; longe de qualquer estação a
// célula fica vazia (o globo mostra o mapa sem cor ali: oceano e áreas sem medição não são inventados).
// A grade vai em bytes (0 = sem dado, 1..255 = valor na escala de ESCALAS), uma grandeza depois da outra
// na ordem de ORDEM, cada linha guardada como diferença para a célula anterior (comprime bem melhor):
//   /data/globo-tempo.bin   as grades (~125 KB com brotli)
//   /data/globo-tempo.json  hora, escalas e a lista das estações (o toque mostra a medição de verdade mais próxima)
const zlib = require('zlib');
const path = require('path');

const URL_CACHE = 'https://aviationweather.gov/data/cache/metars.cache.csv.gz';
const VALIDADE = 10 * 60000; // renova a cada 10 min (a NOAA atualiza a cada minuto, mas os METAR são horários)
const VELHA = 3 * 3600000; // leitura com mais de 3 h fica de fora
const RAIO = 700; // km: alcance de uma estação na grade
const PERTO = 240; // km: até aqui a cor é cheia; depois some aos poucos (curva suave) até RAIO
const W = 360, H = 180;

// [mínimo, máximo] de cada grandeza na grade de bytes
const ESCALAS = {
  t: [-50, 50], // temperatura, °C
  u: [-120, 120], v: [-120, 120], // vento para leste e para norte, km/h
  raj: [0, 150], // rajada (ou o vento, se não houver rajada), km/h
  ur: [0, 100], // umidade relativa, %
  p: [960, 1050], // pressão ao nível do mar, hPa
  nuv: [0, 100], // cobertura de nuvens, %
  chu: [0, 3], // chuva: 0 nada, 1 fraca, 2 moderada, 3 forte
  ray: [0, 1], // trovoada na estação (0 ou 1)
  conf: [0, 1] // quanto a célula está perto de uma medição (1 = perto, 0 = longe)
};

function linhaCsv(l) {
  // a primeira coluna (o METAR cru) vem entre aspas; as outras não têm vírgula dentro
  if (l[0] !== '"') return l.split(',');
  const f = l.indexOf('",');
  return [l.slice(1, f)].concat(l.slice(f + 2).split(','));
}

const ORDEM = ['t', 'u', 'v', 'raj', 'ur', 'p', 'nuv', 'chu', 'ray', 'conf'];
const COB = { SKC: 0, CLR: 0, NSC: 0, NCD: 0, CAVOK: 0, FEW: 1, SCT: 2, BKN: 3, OVC: 4, OVX: 4, VV: 4 };

// tempo presente do METAR: intensidade da chuva (0..3) e trovoada
function tempoPresente(wx) {
  let chu = 0, ray = 0;
  String(wx || '').split(/\s+/).forEach((g) => {
    if (!g || /^(VC|RE)/.test(g)) return; // nas vizinhanças ou recente: não está chovendo na estação
    if (/TS/.test(g)) ray = 1;
    if (/(RA|DZ|SN|SG|PL|GR|GS|UP|IC)/.test(g) || /TS/.test(g)) {
      const n = g[0] === '-' ? 1 : g[0] === '+' ? 3 : 2;
      if (n > chu) chu = n;
    }
  });
  return [chu, ray];
}

function umidade(t, d) {
  if (!isFinite(t) || !isFinite(d)) return NaN;
  const e = (x) => Math.exp((17.625 * x) / (243.04 + x));
  return Math.max(0, Math.min(100, (100 * e(d)) / e(t)));
}

function num(s) { if (s === undefined || s === '') return NaN; const n = parseFloat(s); return isFinite(n) ? n : NaN; }

// CSV da NOAA → estações com a leitura mais recente de cada uma
function ler(csv, agora) {
  const linhas = csv.split('\n');
  const cab = linhaCsv(linhas[0].trim());
  const col = (n) => cab.indexOf(n);
  const I = { id: col('station_id'), hora: col('observation_time'), lat: col('latitude'), lon: col('longitude'), t: col('temp_c'), d: col('dewpoint_c'),
    wd: col('wind_dir_degrees'), ws: col('wind_speed_kt'), wg: col('wind_gust_kt'), alt: col('altim_in_hg'), slp: col('sea_level_pressure_mb'), wx: col('wx_string') };
  const cobs = []; cab.forEach((n, i) => { if (n === 'sky_cover') cobs.push(i); });
  const por = new Map();
  for (let i = 1; i < linhas.length; i++) {
    const l = linhas[i].trim(); if (!l) continue;
    const c = linhaCsv(l);
    const lat = num(c[I.lat]), lon = num(c[I.lon]);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === -99.99 && lon === -99.99)) continue;
    const hora = Date.parse(c[I.hora]);
    if (!isFinite(hora) || agora - hora > VELHA || hora - agora > 3600000) continue;
    const id = c[I.id];
    const ant = por.get(id);
    if (ant && ant.hora >= hora) continue;
    const t = num(c[I.t]), d = num(c[I.d]);
    const wd = num(c[I.wd]), ws = num(c[I.ws]), wg = num(c[I.wg]);
    let p = num(c[I.slp]);
    if (!isFinite(p)) { const a = num(c[I.alt]); if (isFinite(a)) p = a * 33.8639; }
    let cob = /\b(CAVOK|NSC|SKC|CLR|NCD)\b/.test(c[0]) ? 0 : -1;
    cobs.forEach((k) => { const v = COB[c[k]]; if (v !== undefined && v > cob) cob = v; });
    const [chu, ray] = tempoPresente(c[I.wx]);
    por.set(id, { id, hora, lat, lon, t, d, wd, ws: ws * 1.852, wg: wg * 1.852, p: p > 850 && p < 1090 ? p : NaN, cob: cob >= 0 ? cob * 25 : NaN, chu, ray, wx: String(c[I.wx] || '') });
  }
  return [...por.values()];
}

const RAD = Math.PI / 180;
function dist(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// grades de 1° a partir das estações
function grades(est) {
  // valores de cada estação por grandeza (NaN = não mediu)
  const val = {
    t: (e) => e.t,
    u: (e) => (isFinite(e.ws) ? (e.ws === 0 ? 0 : isFinite(e.wd) && e.wd > 0 ? -e.ws * Math.sin(e.wd * RAD) : NaN) : NaN),
    v: (e) => (isFinite(e.ws) ? (e.ws === 0 ? 0 : isFinite(e.wd) && e.wd > 0 ? -e.ws * Math.cos(e.wd * RAD) : NaN) : NaN),
    raj: (e) => (isFinite(e.wg) ? e.wg : e.ws),
    ur: (e) => umidade(e.t, e.d),
    p: (e) => e.p,
    nuv: (e) => e.cob,
    chu: (e) => e.chu,
    ray: (e) => e.ray
  };
  const nomes = Object.keys(val);
  const V = est.map((e) => nomes.map((n) => val[n](e)));
  // estações em baldes de 5° para achar as vizinhas rápido
  const B = 5, bc = 360 / B, br = 180 / B, baldes = Array.from({ length: bc * br }, () => []);
  est.forEach((e, i) => { const bx = Math.min(bc - 1, Math.floor((e.lon + 180) / B)), by = Math.min(br - 1, Math.floor((90 - e.lat) / B)); baldes[by * bc + bx].push(i); });
  const out = {}; nomes.concat('conf').forEach((n) => { out[n] = new Uint8Array(W * H); });
  const soma = new Float64Array(nomes.length), peso = new Float64Array(nomes.length);
  for (let y = 0; y < H; y++) {
    const lat = 89.5 - y;
    const alcLat = Math.ceil(RAIO / 111 / B) + 1;
    const alcLon = Math.min(bc, Math.ceil(RAIO / (111 * Math.max(0.05, Math.cos(lat * RAD))) / B) + 1);
    const by0 = Math.floor((90 - lat) / B);
    for (let x = 0; x < W; x++) {
      const lon = -179.5 + x;
      const bx0 = Math.floor((lon + 180) / B);
      soma.fill(0); peso.fill(0);
      let dmin = Infinity;
      for (let dy = -alcLat; dy <= alcLat; dy++) {
        const by = by0 + dy; if (by < 0 || by >= br) continue;
        for (let dx = -alcLon; dx <= alcLon; dx++) {
          const bx = ((bx0 + dx) % bc + bc) % bc;
          const lista = baldes[by * bc + bx];
          for (let k = 0; k < lista.length; k++) {
            const i = lista[k], e = est[i];
            const d = dist(lat, lon, e.lat, e.lon);
            if (d > RAIO) continue;
            if (d < dmin) dmin = d;
            // perto da estação vale quase só ela; o peso cai com o quadrado da distância
            const w = 1 / Math.max(400, d * d) * (1 - d / RAIO);
            const vi = V[i];
            for (let j = 0; j < vi.length; j++) if (vi[j] === vi[j]) { soma[j] += w * vi[j]; peso[j] += w; }
          }
        }
      }
      if (dmin === Infinity) continue;
      const c = y * W + x;
      const q = dmin <= PERTO ? 0 : Math.min(1, (dmin - PERTO) / (RAIO - PERTO)), conf = 1 - q * q * (3 - 2 * q);
      if (conf <= 0) continue;
      out.conf[c] = 1 + Math.round(conf * 254);
      nomes.forEach((n, j) => {
        if (!peso[j]) return;
        const [a, b] = ESCALAS[n];
        out[n][c] = 1 + Math.round(Math.max(0, Math.min(1, (soma[j] / peso[j] - a) / (b - a))) * 254);
      });
    }
  }
  // diferença para a vizinha da esquerda em cada linha (o navegador soma de volta)
  return Buffer.concat(ORDEM.map((n) => {
    const a = out[n], d = Buffer.alloc(a.length);
    for (let i = 0; i < a.length; i++) d[i] = (a[i] - (i % W ? a[i - 1] : 0)) & 255;
    return d;
  }));
}

const r0 = (x) => (isFinite(x) ? Math.round(x) : null);

// nome dos aeroportos do Brasil (a lista que server/tempo.js já guarda); os de fora vão só com o código
let NOMES = null;
function nome(id) {
  if (!NOMES) {
    NOMES = {};
    try {
      JSON.parse(require('fs').readFileSync(path.join(path.dirname(__dirname), 'data', 'metar-estacoes.json'), 'utf8'))
        .forEach((x) => { NOMES[x.id] = 'Aeroporto de ' + String(x.nome).replace(/\s+(Intl|Airport|Arpt)\b.*$/i, '').replace(/\s+/g, ' ').trim(); });
    } catch (e) { /* sem a lista: só o código */ }
  }
  return NOMES[id] || null;
}

function montar(csv, agora) {
  const est = ler(csv, agora);
  const ult = est.reduce((m, e) => Math.max(m, e.hora), 0);
  const meta = {
    at: new Date(ult || agora).toISOString(),
    fonte: 'METAR dos aeroportos (NOAA Aviation Weather Center, domínio público)',
    w: W, h: H, escalas: ESCALAS, ordem: ORDEM,
    // [código, lat, lon, temp °C, orvalho °C, direção do vento °, vento km/h, rajada km/h, pressão hPa, nuvens %, tempo presente, minutos desde a medição, nome (só Brasil)]
    est: est.map((e) => [e.id, Math.round(e.lat * 100) / 100, Math.round(e.lon * 100) / 100, r0(e.t), r0(e.d), isFinite(e.wd) && e.ws > 0 ? r0(e.wd) : null, r0(e.ws), isFinite(e.wg) ? r0(e.wg) : null, r0(e.p), r0(e.cob), e.wx, Math.max(0, Math.round((agora - e.hora) / 60000)), nome(e.id)])
  };
  return { meta, bin: grades(est) };
}

let ITEM = null, tItem = 0, buscando = null;

async function baixar() {
  const r = await fetch(URL_CACHE, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'TempoEChuva/1.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const gz = Buffer.from(await r.arrayBuffer());
  return zlib.gunzipSync(gz).toString('utf8');
}

// devolve { json (texto), bin (Buffer), at, n, versao } — o último bom; renova por trás quando passa da validade
async function dados() {
  const agora = Date.now();
  if (ITEM && agora - tItem < VALIDADE) return ITEM;
  if (!buscando) {
    buscando = baixar().then((csv) => {
      const t0 = Date.now();
      const o = montar(csv, Date.now());
      if (o.meta.est.length < 500) throw new Error('poucas estações: ' + o.meta.est.length);
      ITEM = { json: JSON.stringify(o.meta), bin: o.bin, at: o.meta.at, n: o.meta.est.length, versao: Date.now() };
      tItem = Date.now();
      console.log('globo do tempo:', ITEM.n, 'estações em', Date.now() - t0, 'ms');
      return ITEM;
    }).catch((e) => { console.error('globo do tempo:', e.message); if (ITEM) tItem = Date.now() - VALIDADE + 60000; throw e; })
      .finally(() => { buscando = null; });
  }
  if (ITEM) { buscando.catch(() => {}); return ITEM; } // entrega o que tem e renova por trás
  return buscando;
}

module.exports = { dados, montar, ler, tempoPresente, ESCALAS, ORDEM };
