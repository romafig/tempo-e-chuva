// Gera os limites dos municípios a partir da malha de distritos do IBGE (Censo 2022):
//   - data/brasil-municipios.topojson: todos os municípios e estados do Brasil, simplificados a ~600 m,
//     para a visão do país e dos estados (vai embutido na página);
//   - data/limites/CODIGO.json: o contorno detalhado (~30 m) de cada município, que o mapa baixa
//     quando a pessoa aproxima (substitui o contorno simplificado e recorta os bairros por ele).
//
// Os dois saem de uma malha só (os municípios são a união dos distritos), simplificada com a topologia
// inteira: a divisa entre dois vizinhos é a mesma linha nos dois, sem sobrepor nem deixar buraco.
//
// Os nomes e códigos dos municípios que já existiam são mantidos (deles saem os endereços das páginas);
// municípios novos entram com o nome do IBGE.
//
// Baixe e descompacte (geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/
// malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/):
//   distritos/shp/BR/BR_distritos_CD2022.zip (226 MB)
//
// Uso:
//   node src/prep-limites.js --distritos Z/BR_distritos_CD2022.shp
// Precisa do mapshaper (npx mapshaper, ou o caminho do script na variável MAPSHAPER).
// Depois rode node src/build.js.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, execSync } = require('child_process');

const ROOT = path.dirname(__dirname);
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const SHP = arg('distritos');
if (!SHP || !fs.existsSync(SHP)) { console.error('Falta o shapefile de distritos: ' + SHP); process.exit(1); }
const DETALHE = 30, GERAL = 600; // metros

// MAPSHAPER = caminho do script do mapshaper-xl (ex.: node_modules/mapshaper/bin/mapshaper-xl), rodado com o próprio Node
function mapshaper(args) {
  if (process.env.MAPSHAPER) execFileSync(process.execPath, [process.env.MAPSHAPER, '6gb'].concat(args), { stdio: ['ignore', 'ignore', 'inherit'] });
  else execSync('npx --yes -p mapshaper@0.6.102 mapshaper-xl 6gb ' + args.map((a) => JSON.stringify(a)).join(' '), { stdio: ['ignore', 'ignore', 'inherit'] });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'limites-'));
const mun = path.join(tmp, 'mun.shp');
console.log('municípios (união dos distritos), simplificados a ' + DETALHE + ' m...');
mapshaper(['-i', SHP, 'encoding=utf8', '-filter', "CD_MUN != ''", '-dissolve', 'CD_MUN', 'copy-fields=NM_MUN,CD_UF', '-simplify', 'interval=' + DETALHE, 'keep-shapes', '-o', mun]);

console.log('contorno detalhado de cada município...');
const lim = path.join(tmp, 'lim');
fs.mkdirSync(lim);
mapshaper(['-i', mun, 'encoding=utf8', '-filter-fields', 'CD_MUN', '-rename-fields', 'id=CD_MUN', '-split', 'id', '-o', lim + path.sep, 'format=topojson', 'singles', 'quantization=20000']);

console.log('malha do Brasil a ' + GERAL + ' m...');
const br = path.join(tmp, 'brasil.json');
mapshaper(['-i', mun, 'encoding=utf8', '-simplify', 'interval=' + GERAL, 'keep-shapes', '-filter-fields', 'CD_MUN,NM_MUN,CD_UF', '-rename-layers', 'mun',
  '-dissolve', 'CD_UF', '+', 'name=estados', '-o', br, 'format=topojson', 'quantization=100000', 'target=mun,estados']);

// nomes já usados no site (endereços das páginas) valem mais que os do IBGE
const atual = path.join(ROOT, 'data', 'brasil-municipios.topojson');
const nomes = new Map();
try { JSON.parse(fs.readFileSync(atual, 'utf8')).objects.mun.geometries.forEach((g) => nomes.set(g.properties.id, g.properties.name)); } catch (e) { /* primeira vez */ }
const t = JSON.parse(fs.readFileSync(br, 'utf8'));
const novos = [];
t.objects.mun.geometries.forEach((g) => {
  const p = g.properties, id = String(p.CD_MUN), nome = nomes.get(id) || String(p.NM_MUN).trim();
  if (nomes.size && !nomes.has(id)) novos.push(id + ' ' + nome);
  g.properties = { id: id, name: nome, description: nome, uf: String(p.CD_UF) };
});
t.objects.estados.geometries.forEach((g) => { g.properties = { uf: String(g.properties.CD_UF) }; });
if (t.objects.mun.geometries.length < 5500 || t.objects.estados.geometries.length !== 27) throw new Error('malha incompleta');
fs.writeFileSync(atual, JSON.stringify(t));

const OUT = path.join(ROOT, 'data', 'limites');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
let n = 0;
fs.readdirSync(lim).forEach((f) => {
  if (!/^\d{7}\.json$/.test(f)) return;
  const z = JSON.parse(fs.readFileSync(path.join(lim, f), 'utf8'));
  const obj = Object.values(z.objects)[0];
  obj.geometries.forEach((g) => { g.properties = { id: String(g.properties.id) }; });
  fs.writeFileSync(path.join(OUT, f), JSON.stringify(z));
  n++;
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log('pronto: ' + t.objects.mun.geometries.length + ' municípios na malha do Brasil (' + t.arcs.reduce((s, a) => s + a.length, 0) + ' pontos), ' + n + ' contornos detalhados' + (novos.length ? '; municípios novos: ' + novos.join(', ') : ''));
