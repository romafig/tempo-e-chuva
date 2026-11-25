// Gera data/zonas/CODIGO_MUNICIPIO.json (um TopoJSON por município) a partir das malhas do IBGE, Censo 2022.
//
// Para cada município usa, nesta ordem:
//   1. bairros oficiais (k = "b"), se o município tiver;
//   2. subdistritos (k = "s"), se tiver 2 ou mais;
//   3. distritos (k = "d"), se tiver 2 ou mais.
// Municípios com um distrito só ficam sem arquivo (o mapa mostra a cidade inteira).
//
// Baixe e descompacte (geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/
// malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/):
//   bairros/shp/BR/BR_bairros_CD2022.zip          (26 MB)
//   subdistritos/shp/BR/BR_subdistritos_CD2022.zip (229 MB)
//   distritos/shp/BR/BR_distritos_CD2022.zip       (226 MB)
//
// Uso:
//   node src/prep-zonas.js --bairros X/BR_bairros_CD2022.shp --subdistritos Y/BR_subdistritos_CD2022.shp --distritos Z/BR_distritos_CD2022.shp
// Precisa do mapshaper (npx mapshaper, ou o caminho do executável na variável MAPSHAPER).
// Depois rode node src/build.js para embutir as zonas no tempo-e-chuva.html.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, execSync } = require('child_process');

const ROOT = path.dirname(__dirname);
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const SRC = { b: arg('bairros'), s: arg('subdistritos'), d: arg('distritos') };
Object.entries(SRC).forEach(([k, p]) => { if (!p || !fs.existsSync(p)) { console.error('Falta o shapefile de ' + { b: 'bairros', s: 'subdistritos', d: 'distritos' }[k] + ': ' + p); process.exit(1); } });
const OUT = path.join(ROOT, 'data', 'zonas');

// código e nome de cada camada, e quanto simplificar (metros)
const LAYERS = {
  b: { code: 'CD_BAIRRO', name: 'NM_BAIRRO', interval: 25 },
  s: { code: 'CD_SUBDIST', name: 'NM_SUBDIST', interval: 60 },
  d: { code: 'CD_DIST', name: 'NM_DIST', interval: 200 }
};

// MAPSHAPER = caminho do script do mapshaper (ex.: node_modules/mapshaper/bin/mapshaper), rodado com o próprio Node, sem shell
function mapshaper(args) {
  if (process.env.MAPSHAPER) execFileSync(process.execPath, [process.env.MAPSHAPER].concat(args), { stdio: ['ignore', 'ignore', 'inherit'] });
  else execSync('npx --yes mapshaper@0.6.102 ' + args.map((a) => JSON.stringify(a)).join(' '), { stdio: ['ignore', 'ignore', 'inherit'] });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zonas-'));
const per = {}; // camada -> { municipio -> caminho do arquivo }
Object.entries(LAYERS).forEach(([k, L]) => {
  const dir = path.join(tmp, k);
  fs.mkdirSync(dir);
  console.log('camada', k, '...');
  mapshaper([
    '-i', SRC[k], 'encoding=utf8',
    '-filter', "CD_MUN != '' && " + L.code + " != '' && " + L.name + " != ''",
    '-filter-fields', L.code + ',' + L.name + ',CD_MUN',
    '-rename-fields', 'b=' + L.code + ',n=' + L.name + ',m=CD_MUN',
    '-simplify', 'interval=' + L.interval, 'keep-shapes',
    '-split', 'm',
    '-o', dir + path.sep, 'format=topojson', 'singles', 'quantization=20000'
  ]);
  per[k] = {};
  fs.readdirSync(dir).forEach((f) => { const m = /^(\d{7})\.json$/.exec(f); if (m) per[k][m[1]] = path.join(dir, f); });
  console.log('  municípios:', Object.keys(per[k]).length);
});

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const count = { b: 0, s: 0, d: 0 }, zonas = { b: 0, s: 0, d: 0 };
const muns = new Set([].concat(...Object.values(per).map((o) => Object.keys(o))));
muns.forEach((mun) => {
  for (const k of ['b', 's', 'd']) {
    const f = per[k][mun];
    if (!f) continue;
    const t = JSON.parse(fs.readFileSync(f, 'utf8'));
    const obj = Object.values(t.objects)[0];
    obj.geometries = obj.geometries.filter((g) => g.properties && g.properties.n);
    if (k !== 'b' && obj.geometries.length < 2) continue;
    if (!obj.geometries.length) continue;
    obj.geometries.forEach((g) => { g.properties = { b: String(g.properties.b), n: String(g.properties.n).trim(), k: k }; });
    fs.writeFileSync(path.join(OUT, mun + '.json'), JSON.stringify(t));
    count[k]++; zonas[k] += obj.geometries.length;
    break;
  }
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log('pronto:', count.b, 'municípios com bairros (' + zonas.b + '),', count.s, 'com subdistritos (' + zonas.s + '),', count.d, 'com distritos (' + zonas.d + ')');
