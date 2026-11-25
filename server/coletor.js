// Coletor de avisos do INMET.
//
// A cada N minutos (padrão: de minuto em minuto) busca https://apiprevmet3.inmet.gov.br/avisos/ativos e grava em data/avisos/:
//   atual.json            última resposta da API, com { coletadoEm, hoje, futuro }
//   historico.json        todos os avisos vistos nos últimos DIAS dias (inclusive os que já acabaram),
//                         um por aviso (a versão mais nova de cada id_aviso). A página usa para voltar no tempo.
//   snapshots/AAAA-MM-DD/HHMM.json.gz   cópia compactada da resposta, só quando ela muda
//
// Uso:
//   node server/coletor.js                 roda sem parar, de minuto em minuto
//   node server/coletor.js --min 5         de 5 em 5 minutos
//   node server/coletor.js --uma-vez       uma coleta só (para o Agendador de Tarefas / cron)
//   node server/coletor.js --so-rios       só os rios da ANA (o coletor chama sozinho, em segundo plano)
// Depois de cada coleta do INMET envia as notificações push (server/push.js).
// Também grava os alertas do CEMADEN (a cada coleta), uma cópia dos pluviômetros do CEMADEN (no máximo a cada 10 min)
// e os níveis de rio da ANA (server/ana.js). Os rios demoram (até ANA_MIN minutos por rodada), então rodam num
// processo separado, no máximo a cada ANA_INTERVALO minutos, sem atrasar a coleta de minuto em minuto.
// Variáveis: COLETOR_MIN (minutos), COLETOR_DIAS (dias de histórico, padrão 7), COLETOR_DIR (pasta de saída),
// ANA_MIN (minutos máximos por rodada de rios, padrão 8), ANA_INTERVALO (minutos entre rodadas, padrão 30).
// --sem-rios pula a ANA.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const API = 'https://apiprevmet3.inmet.gov.br/avisos/ativos';
const CEM_ALERTAS = 'https://painelalertas.cemaden.gov.br/wsAlertas2';
const CEM_PLUV = 'https://resources.cemaden.gov.br/dados/311_24.json';
const { coletarRios } = require('./ana');
const ANA_MIN = Math.max(0.5, parseFloat(process.env.ANA_MIN || '8'));
const ANA_INTERVALO = Math.max(5, parseFloat(process.env.ANA_INTERVALO || '30'));
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const MIN = Math.max(1, parseFloat(arg('min') || process.env.COLETOR_MIN || '1'));
const DIAS = Math.max(1, parseFloat(process.env.COLETOR_DIAS || '7'));
const DIR = process.env.COLETOR_DIR || path.join(path.dirname(__dirname), 'data', 'avisos');

const log = (...a) => console.log(new Date().toISOString(), ...a);

// grava de forma atômica: escreve num temporário e renomeia, para a página nunca ler arquivo pela metade
function gravar(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

// "AAAA-MM-DD HH:MM" no horário de Brasília -> ms
function parseBR(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]) : NaN;
}

// junta a resposta nova ao histórico: um registro por id_aviso, guardando a sequência mais nova
function juntar(hist, resposta, agora) {
  const porAviso = new Map(hist.map((a) => [String(a.id_aviso || a.id), a]));
  ['hoje', 'futuro'].forEach((k) => (resposta[k] || []).forEach((a) => {
    if (!a || a.id == null) return;
    const chave = String(a.id_aviso || a.id);
    const velho = porAviso.get(chave);
    if (velho && (velho.id_sequencia || 0) > (a.id_sequencia || 0)) { velho.vistoUltimo = agora; return; }
    const { icone, ...resto } = a; // o ícone em base64 só pesa
    porAviso.set(chave, Object.assign(resto, { vistoPrimeiro: velho ? velho.vistoPrimeiro : agora, vistoUltimo: agora }));
  }));
  const limite = Date.parse(agora) - DIAS * 86400000;
  return [...porAviso.values()].filter((a) => !(parseBR(a.fim) < limite));
}

// o log cresce rápido de minuto em minuto: passou de 5 MB, fica só o último 1 MB
function aparaLog() {
  const f = path.join(DIR, 'coletor.log');
  try {
    const st = fs.statSync(f);
    if (st.size < 5 * 1024 * 1024) return;
    const fd = fs.openSync(f, 'r');
    const buf = Buffer.alloc(1024 * 1024);
    fs.readSync(fd, buf, 0, buf.length, st.size - buf.length);
    fs.closeSync(fd);
    const txt = buf.toString('utf8');
    fs.writeFileSync(f, txt.slice(txt.indexOf('\n') + 1));
  } catch (e) { /* sem log ainda */ }
}

