// Service worker do Tempo e Chuva: app instalável que abre sem internet e notificações de aviso de chuva.
//
// Cache (sem login, nada pessoal guardado):
//   páginas (mapa, cidades, bairros)   rede primeiro (até 4 s); sem rede, a última cópia salva; sem cópia, tela "sem internet"
//   avisos (data/avisos/*.json)        rede primeiro; sem rede, os últimos avisos salvos (a página mostra o horário deles)
//   previsão do INMET                  rede primeiro; sem rede, a última previsão salva
//   bairros, ícones, fontes            cópia salva na hora e renovada em segundo plano
// Nunca guarda /api/, respostas no-store/private (a central) nem pedidos que não sejam GET.
const VERSAO = 'tec-v2';
const C_PAG = VERSAO + '-paginas', C_DADOS = VERSAO + '-dados', C_FIXO = VERSAO + '-fixo';
const INICIAIS = ['/', '/icone.svg', '/icones/icone-192.png', '/icones/badge-96.png', '/manifest.webmanifest'];
const AVISOS = ['/data/avisos/atual.json', '/data/avisos/cemaden-alertas.json', '/data/avisos/ana-rios.json'];
const MAX_PAG = 60, MAX_DADOS = 400;

self.addEventListener('install', (e) => {
  const pega = (nome, l) => caches.open(nome).then((c) => Promise.all(l.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null))));
  // os avisos já ficam salvos na instalação: o app abre com dados mesmo se a primeira vez sem internet for logo depois
  e.waitUntil(Promise.all([pega(C_FIXO, INICIAIS), pega(C_DADOS, AVISOS)]).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => !k.startsWith(VERSAO)).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => null);
    await self.clients.claim();
  })());
});

const guardavel = (r) => {
  if (!r || !r.ok || r.type === 'opaque') return false;
  const cc = (r.headers.get('cache-control') || '').toLowerCase();
  return !/no-store|private/.test(cc) && !/noindex/i.test(r.headers.get('x-robots-tag') || '');
};
async function aparar(nome, max) {
  const c = await caches.open(nome), ks = await c.keys();
  for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]);
}
function guardar(nome, req, res, max) {
  if (!guardavel(res)) return;
  const copia = res.clone();
  caches.open(nome).then((c) => c.put(req, copia)).then(() => aparar(nome, max)).catch(() => null);
}
const tempo = (ms) => new Promise((_, falha) => setTimeout(() => falha(new Error('tempo')), ms));

async function redePrimeiro(e, nome, max, ms) {
  const req = e.request;
  try {
    // a cópia é guardada mesmo se a rede passar do tempo (fica para a próxima vez)
    const p = (e.preloadResponse ? Promise.resolve(e.preloadResponse).then((x) => x || fetch(req)) : fetch(req)).then((r) => { guardar(nome, req, r, max); return r; });
    if (ms) e.waitUntil(p.catch(() => null));
    return await (ms ? Promise.race([p, tempo(ms)]) : p);
  } catch (err) {
    const salvo = await caches.match(req, { ignoreVary: true }) || (req.mode === 'navigate' && new URL(req.url).pathname === '/' ? await caches.match('/') : null);
    if (salvo) return salvo;
    if (req.mode === 'navigate') return semInternet();
    throw err;
  }
}
async function salvoPrimeiro(e, nome, max) {
  const salvo = await caches.match(e.request);
  const rede = fetch(e.request).then((r) => { guardar(nome, e.request, r, max); return r; }).catch(() => null);
  if (salvo) { e.waitUntil(rede); return salvo; }
  return (await rede) || Response.error();
}

function semInternet() {
  const h = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#000000"><title>Sem internet · Tempo e Chuva</title>' +
    '<style>html,body{margin:0;height:100%;background:#000;color:#fafafa;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-x:hidden}main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;box-sizing:border-box}h1{margin:8px 0 0;font-size:24px;letter-spacing:-.02em}p{margin:0;max-width:34ch;color:#a1a1a1;line-height:1.5}button,a{margin-top:10px;font:inherit;font-weight:700;padding:12px 20px;border-radius:999px;border:0;background:#fff;color:#000;text-decoration:none;cursor:pointer}a{background:transparent;color:#fafafa;border:1px solid rgba(255,255,255,.2)}</style></head>' +
    '<body><main><img src="/icones/icone-192.png" width="72" height="72" alt=""><h1>Sem internet agora</h1><p>Esta página ainda não foi aberta neste aparelho. O mapa e as cidades que você já visitou abrem mesmo sem conexão.</p><button onclick="location.reload()">Tentar de novo</button><a href="/">Abrir o mapa</a><p style="font-size:13px">Em emergência, ligue 199 (Defesa Civil) ou 193 (Bombeiros).</p></main></body></html>';
  return new Response(h, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (u.pathname.startsWith('/api/') || u.pathname === '/sw.js') return;
    if (req.mode === 'navigate') return e.respondWith(redePrimeiro(e, C_PAG, MAX_PAG, 4000));
    if (/^\/data\/avisos\//.test(u.pathname)) return e.respondWith(redePrimeiro(e, C_DADOS, MAX_DADOS, 0));
    if (/^\/data\/(zonas\/|limites\/|bairros-idx)|^\/_blob\/|^\/(icone\.svg|og\.png|manifest\.webmanifest)$|^\/icones\//.test(u.pathname)) return e.respondWith(salvoPrimeiro(e, C_FIXO, MAX_DADOS));
    return;
  }
  if (u.hostname === 'apiprevmet3.inmet.gov.br') return e.respondWith(redePrimeiro(e, C_DADOS, MAX_DADOS, 0));
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') return e.respondWith(salvoPrimeiro(e, C_FIXO, MAX_DADOS));
});

// a página pede para atualizar logo quando há versão nova
self.addEventListener('message', (e) => { if (e.data === 'atualizar') self.skipWaiting(); });

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'Aviso de chuva', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Aviso de chuva do INMET', {
    body: d.body || '', tag: d.tag, renotify: !!d.tag, icon: '/icones/icone-192.png', badge: '/icones/badge-96.png',
    data: { url: d.url || '/' }, requireInteraction: /Grande Perigo/.test(d.body || '')
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if (w.url === url && 'focus' in w) return w.focus();
    for (const w of ws) if ('navigate' in w && new URL(w.url).origin === self.location.origin) return w.navigate(url).then((x) => x && x.focus());
    return self.clients.openWindow(url);
  }));
});
