// Notificações push ("alerta de temporal no seu bairro"), sem dependências: Web Push (RFC 8030),
// criptografia aes128gcm (RFC 8291) e identificação VAPID (RFC 8292), com o crypto do Node.
//
// Arquivos em data/push/ (fora do que o servidor publica):
//   vapid.json        par de chaves do site (gerado na primeira vez; não apague, ou as inscrições param)
//   inscricoes.json   { [hash do endpoint]: { endpoint, keys: {p256dh, auth}, lugares: [codigo...], criado } }
//   enviados.json     { [hash]: { [lugar]: { [id_aviso]: nivel } } }  para não avisar duas vezes a mesma coisa
// Só guardamos o endereço de entrega do navegador e os lugares escolhidos: nenhum dado pessoal.
//
// Envio: depois de cada coleta, cada inscrito recebe uma notificação por aviso do INMET novo (chuva, calor, vento, frio...) ou que ficou
// mais grave) de nível Perigo ou Grande Perigo que cobre o lugar escolhido e ainda não acabou.
// Variáveis: PUSH_DIR (pasta), PUSH_CONTATO (mailto: ou https: do responsável, pedido pelos serviços de push),
// SITE_URL (endereço público do site, para o link da notificação), PUSH_NIVEL (nível mínimo, padrão 2).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const L = require('./lugares');

const DIR = process.env.PUSH_DIR || path.join(path.dirname(__dirname), 'data', 'push');
const NIVEL = Math.min(3, Math.max(1, parseInt(process.env.PUSH_NIVEL || '2', 10)));
const MAX_LUGARES = 20;
const MAX_INSCRICOES = 500000;

const b64u = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 32);

function lerJSON(f, padrao) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return padrao; } }
function gravarJSON(f, o) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(o));
  fs.renameSync(f + '.tmp', f);
}

/* ---------- VAPID ---------- */

let VAPID = null;
function vapid() {
  if (VAPID) return VAPID;
  const f = path.join(DIR, 'vapid.json');
  let v = lerJSON(f, null);
  if (!v || !v.publica || !v.privada) {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    v = { publica: b64u(ecdh.getPublicKey()), privada: b64u(ecdh.getPrivateKey()), criado: new Date().toISOString() };
    gravarJSON(f, v);
  }
  const pub = unb64u(v.publica);
  const key = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: v.privada, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) }, format: 'jwk' });
  VAPID = { publica: v.publica, key: key };
  return VAPID;
}

function contato() {
  const c = process.env.PUSH_CONTATO || process.env.SITE_URL || '';
  return /^(mailto:|https:)/.test(c) ? c : 'https://tempo-e-chuva.invalid';
}

function cabecalhoVapid(endpoint) {
  const v = vapid();
  const aud = new URL(endpoint).origin;
  const h = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const p = b64u(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contato() }));
  const sig = crypto.sign('sha256', Buffer.from(h + '.' + p), { key: v.key, dsaEncoding: 'ieee-p1363' });
  return 'vapid t=' + h + '.' + p + '.' + b64u(sig) + ', k=' + v.publica;
}

/* ---------- criptografia (RFC 8291, aes128gcm) ---------- */

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

// devolve o corpo cifrado. salt e asPriv só são passados nos testes (vetor do RFC 8291).
function cifrar(payload, p256dh, auth, salt, asPriv) {
  const ua = unb64u(p256dh), sec = unb64u(auth);
  const ecdh = crypto.createECDH('prime256v1');
  if (asPriv) ecdh.setPrivateKey(unb64u(asPriv)); else ecdh.generateKeys();
  const as = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(ua);
  const prkKey = hmac(sec, shared);
  const ikm = hmac(prkKey, Buffer.concat([Buffer.from('WebPush: info\0'), ua, as, Buffer.from([1])]));
  salt = salt ? unb64u(salt) : crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([as.length]), as, ct]);
}

async function enviar(insc, dados, ttl) {
  const corpo = cifrar(JSON.stringify(dados), insc.keys.p256dh, insc.keys.auth);
  const r = await fetch(insc.endpoint, {
    method: 'POST',
    headers: {
      'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream',
      ttl: String(ttl || 6 * 3600), urgency: 'high', authorization: cabecalhoVapid(insc.endpoint)
    },
    body: corpo,
    signal: AbortSignal.timeout(15000)
  });
  return r.status;
}

/* ---------- inscrições ---------- */

const arqInsc = () => path.join(DIR, 'inscricoes.json');

function lugarValido(cod) {
  cod = String(cod || '');
  if (/^\d{7}$/.test(cod)) return !!L.lugares().byId[cod];
  if (/^\d{9,}$/.test(cod)) return !!L.bairroPorCodigo(cod);
  return false;
}

function endpointValido(e) {
  try { const u = new URL(e); return u.protocol === 'https:' && e.length < 1000; } catch (err) { return false; }
}