let coletando = false;
async function coletar() {
  if (coletando) { log('coleta anterior ainda em andamento, pulando'); return false; }
  coletando = true;
  try { return await coletarUmaVez(); } finally { coletando = false; }
}

async function coletarUmaVez() {
  const t0 = Date.now();
  aparaLog();
  let resposta;
  try {
    const r = await fetch(API, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(40000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    resposta = await r.json();
    if (!resposta || !Array.isArray(resposta.hoje) || !Array.isArray(resposta.futuro)) throw new Error('resposta sem hoje/futuro');
  } catch (e) {
    log('falhou:', e.message, '(os arquivos anteriores continuam)');
    return false;
  }
  const agora = new Date().toISOString();
  gravar(path.join(DIR, 'atual.json'), JSON.stringify({ coletadoEm: agora, hoje: resposta.hoje, futuro: resposta.futuro }));

  const fh = path.join(DIR, 'historico.json');
  let hist = [], desde = agora, ult = null;
  try { const old = JSON.parse(fs.readFileSync(fh, 'utf8')); hist = old.avisos || []; desde = old.desde || agora; ult = old.atualizadoEm; } catch (e) { hist = []; }
  hist = juntar(hist, resposta, agora);
  // "desde": primeira coleta. Antes disso o histórico pode não ter avisos que já tinham acabado.
  // Se a coleta parou por muito tempo (3 intervalos, no mínimo 20 min), recomeça a contagem (o buraco não tem dados confiáveis).
  if (ult && Date.parse(agora) - Date.parse(ult) > Math.max(3 * MIN, 20) * 60000) desde = agora;
  const limite = new Date(Date.parse(agora) - DIAS * 86400000).toISOString();
  if (desde < limite) desde = limite;
  gravar(fh, JSON.stringify({ atualizadoEm: agora, desde: desde, dias: DIAS, avisos: hist }));

  const br = new Date(Date.now() - 3 * 3600000).toISOString(); // horário de Brasília no nome do arquivo
  // cópia só quando a resposta mudou (de minuto em minuto, quase sempre é igual)
  const txt = JSON.stringify(resposta);
  const assinatura = crypto.createHash('sha1').update(txt).digest('hex');
  const fAss = path.join(DIR, 'snapshot-ultima.sha1');
  let antes = '';
  try { antes = fs.readFileSync(fAss, 'utf8'); } catch (e) { /* primeira vez */ }
  if (assinatura !== antes) {
    gravar(path.join(DIR, 'snapshots', br.slice(0, 10), br.slice(11, 13) + br.slice(14, 16) + '.json.gz'), zlib.gzipSync(txt));
    gravar(fAss, assinatura);
  }
  // apaga as pastas de cópias mais antigas que o período de histórico
  const corte = new Date(Date.now() - 3 * 3600000 - DIAS * 86400000).toISOString().slice(0, 10);
  try {
    fs.readdirSync(path.join(DIR, 'snapshots')).forEach((d) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < corte) fs.rmSync(path.join(DIR, 'snapshots', d), { recursive: true, force: true });
    });
  } catch (e) { /* sem pasta ainda */ }

  log('ok:', resposta.hoje.length, 'hoje,', resposta.futuro.length, 'futuro,', hist.length, 'no histórico,', Date.now() - t0, 'ms', assinatura === antes ? '(sem mudança)' : '(mudou)');
  // notificações push para quem pediu alerta do bairro/cidade (só avisos novos ou que ficaram mais graves)
  try { await require('./push').enviarAlertas(DIR, log); } catch (e) { log('push falhou:', e.message); }
  await coletarCemaden(br);
  if (!process.argv.includes('--sem-rios')) iniciarRios();
  return true;
}

