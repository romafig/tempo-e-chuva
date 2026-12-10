// Servidor do site Tempo e Chuva.
//
// Serve:
//   /                              o mapa (tempo-e-chuva-leve.html, gerado por `node src/build.js --sem-zonas`)
//   /chuva, /chuva/sp, /chuva/sp/campinas, /chuva/sp/campinas/cambui   páginas por estado, cidade e bairro (server/paginas.js)
//   /c/CODIGO, /b/CODIGO           links curtos para compartilhar
//   /sitemap.xml, /robots.txt      para o Google
//   /data/zonas/*.json, /data/limites/*.json, /data/avisos/*.json    dados da página do mapa
//   /data/globo-tempo.json|.bin, /data/mundo-110m.json, /js/globo-tempo.*.js   globo do tempo próprio
//   /sw.js, /manifest.webmanifest, /icone.svg  notificações e "adicionar à tela inicial"
//   /api/push/chave | inscrever | cancelar     notificações push (server/push.js)
// Com --coletor, roda o coletor junto (e envia as notificações depois de cada coleta).
//
// Feito para ficar atrás de uma CDN (Cloudflare, CloudFront, Fastly...): toda resposta pública leva
// Cache-Control com s-maxage e stale-while-revalidate, ETag e compressão (br/gzip). No pico de um temporal,
// a CDN entrega as páginas do cache e o servidor monta cada página no máximo uma vez a cada poucos minutos.
// Mesmo sem CDN, as páginas montadas ficam em memória até a próxima coleta.
//
// Uso:
//   node server/servidor.js                       porta 8080
//   node server/servidor.js --coletor            servidor + coletor de minuto em minuto
// Variáveis: PORT, SITE_URL (endereço público, ex.: https://tempoechuva.com.br, usado em links e no sitemap),
// COLETOR_MIN, COLETOR_DIAS, PUSH_CONTATO (ver server/push.js).
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const paginas = require('./paginas');
const push = require('./push');
const L = require('./lugares');
const V = require('./visitas');
const central = require('./central');

const ROOT = path.dirname(__dirname);
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const PORT = parseInt(arg('porta') || process.env.PORT || '8080', 10);
const SITE_URL = (process.env.SITE_URL || '').replace(/\/$/, '');

const TIPOS = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
// arquivos servidos do disco (o resto ou é página montada ou 404)
const ARQUIVOS = [
  [/^\/$/, 'tempo-e-chuva-leve.html', 'mapa'],
  [/^\/tempo-e-chuva-leve\.html$/, 'tempo-e-chuva-leve.html', 'mapa'],
  [/^\/data\/zonas\/\d{7}\.json$/, null, 'zonas'],
  [/^\/data\/limites\/\d{7}\.json$/, null, 'zonas'],
  [/^\/data\/bairros-idx\.json$/, null, 'zonas'],
  // contorno dos continentes e fronteiras dos países para o globo do tempo (Natural Earth 1:110m)
  [/^\/data\/mundo-110m\.json$/, null, 'estatico'],
  [/^\/data\/avisos\/(atual|historico|cemaden-alertas|ana-rios)\.json$/, null, 'avisos'],
  [/^\/sw\.js$/, 'server/web/sw.js', 'sw'],
  [/^\/manifest\.webmanifest$/, 'server/web/manifest.webmanifest', 'estatico'],
  [/^\/icone\.svg$/, 'server/web/icone.svg', 'estatico'],
  [/^\/og\.png$/, 'server/web/og.png', 'estatico'],
  // verificação do Google Search Console (arquivo dado pelo Google)
  [/^\/google2983f26089f3215b\.html$/, 'server/web/google2983f26089f3215b.html', 'estatico'],
  [/^\/icones\/[a-z0-9-]+\.png$/, null, 'estatico', 'server/web']
];
// quanto tempo cada tipo pode ficar no navegador (max-age) e na CDN (s-maxage)
const CACHE = {
  mapa: 'public, max-age=0, must-revalidate, s-maxage=600, stale-while-revalidate=3600, stale-if-error=86400',
  zonas: 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800',
  avisos: 'public, max-age=20, s-maxage=30, stale-while-revalidate=120, stale-if-error=86400',
  pagina: 'public, max-age=30, s-maxage=60, stale-while-revalidate=300, stale-if-error=86400',
  globo: 'public, max-age=300, s-maxage=300, stale-while-revalidate=900, stale-if-error=86400',
  sw: 'no-cache',
  estatico: 'public, max-age=86400, s-maxage=604800'
};

