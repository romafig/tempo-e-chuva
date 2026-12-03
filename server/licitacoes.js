// Radar de licitações do anúncio interativo do Preggos: pregões eletrônicos com proposta aberta, por estado e por ramo.
//
// Fonte: API pública de consulta do PNCP (Portal Nacional de Contratações Públicas, dados abertos do governo federal),
// GET /api/consulta/v1/contratacoes/proposta. Cada página demora uns 30 s para responder, então o servidor lê os
// estados em segundo plano (um estado e 3 páginas de cada vez, esperando quando o PNCP pede calma), guarda em disco e refaz a leitura a cada 3 horas. A página só recebe o
// resumo pronto do estado: quantos pregões abertos há em cada ramo e os 3 que fecham primeiro.

const fs = require('fs');
const path = require('path');

const API = 'https://pncp.gov.br/api/consulta/v1/contratacoes/proposta';
const DIR = process.env.LICITACOES_DIR || path.join(path.dirname(__dirname), 'data', 'licitacoes');
const ARQ = path.join(DIR, 'pncp.json');
const CICLO = 3 * 3600e3;

// Minas primeiro (público principal do site), depois os estados maiores
const UFS = ['MG', 'SP', 'RJ', 'PR', 'RS', 'BA', 'SC', 'GO', 'PE', 'CE', 'ES', 'DF', 'PA', 'MT', 'MS', 'MA', 'PB', 'RN', 'AL', 'PI', 'SE', 'TO', 'RO', 'AM', 'AC', 'AP', 'RR'];
const NOMES = { AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins' };

// ramos: palavras procuradas no objeto da compra (sem acento, minúsculas, começo de palavra)
const RAMOS = [
  ['saude', 'Saúde', ['medicament', 'hospital', 'saude', 'odontolog', 'laborator', 'enfermag', 'cirurg', 'farmac', 'ambulanc', 'exames', 'material medic', 'insumos medic']],
  ['obras', 'Obras', ['obra', 'pavimenta', 'reforma', 'construc', 'engenharia', 'drenagem', 'asfalt', 'edificac', 'recapeamento']],
  ['ti', 'Informática', ['informatica', 'software', 'computador', 'notebook', 'impressora', 'tecnologia da informacao', 'licenca de uso', 'rede logica', 'internet', 'sistema de gestao']],
  ['alimentos', 'Alimentação', ['aliment', 'merenda', 'refeic', 'hortifrut', 'carne', 'panificac', 'cafe', 'lanche', 'genero alimenticio', 'generos alimenticios']],
  ['limpeza', 'Limpeza', ['limpeza', 'higiene', 'higieniza', 'saneante', 'descartave', 'conservacao predial']],
  ['veiculos', 'Veículos', ['veiculo', 'combustiv', 'pneu', 'frota', 'automotiv', 'onibus', 'caminhao', 'pecas e acessorios']],
  ['eventos', 'Eventos', ['evento', 'palco', 'sonorizac', 'show', 'festividade', 'carnaval', 'tenda', 'estrutura para festa']],
  ['escritorio', 'Escritório', ['expediente', 'papelaria', 'escritorio', 'mobiliario', 'moveis', 'toner', 'cartucho']],
  ['uniformes', 'Uniformes', ['uniforme', 'vestuario', 'fardamento', 'calcado', 'epis?\\b', 'equipamento de protecao individual']]
].map(([id, nome, ks]) => ({ id, nome, re: new RegExp('\\b(' + ks.map((k) => k.replace(/ /g, '\\s+')).join('|') + ')') }));

const sem = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');

// por UF: { at, itens: [{ o: objeto, m: município, f: fim das propostas (ms), v: valor estimado, r: [ramos] }] }
let BASE = {};
let rodando = false;
const RESUMO = new Map(); // uf -> { at, json }

function enxuga(d) {
  const f = Date.parse(d.dataEncerramentoProposta || '');
  if (!isFinite(f)) return null;
  // texto mais legível: sem prefixo de sistema ("[Portal de Compras Públicas] - ") e sem tudo em MAIÚSCULAS
  let o = String(d.objetoCompra || '').replace(/\s+/g, ' ').trim().replace(/^(\[[^\]]{1,60}\]\s*[-–:]?\s*)+/, '');
  const letras = o.replace(/[^A-Za-zÀ-ÿ]/g, ''), maius = letras.replace(/[^A-ZÀ-Þ]/g, '').length;
  if (letras.length > 8 && maius / letras.length > 0.6) o = o.toLowerCase().replace(/^./, (c) => c.toUpperCase());
  if (!o) return null;
  const n = sem(o);
  return {
    o: o.slice(0, 220),
    m: String((d.unidadeOrgao && d.unidadeOrgao.municipioNome) || '').slice(0, 60),
    f,
    v: Math.max(0, +d.valorTotalEstimado || 0),
    r: RAMOS.filter((x) => x.re.test(n)).map((x) => x.id)
  };
}

