// Cidade/estado aproximados do visitante a partir do IP, com uma base que fica no próprio servidor.
//
// Base: DB-IP "IP to City Lite" (https://db-ip.com), licença CC BY 4.0 (pede o crédito, que vai na
// página /privacidade e na central). Atualizada todo mês pela DB-IP; aqui baixamos de novo a cada ~32 dias.
// O IP do visitante nunca sai do servidor: a consulta é feita na memória, sem chamar serviço de terceiros.
//
// O arquivo da DB-IP (~85 MB, 7,7 milhões de faixas) é lido uma vez e reduzido a:
//   - Brasil: cidade + UF;   - outros países: só o país (faixas vizinhas do mesmo país viram uma só).
// Arquivos em data/geoip (fora do git): rotulos.json ({ v: 2, rot: rótulos, ll: lat/lon de cada rótulo }), v4.bin (início u32 + rótulo u32) e
// v6.bin (64 bits iniciais do IPv6 em 2×u32 + rótulo u32). A precisão de cidade é aproximada.
const fs = require('fs');
const path = require('path');
const https = require('https');
const zlib = require('zlib');
const readline = require('readline');

const DIR = process.env.GEOIP_DIR || path.join(path.dirname(__dirname), 'data', 'geoip');
const IDADE_MAX = 32 * 86400000;
const CREDITO = 'Localização aproximada por IP: DB-IP (db-ip.com), licença CC BY 4.0';

const UF = {
  'Acre': 'AC', 'Alagoas': 'AL', 'Amapá': 'AP', 'Amazonas': 'AM', 'Bahia': 'BA', 'Ceará': 'CE', 'Federal District': 'DF', 'Distrito Federal': 'DF',
  'Espírito Santo': 'ES', 'Goiás': 'GO', 'Maranhão': 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', 'Pará': 'PA',
  'Paraíba': 'PB', 'Paraná': 'PR', 'Pernambuco': 'PE', 'Piauí': 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS',
  'Rondônia': 'RO', 'Roraima': 'RR', 'Santa Catarina': 'SC', 'São Paulo': 'SP', 'Sergipe': 'SE', 'Tocantins': 'TO'
};

let base = null; // { rot: [...], ll: [lat, lon, ...], idx: Map, v4: Uint32Array, v6: Uint32Array }
let formatoVelho = false;

// ---------- IPs em números ----------
function ip4(s) {
  const p = String(s).split('.');
  if (p.length !== 4) return -1;
  let n = 0;
  for (let i = 0; i < 4; i++) { const x = +p[i]; if (!(x >= 0 && x <= 255) || p[i] === '') return -1; n = n * 256 + x; }
  return n;
}
// 64 bits iniciais do IPv6 como [alto, baixo] (u32 cada); null se inválido
function ip6(s) {
  s = String(s).toLowerCase().split('%')[0];
  if (s.indexOf(':') < 0) return null;
  if (s.indexOf('.') >= 0) return null; // ::ffff:1.2.3.4 é tratado como IPv4 antes
  const metades = s.split('::');
  if (metades.length > 2) return null;
  const a = metades[0] ? metades[0].split(':') : [];
  const b = metades.length === 2 && metades[1] ? metades[1].split(':') : [];
  const falta = 8 - a.length - b.length;
  if (falta < 0 || (metades.length === 1 && falta !== 0)) return null;
  const g = a.concat(new Array(falta).fill('0'), b);
  const n = g.slice(0, 4).map((x) => parseInt(x, 16));
  if (n.some((x) => !(x >= 0 && x <= 0xffff))) return null;
  return [n[0] * 65536 + n[1], n[2] * 65536 + n[3]];
}

// ---------- consulta ----------
function carregar() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(DIR, 'rotulos.json'), 'utf8'));
    formatoVelho = Array.isArray(j); // base de antes das coordenadas: vale até baixar de novo
    const rot = formatoVelho ? j : j.rot, ll = formatoVelho ? [] : j.ll;
    const ler = (f) => { const b = fs.readFileSync(path.join(DIR, f)); return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
    base = { rot: rot, ll: ll, idx: new Map(rot.map((r, i) => [r, i])), v4: ler('v4.bin'), v6: ler('v6.bin') };
    return true;
  } catch (e) { return false; }
}