function inscrever(corpo) {
  const s = corpo && corpo.inscricao, lugar = String(corpo && corpo.lugar || '');
  if (!s || !endpointValido(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth) return { ok: false, erro: 'inscrição inválida' };
  if (unb64u(s.keys.p256dh).length !== 65 || unb64u(s.keys.auth).length !== 16) return { ok: false, erro: 'chaves inválidas' };
  if (!lugarValido(lugar)) return { ok: false, erro: 'lugar inválido' };
  const todas = lerJSON(arqInsc(), {});
  const k = hash(s.endpoint);
  const atual = todas[k] || { endpoint: s.endpoint, lugares: [], criado: new Date().toISOString() };
  if (!todas[k] && Object.keys(todas).length >= MAX_INSCRICOES) return { ok: false, erro: 'limite de inscrições' };
  atual.keys = { p256dh: String(s.keys.p256dh), auth: String(s.keys.auth) };
  if (!atual.lugares.includes(lugar)) atual.lugares.push(lugar);
  atual.lugares = atual.lugares.slice(-MAX_LUGARES);
  todas[k] = atual;
  gravarJSON(arqInsc(), todas);
  return { ok: true, lugares: atual.lugares.length };
}

function cancelar(corpo) {
  const e = corpo && corpo.endpoint, lugar = corpo && corpo.lugar ? String(corpo.lugar) : null;
  const todas = lerJSON(arqInsc(), {});
  const k = hash(e);
  if (!todas[k]) return { ok: true };
  if (lugar) todas[k].lugares = todas[k].lugares.filter((x) => x !== lugar);
  if (!lugar || !todas[k].lugares.length) delete todas[k];
  gravarJSON(arqInsc(), todas);
  return { ok: true };
}

/* ---------- envio depois da coleta ---------- */

function nomeDe(cod) {
  if (/^\d{7}$/.test(cod)) { const m = L.lugares().byId[cod]; return m ? { nome: m.nome + ' - ' + m.sigla, url: m.url, lugar: m } : null; }
  const b = L.bairroPorCodigo(cod);
  return b ? { nome: b.nome + ', ' + b.mun.nome + ' - ' + b.mun.sigla, url: b.url, lugar: b } : null;
}

// avisos que valem agora ou ainda vão valer (não acabaram) para o lugar, a partir do nível mínimo
function avisosPendentes(lugar, lista, agora) {
  const id = lugar.mun ? lugar.mun.id : lugar.id;
  return lista.filter((a) => a.lv >= NIVEL && a.t1 > agora && a.t0 < agora + 48 * 3600000 && a.idSet.has(id) && (!lugar.mun || L.cobre(a.poly, lugar)));
}

async function enviarAlertas(dirAvisos, log) {
  log = log || (() => {});
  const todas = lerJSON(arqInsc(), {});
  const chaves = Object.keys(todas);
  if (!chaves.length) return { inscritos: 0, enviados: 0 };
  const av = L.avisos(dirAvisos);
  if (!av.ok) return { inscritos: chaves.length, enviados: 0 };
  const agora = Date.now();
  const base = (process.env.SITE_URL || '').replace(/\/$/, '');
  const fEnv = path.join(DIR, 'enviados.json');
  const env = lerJSON(fEnv, {});
  const fila = [];
  chaves.forEach((k) => {
    const insc = todas[k];
    env[k] = env[k] || {};
    insc.lugares.forEach((cod) => {
      const n = nomeDe(cod);
      if (!n) return;
      const ja = env[k][cod] = env[k][cod] || {};
      avisosPendentes(n.lugar, av.lista, agora).forEach((a) => {
        if ((ja[a.aviso] || 0) >= a.lv) return; // já avisado neste nível
        ja[a.aviso] = a.lv;
        const comeca = a.t0 <= agora ? 'Valendo agora' : 'A partir de ' + L.dia(a.t0, agora) + ', ' + L.hhmm(a.t0);
        fila.push({
          k: k, insc: insc,
          dados: {
            title: (a.lv >= 3 ? '🔴 ' : '🟠 ') + a.tipo + ' em ' + n.nome,
            body: L.LV[a.lv].name + '. ' + comeca + ' até ' + L.dia(a.t1, agora) + ', ' + L.hhmm(a.t1) + '. ' + L.LV[a.lv].action + '.',
            url: base + n.url, tag: 'aviso-' + a.aviso + '-' + cod
          },
          ttl: Math.max(600, Math.min(24 * 3600, Math.round((a.t1 - agora) / 1000)))
        });
      });
      // esquece avisos que já acabaram
      Object.keys(ja).forEach((id) => { if (!av.lista.some((a) => a.aviso === id)) delete ja[id]; });
    });
  });
  let ok = 0;
  const removidos = new Set();
  for (let i = 0; i < fila.length; i += 20) {
    await Promise.all(fila.slice(i, i + 20).map(async (f) => {
      if (removidos.has(f.k)) return;
      try {
        const st = await enviar(f.insc, f.dados, f.ttl);
        if (st === 404 || st === 410) removidos.add(f.k); // o navegador cancelou a inscrição
        else if (st >= 200 && st < 300) ok++;
        else log('push: resposta', st);
      } catch (e) { log('push falhou:', e.message); }
    }));
  }
  if (removidos.size) {
    const atual = lerJSON(arqInsc(), {});
    removidos.forEach((k) => { delete atual[k]; delete env[k]; });
    gravarJSON(arqInsc(), atual);
  }
  Object.keys(env).forEach((k) => { if (!todas[k]) delete env[k]; });
  gravarJSON(fEnv, env);
  log('push:', chaves.length, 'inscritos,', fila.length, 'notificações,', ok, 'entregues,', removidos.size, 'inscrições canceladas');
  return { inscritos: chaves.length, enviados: ok, fila: fila.length };
}

module.exports = { vapid, cifrar, inscrever, cancelar, enviarAlertas, cabecalhoVapid, b64u, unb64u };
