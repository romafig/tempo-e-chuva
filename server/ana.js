// Níveis de rio da ANA (telemetria), para o coletor.
//
// O serviço público http://telemetriaws1.ana.gov.br/ServiceANA.asmx só entrega leituras de uma estação por vez
// (vários segundos cada). Por isso cada coleta busca só estações prioritárias, com limite de tempo:
//   1. estações de rio em municípios com aviso de chuva do INMET (Perigo ou Grande Perigo) ou alerta do CEMADEN;
//   2. estações de rio nas capitais;
//   3. o resto, em rodízio, se sobrar tempo.
// Ficam de fora represas (PCH, UHE, açude, barragem, reservatório), cujo nível não indica cheia.
// Saída: data/avisos/ana-rios.json { coletadoEm, estacoes: [{ cod, nome, rio, ibge, lat, lon, nivel, quando, var24, chuva24 }] }
// nivel e var24 em cm; quando em "AAAA-MM-DD HH:MM" (horário da ANA, Brasília).
const fs = require('fs');
const path = require('path');

const WS = 'http://telemetriaws1.ana.gov.br/ServiceANA.asmx/';
const ROOT = path.dirname(__dirname);
const CAPS = '1100205 1200401 1302603 1400100 1501402 1600303 1721000 2111300 2211001 2304400 2408102 2507507 2611606 2704302 2800308 2927408 3106200 3205309 3304557 3550308 4106902 4205407 4314902 5002704 5103403 5208707 5300108'.split(' ');
const UF = { RO: '11', AC: '12', AM: '13', RR: '14', PA: '15', AP: '16', TO: '17', MA: '21', PI: '22', CE: '23', RN: '24', PB: '25', PE: '26', AL: '27', SE: '28', BA: '29', MG: '31', ES: '32', RJ: '33', SP: '35', PR: '41', SC: '42', RS: '43', MS: '50', MT: '51', GO: '52', DF: '53' };
const REPRESA = /^(PCH|UHE|CGH|AÇUDE|ACUDE|BARRAGEM|RESERVAT|AHE|UTE)\b|BARRAMENTO|MONTANTE|JUSANTE|RESERVAT/i;

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

async function texto(url, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); } finally { clearTimeout(t); }
}

const campo = (xml, k) => { const m = new RegExp('<' + k + '>([^<]*)</' + k + '>').exec(xml); return m ? m[1].trim() : ''; };

// nome do município + UF da ANA ("BLUMENAU-SC") -> código IBGE, usando os nomes do mapa
let porNome = null;
function ibgeDe(munUf) {
  if (!porNome) {
    porNome = {};
    const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'brasil-municipios.topojson'), 'utf8'));
    t.objects.mun.geometries.forEach((g) => { porNome[g.properties.uf + '|' + norm(g.properties.name)] = g.properties.id; });
  }
  const m = /^(.*)-([A-Z]{2})$/.exec(String(munUf || '').trim());
  return m && UF[m[2]] ? porNome[UF[m[2]] + '|' + norm(m[1])] || null : null;
}

async function listaEstacoes(dir) {
  // a lista muda pouco: guarda por 7 dias
  const cache = path.join(dir, 'ana-estacoes.json');
  try { const c = JSON.parse(fs.readFileSync(cache, 'utf8')); if (Date.now() - Date.parse(c.em) < 7 * 86400000) return c.estacoes; } catch (e) { /* sem cache */ }
  const x = await texto(WS + 'ListaEstacoesTelemetricas?statusEstacoes=0&origem=0', 120000);
  const est = [];
  for (const m of x.matchAll(/<Table [\s\S]*?<\/Table>/g)) {
    const t = m[0], rio = campo(t, 'NomeRio'), nome = campo(t, 'NomeEstacao');
    if (!rio || REPRESA.test(nome)) continue;
    const lat = parseFloat(campo(t, 'Latitude')), lon = parseFloat(campo(t, 'Longitude'));
    if (!isFinite(lat) || !isFinite(lon)) continue;
    est.push({ cod: campo(t, 'CodEstacao'), nome: nome, rio: rio, ibge: ibgeDe(campo(t, 'Municipio-UF')), lat: lat, lon: lon });
  }
  fs.writeFileSync(cache, JSON.stringify({ em: new Date().toISOString(), estacoes: est }));
  return est;
}

const dataBR = (d) => String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear();