// corpo pronto: original + comprimidos, com ETag. Guardado em memória (LRU simples).
let MUNDO50 = null; // contorno 1:50m em pedaços (data/mundo-50m.json), lido no primeiro pedido
const MEM = new Map();
const MEM_MAX = 4000;
function pronto(corpo) {
  const buf = Buffer.isBuffer(corpo) ? corpo : Buffer.from(corpo);
  return { raw: buf, etag: '"' + crypto.createHash('sha1').update(buf).digest('base64').slice(0, 22) + '"', gz: null, br: null };
}
function guardar(chave, versao, item) {
  MEM.delete(chave);
  MEM.set(chave, Object.assign(item, { versao: versao, criado: Date.now() }));
  if (MEM.size > MEM_MAX) MEM.delete(MEM.keys().next().value);
  return item;
}
function lembrar(chave, versao, maxIdade) {
  const it = MEM.get(chave);
  if (!it || it.versao !== versao || (maxIdade && Date.now() - it.criado > maxIdade)) return null;
  MEM.delete(chave); MEM.set(chave, it); // mais recente no fim
  return it;
}

function enviar(req, res, status, tipo, cache, item, extra) {
  const h = Object.assign({ 'content-type': tipo, 'cache-control': cache, etag: item.etag, vary: 'Accept-Encoding', 'x-content-type-options': 'nosniff' }, extra || {});
  if (cache.startsWith('public')) h['access-control-allow-origin'] = '*';
  if (req.headers['if-none-match'] === item.etag) { res.writeHead(304, h); return res.end(); }
  const ae = String(req.headers['accept-encoding'] || '');
  let body = item.raw;
  if (item.raw.length > 1024 && !/image\/(png|jpe?g)|gzip/.test(tipo)) {
    if (/\bbr\b/.test(ae)) { item.br = item.br || zlib.brotliCompressSync(item.raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: item.raw.length > 500000 ? 9 : 5 } }); body = item.br; h['content-encoding'] = 'br'; }
    else if (/\bgzip\b/.test(ae)) { item.gz = item.gz || zlib.gzipSync(item.raw, { level: 6 }); body = item.gz; h['content-encoding'] = 'gzip'; }
  }
  h['content-length'] = body.length;
  res.writeHead(status, h);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function baseDe(req) {
  if (SITE_URL) return SITE_URL;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:' + PORT).replace(/[^a-zA-Z0-9.:-]/g, '');
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return proto + '://' + host;
}

function lerCorpo(req, limite) {
  return new Promise((ok, falha) => {
    let n = 0; const partes = [];
    req.on('data', (c) => { n += c.length; if (n > limite) { falha(new Error('grande demais')); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(partes).toString('utf8') || '{}')); } catch (e) { falha(e); } });
    req.on('error', falha);
  });
}

// limite simples por IP para a API de push (evita enxurrada de inscrições)
const ACESSOS = new Map();
function muitoRapido(ip, max) {
  const agora = Date.now(), a = ACESSOS.get(ip) || { n: 0, t: agora };
  if (agora - a.t > 60000) { a.n = 0; a.t = agora; }
  a.n++; ACESSOS.set(ip, a);
  if (ACESSOS.size > 50000) ACESSOS.clear();
  return a.n > (max || 30);
}

function json(res, status, o) {
  const b = Buffer.from(JSON.stringify(o));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': b.length });
  res.end(b);
}