// CEMADEN: alertas de risco (deslizamento, inundação) e chuva medida pelos pluviômetros.
// Os alertas vão para cemaden-alertas.json (a página do site lê, porque o CEMADEN não libera leitura pelo navegador).
// Os pluviômetros a página lê direto do CEMADEN; aqui só guardamos uma cópia compactada, no máximo a cada 10 min.
async function coletarCemaden(br) {
  let alertas = null;
  try {
    const r = await fetch(CEM_ALERTAS, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j || !Array.isArray(j.alertas)) throw new Error('resposta sem alertas');
    gravar(path.join(DIR, 'cemaden-alertas.json'), JSON.stringify({ coletadoEm: new Date().toISOString(), atualizado: j.atualizado, alertas: j.alertas }));
    alertas = j.alertas;
    log('cemaden alertas:', j.alertas.length);
  } catch (e) { log('cemaden alertas falhou:', e.message); }
  const fPluv = path.join(DIR, 'snapshot-ultima-pluv.txt');
  let ultPluv = 0;
  try { ultPluv = fs.statSync(fPluv).mtimeMs; } catch (e) { /* primeira vez */ }
  if (Date.now() - ultPluv < 10 * 60000) return alertas;
  try {
    const r = await fetch(CEM_PLUV, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const t = await r.text();
    const d = JSON.parse(t.replace(/^[^([]*\(/, '').replace(/\)\s*;?\s*$/, ''));
    const est = (Array.isArray(d) ? d[0] : d).estacao;
    if (!Array.isArray(est)) throw new Error('formato inesperado');
    gravar(path.join(DIR, 'snapshots', br.slice(0, 10), br.slice(11, 13) + br.slice(14, 16) + '-cemaden-pluv.json.gz'), zlib.gzipSync(t));
    gravar(fPluv, new Date().toISOString());
    log('cemaden pluviômetros:', est.length);
  } catch (e) { log('cemaden pluviômetros falhou:', e.message); }
  return alertas;
}

/* ---------- rios da ANA, em processo separado ---------- */

const LOCK = () => path.join(DIR, 'ana-rios.lock');

// municípios com aviso de chuva forte valendo agora (INMET Perigo/Grande Perigo) ou alerta do CEMADEN
function prioridadeRios() {
  const prioridade = new Set();
  const T = Date.now();
  try {
    const j = JSON.parse(fs.readFileSync(path.join(DIR, 'atual.json'), 'utf8'));
    ['hoje', 'futuro'].forEach((k) => (j[k] || []).forEach((a) => {
      if (!/chuva|tempestade|granizo/i.test(a.descricao || '') || (a.id_severidade || 0) < 7) return;
      if (!(parseBR(a.inicio) <= T && T < parseBR(a.fim))) return;
      String(a.geocodes || '').split(',').forEach((g) => { if (/^\d{7}$/.test(g.trim())) prioridade.add(g.trim()); });
    }));
  } catch (e) { /* sem avisos ainda */ }
  try {
    const j = JSON.parse(fs.readFileSync(path.join(DIR, 'cemaden-alertas.json'), 'utf8'));
    (j.alertas || []).forEach((a) => { if (a.codibge) prioridade.add(String(a.codibge)); });
  } catch (e) { /* sem alertas */ }
  return prioridade;
}

// já está na hora de buscar rios, e nenhuma rodada está em andamento? dispara um processo separado e segue
function iniciarRios() {
  let ult = 0, trava = 0;
  try { ult = fs.statSync(path.join(DIR, 'ana-rios.json')).mtimeMs; } catch (e) { /* nunca rodou */ }
  try { trava = fs.statSync(LOCK()).mtimeMs; } catch (e) { /* livre */ }
  if (Date.now() - ult < ANA_INTERVALO * 60000) return;
  if (Date.now() - trava < (ANA_MIN + 5) * 60000) return;
  try { fs.writeFileSync(LOCK(), String(process.pid)); } catch (e) { return; }
  const filho = require('child_process').spawn(process.execPath, [__filename, '--so-rios'], {
    detached: true, stdio: 'ignore', windowsHide: true, env: process.env
  });
  filho.unref();
  log('ana rios: rodada iniciada em segundo plano (pid ' + filho.pid + ')');
}

async function soRios() {
  const logRios = (...a) => { try { fs.appendFileSync(path.join(DIR, 'coletor.log'), new Date().toISOString() + ' ' + a.join(' ') + '\n'); } catch (e) { /* ignore */ } };
  try { fs.writeFileSync(LOCK(), String(process.pid)); } catch (e) { /* ignore */ }
  try { await coletarRios(DIR, prioridadeRios(), ANA_MIN * 60000, logRios); } catch (e) { logRios('ana rios falhou:', e.message); }
  try { fs.unlinkSync(LOCK()); } catch (e) { /* ignore */ }
}

module.exports = { coletar, juntar, parseBR, prioridadeRios };

if (require.main === module) {
  if (process.argv.includes('--so-rios')) {
    soRios().then(() => process.exit(0));
  } else if (process.argv.includes('--uma-vez')) {
    coletar().then((ok) => process.exit(ok ? 0 : 1));
  } else {
    log('coletor: a cada', MIN, 'min, histórico de', DIAS, 'dias, em', DIR);
    coletar();
    setInterval(coletar, MIN * 60000);
  }
}