function rotulo(i) {
  const r = base.rot[i];
  if (!r) return null;
  const p = r.split('|');
  return { c: p[0], e: p[1], p: p[2] };
}

// { c: cidade, e: UF, p: país } ou null
function geo(ip) {
  if (!base) return null;
  ip = String(ip || '').trim().replace(/^::ffff:/i, '');
  const n4 = ip4(ip);
  if (n4 >= 0) {
    const a = base.v4; let lo = 0, hi = a.length / 2 - 1, achou = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m * 2] <= n4) { achou = m; lo = m + 1; } else hi = m - 1; }
    return achou < 0 ? null : rotulo(a[achou * 2 + 1]);
  }
  const n6 = ip6(ip);
  if (!n6) return null;
  const a = base.v6; let lo = 0, hi = a.length / 3 - 1, achou = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1, h = a[m * 3], l = a[m * 3 + 1];
    if (h < n6[0] || (h === n6[0] && l <= n6[1])) { achou = m; lo = m + 1; } else hi = m - 1;
  }
  return achou < 0 ? null : rotulo(a[achou * 3 + 2]);
}

// coordenadas aproximadas [lat, lon] de um resultado de geo() (o primeiro ponto da DB-IP com esse rótulo)
function coord(g) {
  if (!base || !g) return null;
  const i = base.idx.get((g.c || '') + '|' + (g.e || '') + '|' + (g.p || ''));
  if (i === undefined || base.ll[i * 2] === undefined || base.ll[i * 2] === null) return null;
  return [base.ll[i * 2], base.ll[i * 2 + 1]];
}

// ---------- montar a base a partir do CSV da DB-IP ----------
function campos(l) {
  const out = []; let i = 0;
  while (i <= l.length) {
    if (l[i] === '"') {
      let v = ''; i++;
      while (i < l.length) { if (l[i] === '"') { if (l[i + 1] === '"') { v += '"'; i += 2; } else { i++; break; } } else v += l[i++]; }
      out.push(v); i++;
    } else { const j = l.indexOf(',', i); const k = j < 0 ? l.length : j; out.push(l.slice(i, k)); i = k + 1; }
  }
  return out;
}