async function api(req, res, url) {
  if (url === '/api/push/chave' && req.method === 'GET') return json(res, 200, { chave: push.vapid().publica });
  // contador ao vivo da página (a CDN pode guardar por 15 s)
  if (url === '/api/ao-vivo' && (req.method === 'GET' || req.method === 'HEAD')) {
    const v = V.aoVivo(), b = Buffer.from(JSON.stringify({ agora: v.agora, hora: v.hora, hoje: v.hoje }));
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=15, s-maxage=15', 'content-length': b.length });
    return res.end(req.method === 'HEAD' ? undefined : b);
  }
  // leitor de CNPJ do anúncio do Preggos: consulta o Preggos (que grava o lead no CRM dele) e devolve o resumo curto
  let mp;
  if ((mp = /^\/api\/preggos\/radar\/(\d{14})$/.exec(url)) && req.method === 'GET') {
    const r = await require('./preggos').radar(mp[1], V.ipDe(req), String(req.headers['x-vid'] || ''));
    // a central mostra na ficha do visitante quais empresas ele consultou (dados públicos do CNPJ)
    if (r.status === 200 && r.corpo) V.registrarServidor(req, { ev: 'cnpj', cnpj: mp[1], emp: String(r.corpo.nome || '').slice(0, 120), cnae: r.corpo.cnae ? String(r.corpo.cnae.descricao || '').slice(0, 160) : '', tot: r.corpo.total | 0 });
    return json(res, r.status, r.corpo);
  }
  // radar de licitações do anúncio do Preggos: resumo do estado pedido (ou do estado do visitante, pelo IP)
  if ((mp = /^\/api\/preggos\/licitacoes(?:\/([A-Za-z]{2}))?$/.exec(url)) && req.method === 'GET') {
    const L = require('./licitacoes');
    let uf = (mp[1] || '').toUpperCase();
    if (!uf) { const g = require('./geoip').geo(V.ipDe(req)); const e = g && g.p === 'BR' ? String(g.e || '') : ''; uf = L.NOMES[e.toUpperCase()] ? e.toUpperCase() : (Object.keys(L.NOMES).find((k) => L.sem(L.NOMES[k]) === L.sem(e)) || 'MG'); }
    const d = L.resumo(uf);
    if (!d) return json(res, 404, { erro: 'estado' });
    const b = Buffer.from(JSON.stringify(d));
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': mp[1] && d.pronto ? 'public, max-age=300, s-maxage=300' : 'private, no-store', 'content-length': b.length });
    return res.end(b);
  }
  if (req.method !== 'POST') return json(res, 405, { erro: 'método' });
  // só aceita pedidos vindos do próprio site
  const origem = req.headers.origin;
  if (origem && origem !== baseDe(req) && !(SITE_URL && origem === SITE_URL)) return json(res, 403, { erro: 'origem' });
  const ip = V.ipDe(req);
  // contagem de visitas (sendBeacon): leve, sem resposta útil
  if (url === '/api/v') {
    if (muitoRapido('v:' + ip, 120)) { res.writeHead(204); return res.end(); }
    let c; try { c = await lerCorpo(req, 2048); } catch (e) { res.writeHead(400); return res.end(); }
    let host = ''; try { host = new URL(baseDe(req)).hostname.replace(/^www\./, ''); } catch (e) { host = ''; }
    V.registrar(req, c || {}, host);
    res.writeHead(204, { 'cache-control': 'no-store' }); return res.end();
  }
  if (url === '/api/anuncie') {
    let c; try { c = await lerCorpo(req, 700 * 1024); } catch (e) { return json(res, 400, { erro: 'Pedido grande demais (a logo pode ter até 400 KB).' }); }
    const r = central.receberPedido(req, c || {});
    return json(res, r.status, r.ok ? { ok: true } : { erro: r.erro });
  }
  if (muitoRapido(ip)) return json(res, 429, { erro: 'muitos pedidos' });
  let corpo;
  try { corpo = await lerCorpo(req, 8192); } catch (e) { return json(res, 400, { erro: 'corpo inválido' }); }
  if (url === '/api/push/inscrever') { const r = push.inscrever(corpo); return json(res, r.ok ? 200 : 400, r); }
  if (url === '/api/push/cancelar') return json(res, 200, push.cancelar(corpo));
  return json(res, 404, { erro: 'não encontrado' });
}