async function leituras(cod) {
  const agora = new Date(Date.now() - 3 * 3600000), ontem = new Date(agora.getTime() - 86400000);
  const x = await texto(WS + 'DadosHidrometeorologicos?codEstacao=' + cod + '&dataInicio=' + dataBR(ontem) + '&dataFim=' + dataBR(agora), 25000);
  const L = [];
  for (const m of x.matchAll(/<DadosHidrometereologicos [\s\S]*?<\/DadosHidrometereologicos>/g)) {
    const quando = campo(m[0], 'DataHora').slice(0, 16), nivel = parseFloat(campo(m[0], 'Nivel')), chuva = parseFloat(campo(m[0], 'Chuva'));
    if (quando) L.push({ quando: quando, nivel: isFinite(nivel) ? nivel : null, chuva: isFinite(chuva) ? chuva : null });
  }
  L.sort((a, b) => (a.quando < b.quando ? 1 : -1)); // mais nova primeiro
  const comNivel = L.filter((l) => l.nivel != null);
  if (!comNivel.length) return null;
  const novo = comNivel[0];
  const tNovo = Date.parse(novo.quando.replace(' ', 'T') + ':00-03:00');
  // nível de ~24 h antes (o mais perto de 24 h, aceitando 18 a 30 h)
  let velho = null, melhor = Infinity;
  comNivel.forEach((l) => { const h = (tNovo - Date.parse(l.quando.replace(' ', 'T') + ':00-03:00')) / 3600000; if (h >= 18 && h <= 30 && Math.abs(h - 24) < melhor) { melhor = Math.abs(h - 24); velho = l; } });
  const chuvas = L.filter((l) => l.chuva != null && tNovo - Date.parse(l.quando.replace(' ', 'T') + ':00-03:00') <= 86400000);
  return { nivel: novo.nivel, quando: novo.quando, var24: velho ? Math.round(novo.nivel - velho.nivel) : null, chuva24: chuvas.length ? Math.round(chuvas.reduce((s, l) => s + l.chuva, 0) * 10) / 10 : null };
}

// prioridade: Set de códigos IBGE com aviso/alerta. limiteMs: tempo máximo desta coleta.
async function coletarRios(dir, prioridade, limiteMs, log) {
  const t0 = Date.now();
  const est = await listaEstacoes(dir);
  const arq = path.join(dir, 'ana-rios.json');
  let antigo = { estacoes: [], rodizio: 0 };
  try { antigo = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { /* primeira vez */ }
  const porCod = new Map((antigo.estacoes || []).map((e) => [e.cod, e]));
  // estações que não devolveram nível ficam 24 h fora da fila (o serviço é lento; o tempo vai para as que respondem)
  const vazias = antigo.vazias || {};
  Object.keys(vazias).forEach((c) => { if (Date.now() - Date.parse(vazias[c]) > 86400000) delete vazias[c]; });
  const capSet = new Set(CAPS);
  const p1 = est.filter((e) => e.ibge && prioridade.has(e.ibge));
  const p2 = est.filter((e) => e.ibge && capSet.has(e.ibge) && !prioridade.has(e.ibge));
  const resto = est.filter((e) => !(e.ibge && (prioridade.has(e.ibge) || capSet.has(e.ibge))));
  const ini = (antigo.rodizio || 0) % Math.max(1, resto.length);
  const fila = p1.concat(p2, resto.slice(ini), resto.slice(0, ini)).filter((e) => !vazias[e.cod]);
  let feitas = 0, ok = 0, i = 0, rodizio = ini;
  const PAR = 4;
  while (i < fila.length && Date.now() - t0 < limiteMs) {
    const lote = fila.slice(i, i + PAR);
    i += lote.length;
    await Promise.all(lote.map(async (e) => {
      try {
        const r = await leituras(e.cod);
        feitas++;
        if (r) { ok++; porCod.set(e.cod, Object.assign({}, e, r, { lido: new Date().toISOString() })); } else vazias[e.cod] = new Date().toISOString();
      } catch (err) { feitas++; vazias[e.cod] = new Date().toISOString(); }
    }));
    if (i > p1.length + p2.length) rodizio = (ini + (i - p1.length - p2.length)) % Math.max(1, resto.length);
  }
  // descarta leituras com mais de 36 h
  const limite = Date.now() - 36 * 3600000;
  const estacoes = [...porCod.values()].filter((e) => Date.parse(e.quando.replace(' ', 'T') + ':00-03:00') > limite);
  const tmp = arq + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ coletadoEm: new Date().toISOString(), rodizio: rodizio, estacoes: estacoes, vazias: vazias }));
  fs.renameSync(tmp, arq);
  log('ana rios:', feitas, 'consultadas (' + p1.length + ' prioritárias, ' + p2.length + ' capitais),', ok, 'com nível,', estacoes.length, 'no arquivo,', Math.round((Date.now() - t0) / 1000) + ' s');
}

module.exports = { coletarRios, leituras, ibgeDe };