// O PNCP limita pedidos (responde 429): quando isso acontece, todos os pedidos daqui esperam juntos antes de tentar de novo
let pausaAte = 0;
const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function pagina(uf, p, ate) {
  const url = API + '?dataFinal=' + ate + '&uf=' + uf + '&codigoModalidadeContratacao=6&pagina=' + p + '&tamanhoPagina=50';
  for (let i = 0; i < 8; i++) {
    while (Date.now() < pausaAte) await dorme(pausaAte - Date.now());
    try {
      const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'TempoEChuva/1.0 (radar de licitacoes)' }, signal: AbortSignal.timeout(120000) });
      if (r.status === 204) return { data: [], totalPaginas: 0 };
      if (r.ok) return await r.json();
      if (r.status === 429) { const ra = parseInt(r.headers.get('retry-after'), 10); pausaAte = Math.max(pausaAte, Date.now() + (ra > 0 ? ra * 1000 : 20000 * (i + 1))); continue; }
    } catch (e) { /* tenta de novo */ }
    await dorme(5000 * (i + 1));
  }
  throw new Error('PNCP sem resposta');
}

async function lerUf(uf) {
  const ate = ymd(Date.now() + 180 * 86400e3), itens = [];
  const p1 = await pagina(uf, 1, ate);
  const tot = Math.min(200, p1.totalPaginas | 0);
  (p1.data || []).forEach((d) => { const x = enxuga(d); if (x) itens.push(x); });
  // 3 páginas de cada vez (cada uma leva uns 30 s no PNCP)
  const fila = []; for (let p = 2; p <= tot; p++) fila.push(p);
  const trab = async () => { while (fila.length) { const pg = await pagina(uf, fila.shift(), ate); (pg.data || []).forEach((d) => { const x = enxuga(d); if (x) itens.push(x); }); } };
  await Promise.all([trab(), trab(), trab()]);
  BASE[uf] = { at: Date.now(), itens };
  RESUMO.delete(uf);
}

function salvar() {
  try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(ARQ + '.tmp', JSON.stringify(BASE)); fs.renameSync(ARQ + '.tmp', ARQ); } catch (e) { /* disco cheio ou sem permissão: segue só em memória */ }
}
function carregar() {
  try { const j = JSON.parse(fs.readFileSync(ARQ, 'utf8')); if (j && typeof j === 'object') BASE = j; } catch (e) { /* ainda não há arquivo */ }
}

// lê os estados mais velhos primeiro, um de cada vez (3 pedidos ao PNCP no máximo); grava no disco a cada estado pronto
async function ciclo() {
  if (rodando) return; rodando = true;
  try {
    const fila = UFS.filter((uf) => !BASE[uf] || Date.now() - BASE[uf].at > CICLO - 600e3).sort((a, b) => ((BASE[a] && BASE[a].at) || 0) - ((BASE[b] && BASE[b].at) || 0));
    const trab = async () => { while (fila.length) { const uf = fila.shift(); try { await lerUf(uf); salvar(); } catch (e) { /* fica para o próximo ciclo */ } } };
    await trab();
  } finally { rodando = false; }
}
function iniciar() {
  carregar();
  ciclo().catch(() => {});
  setInterval(() => ciclo().catch(() => {}), 20 * 60e3).unref();
}

// resumo curto que vai para a página
function resumo(uf, agora) {
  uf = String(uf || '').toUpperCase();
  if (!NOMES[uf]) return null;
  agora = agora || Date.now();
  const b = BASE[uf];
  if (!b) return { uf, nome: NOMES[uf], pronto: false };
  const c = RESUMO.get(uf);
  if (c && c.at === b.at && agora - c.t < 600e3) return c.d;
  const abertas = b.itens.filter((x) => x.f > agora).sort((x, y) => x.f - y.f);
  const curto = (x) => ({ o: x.o, m: x.m, f: new Date(x.f).toISOString(), v: Math.round(x.v) });
  const ramos = {};
  RAMOS.forEach((r) => { const l = abertas.filter((x) => x.r.indexOf(r.id) >= 0); ramos[r.id] = { n: l.length, top: l.slice(0, 3).map(curto) }; });
  const d = { uf, nome: NOMES[uf], pronto: true, at: new Date(b.at).toISOString(), total: abertas.length, top: abertas.slice(0, 3).map(curto), ramos, fonte: 'PNCP (pncp.gov.br), dados públicos' };
  RESUMO.set(uf, { at: b.at, t: agora, d });
  return d;
}

// para os testes
function _usar(base) { BASE = base; RESUMO.clear(); }

module.exports = { iniciar, ciclo, lerUf, resumo, enxuga, sem, RAMOS: RAMOS.map((r) => ({ id: r.id, nome: r.nome })), UFS, NOMES, _usar };