const servidor = http.createServer(async (req, res) => {
  let url;
  try { url = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  try {
    // anunciantes, propostas, privacidade, aviso do Mercado Pago e a central escondida
    if (await central.rotas(req, res, url, baseDe(req), (req.url || '').split('?')[1] || '')) return;
    if (url.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }

    // script do globo do tempo (server/globo-cliente.js): o nome leva a versão, então pode ficar guardado por 1 ano
    let mj;
    if ((mj = /^\/js\/globo-tempo\.([a-f0-9]{10})\.js$/.exec(url))) {
      const GC = require('./globo-cliente');
      let it = lembrar('js:gt', GC.VERSAO);
      if (!it) it = guardar('js:gt', GC.VERSAO, pronto(GC.JS + '\nwindow.GT=GT;\n'));
      return enviar(req, res, 200, TIPOS['.js'], mj[1] === GC.VERSAO ? 'public, max-age=31536000, immutable' : 'public, max-age=300', it);
    }
    // nível de detalhe do globo: ao aproximar, o navegador pede só os pedaços de 15° que estão na tela
    let md;
    if ((md = /^\/data\/globo-detalhe\/([a-z0-9]+)\/([a-z+]+)\/(\d+)-(\d+)\.bin$/.exec(url))) {
      let g;
      try { g = await require('./globo-tempo').dados(); } catch (e) { res.writeHead(503, { 'cache-control': 'no-store' }); return res.end(); }
      const chave = 'gd:' + md[2] + ':' + md[3] + '-' + md[4];
      let it = lembrar(chave, g.versao);
      if (!it) {
        const b = require('./globo-tempo').detalhe(g, +md[3], +md[4], md[2]);
        if (!b) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end(); }
        it = guardar(chave, g.versao, pronto(b));
      }
      // endereço com a versão dos dados: a mesma versão nunca muda (pode guardar); versão velha recebe a atual por pouco tempo
      return enviar(req, res, 200, 'application/octet-stream', md[1] === g.ver ? 'public, max-age=3600, s-maxage=3600' : 'public, max-age=60', it);
    }
    if ((md = /^\/data\/mundo-50m\/(\d+)-(\d+)\.json$/.exec(url))) {
      if (!MUNDO50) MUNDO50 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'mundo-50m.json'), 'utf8')).pedacos;
      const k = (+md[1]) + '-' + (+md[2]);
      let it = lembrar('m50:' + k, 1);
      if (!it) it = guardar('m50:' + k, 1, pronto(JSON.stringify(MUNDO50[k] || { c: [], f: [] })));
      return enviar(req, res, 200, TIPOS['.json'], CACHE.estatico, it);
    }
    // globo do tempo: medições dos aeroportos do mundo (server/globo-tempo.js), renovadas a cada 10 min
    if (url === '/data/globo-tempo.json' || url === '/data/globo-tempo.bin') {
      let g;
      try { g = await require('./globo-tempo').dados(); } catch (e) { res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); return res.end('sem dados agora'); }
      const bin = url.endsWith('.bin');
      let it = lembrar('g:' + url, g.versao);
      if (!it) it = guardar('g:' + url, g.versao, pronto(bin ? g.bin : g.json));
      return enviar(req, res, 200, bin ? 'application/octet-stream' : TIPOS['.json'], CACHE.globo, it);
    }

    // arquivos do disco
    const a = ARQUIVOS.find(([r]) => r.test(url));
    if (a) {
      const rel = a[1] || (a[3] ? a[3] + url : url.slice(1));
      const file = path.join(ROOT, rel);
      let st;
      try { st = fs.statSync(file); } catch (e) { st = null; }
      if (!st || !st.isFile()) { res.writeHead(404); return res.end('não encontrado'); }
      const versao = st.mtimeMs + ':' + st.size;
      // o mapa leva o endereço público nas metatags (__BASE__): canonical, og:url e og:image precisam de link completo
      const fb = a[2] === 'mapa' ? baseDe(req) : '';
      let it = lembrar('f:' + fb + rel, versao);
      if (!it) it = guardar('f:' + fb + rel, versao, pronto(a[2] === 'mapa' ? fs.readFileSync(file, 'utf8').split('__BASE__').join(fb).replace('<!--ADSENSE-->', require('./adsense').HEAD()) : fs.readFileSync(file)));
      return enviar(req, res, 200, TIPOS[path.extname(file)] || 'application/octet-stream', CACHE[a[2]], it, a[2] === 'sw' ? { 'service-worker-allowed': '/' } : null);
    }

    // páginas montadas (refeitas quando chega coleta nova, a cada minuto)
    const base = baseDe(req);
    const chave = 'p:' + base + url;
    const versao = L.avisos().versao;
    let it = lembrar(chave, versao, 30 * 60000);
    if (!it) {
      const r = await paginas.responder(url, base);
      if (!r) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' }); return res.end('não encontrado'); }
      if (r.status === 301) { res.writeHead(301, { location: r.local, 'cache-control': 'public, max-age=86400' }); return res.end(); }
      it = guardar(chave, versao, Object.assign(pronto(r.corpo), { tipo: r.tipo }));
    }
    return enviar(req, res, 200, it.tipo, CACHE.pagina, it);
  } catch (e) {
    console.error('erro em', url, e);
    if (!res.headersSent) { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); }
    res.end('erro');
  }
});

