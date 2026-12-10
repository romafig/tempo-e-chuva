// Manda para o CRM do Preggos os cliques no anúncio do Preggos e as consultas no leitor de CNPJ dele.
//
// Lê os eventos já guardados nas visitas (data/visitas/AAAA-MM-DD.jsonl): "ad" com o anúncio do Preggos (clique) e
// "cnpj" (consulta que deu certo). A cada 5 minutos envia os que ainda não foram, em lotes, para
// POST {PREGGOS_URL}/api/v1/site/parceiro/tempoechuva com a chave PREGGOS_CRM_CHAVE. Assim os eventos antigos (de antes
// deste envio existir) também vão, e um envio que falhou é refeito na rodada seguinte. O Preggos não grava duas vezes
// o mesmo evento (cada um leva um código fixo), então reenviar não duplica.
//
// O IP da pessoa NÃO sai daqui: cidade, estado, país e provedor são calculados neste servidor (bases locais do DB-IP)
// e só o resultado vai. O visitante vai pelo código anônimo do navegador, o mesmo que o leitor de CNPJ já manda.
// Sem PREGGOS_CRM_CHAVE no .env não envia nada.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const V = require('./visitas');
const GEO = require('./geoip');
const { NOMES, sem } = require('./licitacoes');

const BASE = (process.env.PREGGOS_URL || 'https://preggos.com.br').replace(/\/$/, '');
const ESTADO = process.env.PREGGOS_CRM_ESTADO || path.join(__dirname, '..', 'data', 'central', 'preggos-crm.json');
const LOTE = 100;

const ehPreggos = (e) => (e.ev === 'ad' && /preggos/i.test(String(e.ad || ''))) || (e.ev === 'cnpj' && /^\d{14}$/.test(String(e.cnpj || '')));
// código fixo de cada evento (o mesmo a cada leitura do arquivo)
const codigo = (e) => crypto.createHash('sha256').update([e.t, e.ev, e.v, e.ip, e.ad, e.cnpj, e.p].join('|')).digest('hex').slice(0, 24);

function uf(g) {
  if (!g || g.p !== 'BR') return g ? g.e || '' : '';
  const e = String(g.e || '');
  if (NOMES[e.toUpperCase()]) return e.toUpperCase();
  return Object.keys(NOMES).find((k) => sem(NOMES[k]) === sem(e)) || e;
}
const APARELHO = { celular: 'mobile', computador: 'desktop', tablet: 'tablet' };
const corta = (s, n) => (s ? String(s).slice(0, n) : undefined);

// evento das visitas → evento do CRM (sem IP)
function montar(e) {
  const g = e.ip ? GEO.geo(e.ip) : null;
  const a = e.ip ? GEO.asn(e.ip) : null;
  const v = /^[A-Za-z0-9]{6,40}$/.test(e.v || '') ? e.v : 'semid' + codigo(e).slice(0, 12);
  const o = { id: codigo(e), tipo: e.ev === 'cnpj' ? 'cnpj' : 'clique', t: +e.t, v: v, pagina: corta(e.p, 300) };
  if (g) { o.cidade = corta(g.c, 100); o.uf = corta(uf(g), 40); if (/^[A-Z]{2}$/.test(g.p || '')) o.pais = g.p; }
  if (a && a.org) o.provedor = corta(a.org, 80);
  if (APARELHO[e.dev]) o.aparelho = APARELHO[e.dev];
  if (e.nav) o.navegador = corta(e.nav, 40);
  if (e.so) o.so = corta(e.so, 40);
  if (e.fonte) o.origem = corta(e.fonte, 100);
  if (e.ad) o.anuncio = corta(e.ad, 100);
  if (e.ev === 'cnpj') o.cnpj = e.cnpj;
  for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '') delete o[k];
  return o;
}

function lerEstado() {
  try { const j = JSON.parse(fs.readFileSync(ESTADO, 'utf8')); return { enviados: new Set(j.enviados || []), ultimo: j.ultimo || null }; } catch (e) { return { enviados: new Set(), ultimo: null }; }
}
function gravarEstado(st) {
  try {
    fs.mkdirSync(path.dirname(ESTADO), { recursive: true });
    const tmp = ESTADO + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ enviados: [...st.enviados], ultimo: st.ultimo }));
    fs.renameSync(tmp, ESTADO);
  } catch (e) { console.error('preggos-crm: não gravou o estado', e.message); }
}

// todos os eventos do Preggos guardados nas visitas, do mais antigo ao mais novo
function coletar() {
  let arqs = [];
  try { arqs = fs.readdirSync(V.DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).sort(); } catch (e) { return []; }
  const out = [];
  for (const f of arqs) {
    let txt = '';
    try { txt = fs.readFileSync(path.join(V.DIR, f), 'utf8'); } catch (e) { continue; }
    if (!/preggos|"cnpj"/i.test(txt)) continue;
    for (const l of txt.split('\n')) {
      if (!l || !/preggos|"cnpj"/i.test(l)) continue;
      let e; try { e = JSON.parse(l); } catch (x) { continue; }
      if (ehPreggos(e) && +e.t > 0) out.push(e);
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

let rodando = false;
// { pendentes, enviados, erro }
async function enviar(opc) {
  const chave = process.env.PREGGOS_CRM_CHAVE;
  if (!chave) return { erro: 'sem chave' };
  if (rodando) return { erro: 'já rodando' };
  rodando = true;
  const st = lerEstado();
  let enviados = 0;
  try {
    const lista = coletar().filter((e) => !st.enviados.has(codigo(e)));
    const f = (opc && opc.fetch) || fetch;
    for (let i = 0; i < lista.length; i += LOTE) {
      const lote = lista.slice(i, i + LOTE).map(montar);
      const r = await f(BASE + '/api/v1/site/parceiro/tempoechuva', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', authorization: 'Bearer ' + chave, 'user-agent': 'TempoEChuva/1.0 (anuncio Preggos)' },
        body: JSON.stringify({ eventos: lote }),
        signal: AbortSignal.timeout(20000)
      });
      if (!r.ok) { st.ultimo = { t: Date.now(), erro: 'HTTP ' + r.status }; return { pendentes: lista.length - i, enviados: enviados, erro: 'HTTP ' + r.status }; }
      for (const e of lote) st.enviados.add(e.id);
      enviados += lote.length;
      st.ultimo = { t: Date.now(), ok: enviados };
    }
    return { pendentes: 0, enviados: enviados };
  } catch (e) {
    st.ultimo = { t: Date.now(), erro: String(e.message || e).slice(0, 120) };
    return { enviados: enviados, erro: st.ultimo.erro };
  } finally {
    // códigos de eventos que já não existem nas visitas (arquivos apagados) saem da lista
    if (st.enviados.size > 50000) { const vivos = new Set(coletar().map(codigo)); for (const c of st.enviados) if (!vivos.has(c)) st.enviados.delete(c); }
    gravarEstado(st);
    rodando = false;
  }
}

function iniciar() {
  if (!process.env.PREGGOS_CRM_CHAVE) { console.log('preggos-crm: sem PREGGOS_CRM_CHAVE, nada é enviado ao CRM do Preggos'); return; }
  const rodar = () => enviar().then((r) => { if (r.enviados || r.erro) console.log('preggos-crm:', JSON.stringify(r)); }).catch(() => {});
  setTimeout(rodar, 60e3).unref();
  setInterval(rodar, 5 * 60e3).unref();
}

module.exports = { iniciar, enviar, coletar, montar, codigo, ehPreggos };