// lê o CSV (stream já descompactado) e grava os arquivos em DIR
async function montar(entrada) {
  const rot = ['']; const ll = [null, null]; const idx = new Map([['', 0]]);
  let la = 0, lo = 0;
  const id = (r) => { let k = idx.get(r); if (k === undefined) { k = rot.length; rot.push(r); idx.set(r, k); ll.push(isFinite(la) ? Math.round(la * 100) / 100 : null, isFinite(lo) ? Math.round(lo * 100) / 100 : null); } return k; };
  const v4 = [], v6 = [];
  let fim4 = -1, ult4 = -1, ult6 = -1, fim6 = null;
  const rl = readline.createInterface({ input: entrada, crlfDelay: Infinity });
  for await (const l of rl) {
    if (!l) continue;
    const f = campos(l);
    if (f.length < 6) continue;
    const pais = f[3] === 'ZZ' ? '' : f[3];
    const r = !pais ? '' : pais === 'BR' ? (f[5] || '') + '|' + (UF[f[4]] || '') + '|BR' : '||' + pais;
    la = parseFloat(f[6]); lo = parseFloat(f[7]);
    const k = id(r);
    if (f[0].indexOf(':') < 0) {
      const a = ip4(f[0]), b = ip4(f[1]);
      if (a < 0 || b < 0) continue;
      if (a > fim4 + 1 && ult4 !== 0) { v4.push(fim4 + 1, 0); ult4 = 0; } // buraco sem dado
      if (k !== ult4) { v4.push(a, k); ult4 = k; }
      fim4 = b;
    } else {
      const a = ip6(f[0]), b = ip6(f[1]);
      if (!a || !b) continue;
      // a faixa começa depois do fim da anterior? marca o buraco (no nível de 64 bits)
      if (fim6 && (a[0] > fim6[0] || (a[0] === fim6[0] && a[1] > fim6[1] + 1)) && ult6 !== 0) {
        const lo = fim6[1] + 1 > 0xffffffff ? 0 : fim6[1] + 1, hi = fim6[1] + 1 > 0xffffffff ? fim6[0] + 1 : fim6[0];
        v6.push(hi, lo, 0); ult6 = 0;
      }
      if (k !== ult6) {
        // duas faixas começando no mesmo /64: fica a última
        const n = v6.length;
        if (n && v6[n - 3] === a[0] && v6[n - 2] === a[1]) { v6[n - 1] = k; } else v6.push(a[0], a[1], k);
        ult6 = k;
      }
      fim6 = b;
    }
  }
  // depois da última faixa: sem dado
  if (fim4 >= 0 && fim4 < 0xffffffff && ult4 !== 0) v4.push(fim4 + 1, 0);
  if (fim6 && !(fim6[0] === 0xffffffff && fim6[1] === 0xffffffff) && ult6 !== 0) v6.push(fim6[1] === 0xffffffff ? fim6[0] + 1 : fim6[0], fim6[1] === 0xffffffff ? 0 : fim6[1] + 1, 0);
  if (v4.length < 1000 || v6.length < 1000) throw new Error('base da DB-IP veio incompleta');
  fs.mkdirSync(DIR, { recursive: true });
  const grava = (f, dados) => { fs.writeFileSync(path.join(DIR, f + '.tmp'), dados); fs.renameSync(path.join(DIR, f + '.tmp'), path.join(DIR, f)); };
  grava('v4.bin', Buffer.from(new Uint32Array(v4).buffer));
  grava('v6.bin', Buffer.from(new Uint32Array(v6).buffer));
  grava('rotulos.json', JSON.stringify({ v: 2, rot: rot, ll: ll })); // por último: é o que marca a idade da base
  return { faixas4: v4.length / 2, faixas6: v6.length / 3, rotulos: rot.length };
}

function baixar(url) {
  return new Promise((ok, falha) => {
    const q = https.get(url, { headers: { 'user-agent': 'tempoechuva-geoip/1' }, timeout: 60000 }, (r) => {
      if (r.statusCode !== 200) { r.resume(); return falha(new Error('DB-IP respondeu ' + r.statusCode)); }
      ok(r.pipe(zlib.createGunzip()));
    });
    q.on('timeout', () => q.destroy(new Error('tempo esgotado')));
    q.on('error', falha);
  });
}

// baixa a base do mês (ou do mês anterior, se a do mês ainda não saiu) e recarrega
async function atualizar() {
  const d = new Date();
  const meses = [0, 1].map((n) => { const x = new Date(d.getFullYear(), d.getMonth() - n, 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); });
  let erro = null;
  for (const m of meses) {
    try {
      const r = await montar(await baixar('https://download.db-ip.com/free/dbip-city-lite-' + m + '.csv.gz'));
      carregar();
      console.log('geoip: base DB-IP ' + m + ' pronta (' + r.faixas4 + ' faixas IPv4, ' + r.faixas6 + ' IPv6)');
      return r;
    } catch (e) { erro = e; }
  }
  console.log('geoip: não consegui atualizar a base (' + (erro && erro.message) + ')');
  return null;
}

let rodando = false;
function idade() { if (formatoVelho) return Infinity; try { return Date.now() - fs.statSync(path.join(DIR, 'rotulos.json')).mtimeMs; } catch (e) { return Infinity; } }
// carrega o que já existe e, se faltar ou estiver velho, atualiza em segundo plano; confere 1× por dia
function iniciar() {
  carregar();
  const ver = () => {
    if (rodando || idade() < IDADE_MAX) return;
    rodando = true;
    atualizar().finally(() => { rodando = false; });
  };
  ver();
  setInterval(ver, 86400000).unref();
}

module.exports = { geo, coord, iniciar, atualizar, montar, carregar, ip4, ip6, campos, CREDITO, pronto: () => !!base };