if (require.main === module) {
  // carrega municípios e bairros antes de abrir a porta (uns 3 s)
  const t0 = Date.now();
  const G = L.lugares();
  push.vapid();
  // LGPD: apaga IPs de visitas com mais de 90 dias (agora e a cada 12 h)
  const prazo = () => { try { const n = V.aplicarPrazo(); if (n) console.log('visitas: IPs apagados em', n, 'dia(s) antigos'); } catch (e) { console.error('visitas:', e.message); } };
  prazo(); setInterval(prazo, 12 * 3600000).unref();
  if (!central.caminho()) console.log('central: sem senha ainda. Crie com: node server/central.js --senha');
  console.log('lugares:', G.lista.length, 'municípios,', G.nBairros, 'bairros/zonas em', Date.now() - t0, 'ms');
  // temperatura dos aeroportos já carregada antes da primeira página (no máximo 8 s; se falhar, abre assim mesmo)
  require('./geoip').iniciar();
  // medições do mundo para o globo do tempo já prontas antes do primeiro pedido (renovadas a cada 10 min sob demanda)
  require('./globo-tempo').dados().catch(() => {});
  // licitações abertas do PNCP para o anúncio interativo do Preggos (lidas em segundo plano, renovadas a cada 3 h)
  if (!process.env.SEM_LICITACOES) require('./licitacoes').iniciar();
  // cliques no anúncio do Preggos e consultas de CNPJ vão para o CRM do Preggos (inclusive os antigos ainda não enviados)
  require('./preggos-crm').iniciar();
  require('./tempo').leituras(8000).catch(() => []).then((l) => {
    console.log('temperatura agora:', l.length, 'aeroportos');
    servidor.listen(PORT, () => console.log('Tempo e Chuva em http://localhost:' + PORT));
  });

  if (process.argv.includes('--coletor')) {
    const { coletar } = require('./coletor');
    const min = Math.max(1, parseFloat(arg('min') || process.env.COLETOR_MIN || '1'));
    console.log('coletor junto: a cada', min, 'min');
    coletar();
    setInterval(coletar, min * 60000);
  }
}

module.exports = { servidor };
