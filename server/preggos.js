// Leitor de CNPJ do anúncio do Preggos (versão curta da landing do Preggos).
//
// A página manda o CNPJ para cá; daqui vai para o Preggos (GET /api/v1/cnpj/:cnpj/radar), que grava o lead no CRM dele
// (empresa, CNAE, cidade e quantas licitações viu). O código de visitante vai como "tempoechuva-<id>", para o CRM do
// Preggos saber que o lead veio deste anúncio. Só dado público de empresa (Receita e PNCP); nada de nome ou contato.
//
// Mais limitado que a landing: devolve o número, o prazo mais próximo e UM aviso de exemplo (o resto fica no Preggos).
// Limites: por IP (3 por minuto aqui, além do limite geral da API) e no total (6 por minuto, abaixo dos 8 que o
// Preggos aceita do nosso servidor); cada CNPJ fica 10 min em memória.

const BASE = (process.env.PREGGOS_URL || 'https://preggos.com.br').replace(/\/$/, '');
const CACHE = new Map();
const POR_IP = new Map();
let janela = { t: 0, n: 0 };

const digitos = (s) => String(s || '').replace(/\D/g, '');
function cnpjValido(c) {
  c = digitos(c);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (n) => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += +c[i] * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +c[12] && dv(13) === +c[13];
}

function limitado(ip) {
  const agora = Date.now();
  if (agora - janela.t > 60000) janela = { t: agora, n: 0 };
  const a = POR_IP.get(ip) || { t: agora, n: 0 };
  if (agora - a.t > 60000) { a.t = agora; a.n = 0; }
  if (a.n >= 3) return 'ip';
  if (janela.n >= 6) return 'geral';
  a.n++; janela.n++; POR_IP.set(ip, a);
  if (POR_IP.size > 20000) POR_IP.clear();
  return null;
}

// resposta curta para a página
function curto(d) {
  const cn = (d.cnaes || []).find((c) => c.principal) || (d.cnaes || [])[0] || null;
  const a = (d.alerts || [])[0] || null;
  return {
    nome: String(d.nomeFantasia || d.razaoSocial || '').slice(0, 120),
    cnae: cn ? { codigo: String(cn.codigo || '').slice(0, 12), descricao: String(cn.descricao || '').slice(0, 140) } : null,
    total: Math.max(0, parseInt(d.total, 10) || 0),
    dias: parseInt(d.days, 10) || 30,
    fecha: d.nextClose || null,
    aviso: a ? { objeto: String(a.objeto || '').slice(0, 90), uf: String(a.uf || '').slice(0, 2) } : null
  };
}

// { status, corpo }
async function radar(cnpj, ip, visitante) {
  const c = digitos(cnpj);
  if (!cnpjValido(c)) return { status: 400, corpo: { erro: 'CNPJ inválido. Confira os 14 números.' } };
  const hit = CACHE.get(c);
  if (hit && Date.now() - hit.t < 10 * 60000) return { status: 200, corpo: hit.d };
  const lim = limitado(ip);
  if (lim) return { status: 429, corpo: { erro: lim === 'ip' ? 'Muitas consultas seguidas. Espere um minuto e tente de novo.' : 'Muita gente consultando agora. Tente de novo em um minuto.' } };
  const v = /^[A-Za-z0-9]{6,40}$/.test(visitante || '') ? 'tempoechuva-' + visitante : 'tempoechuva-anonimo';
  try {
    const r = await fetch(BASE + '/api/v1/cnpj/' + c + '/radar', { headers: { accept: 'application/json', 'x-visitor': v, 'user-agent': 'TempoEChuva/1.0 (anuncio Preggos)' }, signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return { status: 404, corpo: { erro: 'CNPJ não encontrado na Receita.' } };
    if (r.status === 429) return { status: 429, corpo: { erro: 'Muitas consultas agora. Tente de novo em um minuto.' } };
    if (!r.ok) return { status: 503, corpo: { erro: 'A consulta está fora do ar. Tente de novo em alguns minutos.' } };
    const d = curto(await r.json());
    CACHE.set(c, { t: Date.now(), d: d });
    if (CACHE.size > 2000) CACHE.clear();
    return { status: 200, corpo: d };
  } catch (e) {
    return { status: 503, corpo: { erro: 'Não deu para ler agora. Tente de novo em alguns minutos.' } };
  }
}

/* ---------- anúncio na página do mapa ---------- */

const CSS = [
  '.ad-preggos{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px 20px;max-width:880px;margin:0 auto;padding:18px 20px;border:1px solid #232329;border-radius:20px;background:radial-gradient(70% 140% at 100% 0%,rgba(43,99,255,.3),transparent 60%),#070708;color:#F2F3F5}',
  '.ad-pg-brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:21px;color:#F2F3F5;text-decoration:none}',
  '.ad-pg-text{min-width:0}.ad-pg-h{display:block;font-weight:800;font-size:17px;line-height:1.25}.ad-pg-h span{color:#8AABFF}',
  '.ad-pg-s{display:block;font-size:13px;color:#9A9CA6;margin-top:4px;line-height:1.45}',
  '.pg-form{display:flex;gap:8px;align-items:center;min-width:0}',
  '.pg-in{width:222px;height:44px;padding:0 14px;border-radius:12px;border:1px solid #2C2C35;background:#0E0E12;color:#F2F3F5;font:inherit;font-size:16px;font-variant-numeric:tabular-nums;letter-spacing:.02em;outline:none;transition:border-color .2s,box-shadow .2s}',
  '.pg-in::placeholder{color:#5E606B}.pg-in:focus{border-color:#2B63FF;box-shadow:0 0 0 3px rgba(43,99,255,.25)}.pg-in[aria-invalid="true"]{border-color:#E5484D}',
  '.pg-go{height:44px;padding:0 18px;border:0;border-radius:12px;background:#2B63FF;color:#fff;font:inherit;font-weight:800;font-size:14px;white-space:nowrap;cursor:pointer;transition:background .2s,transform .15s}.pg-go:hover{background:#3A70FF}.pg-go:active{transform:scale(.97)}.pg-go:disabled{opacity:.7;cursor:progress}',
  '.pg-res{grid-column:1/-1;min-width:0;display:none}.pg-res.on{display:block;animation:pgIn .35s cubic-bezier(.2,.8,.2,1)}',
  '@keyframes pgIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
  '.pg-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px 24px;align-items:end;padding:18px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}',
  '.pg-co{font-weight:800;font-size:15px;line-height:1.3}.pg-cnae{margin-top:3px;font-size:12.5px;color:#9A9CA6}.pg-cnae b{color:#C9CBD3;font-weight:700;margin-right:6px}',
  '.pg-num{display:flex;align-items:baseline;gap:10px;margin-top:12px;flex-wrap:wrap}.pg-num strong{font-size:44px;font-weight:900;letter-spacing:-.04em;line-height:1;color:#fff;font-variant-numeric:tabular-nums}.pg-num span{font-size:14px;color:#C9CBD3;max-width:30ch;line-height:1.35}',
  '.pg-next{margin:8px 0 0;font-size:13px;color:#9A9CA6}.pg-next b{color:#F2F3F5}',
  '.pg-av{display:flex;gap:10px;align-items:flex-start;margin-top:14px;padding:12px 14px;border-radius:12px;background:#0E0E12;border:1px solid #23232B}',
  '.pg-av i{flex:none;width:8px;height:8px;margin-top:6px;border-radius:50%;background:#2B63FF;box-shadow:0 0 0 4px rgba(43,99,255,.18)}',
  '.pg-av b{display:block;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:#8AABFF}.pg-av span{display:block;margin-top:2px;font-size:14px;line-height:1.4;color:#E6E7EC}',
  '.pg-mais{display:block;margin-top:8px;font-size:12.5px;color:#7C7F8A}',
  '.pg-cta{display:flex;flex-direction:column;gap:8px;align-items:stretch;min-width:210px}',
  '.pg-ver{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 18px;border-radius:12px;background:#fff;color:#000;font-weight:800;font-size:14.5px;text-decoration:none;transition:transform .15s}.pg-ver:hover{transform:translateY(-1px)}',
  '.pg-outro{height:38px;border:1px solid #2C2C35;border-radius:12px;background:transparent;color:#C9CBD3;font:inherit;font-size:13px;font-weight:700;cursor:pointer}.pg-outro:hover{color:#fff;border-color:#4A4A55}',
  '.pg-zero{margin-top:12px;font-size:14px;color:#C9CBD3}',
  '.pg-err{margin:0;font-size:13.5px;color:#FF8A8F}',
  '.pg-wait{display:flex;gap:6px;align-items:center;font-size:13px;color:#9A9CA6}.pg-wait i{width:6px;height:6px;border-radius:50%;background:#8AABFF;animation:pgDot 1s infinite ease-in-out}.pg-wait i:nth-child(2){animation-delay:.15s}.pg-wait i:nth-child(3){animation-delay:.3s}',
  '@keyframes pgDot{0%,80%,100%{opacity:.25;transform:scale(.8)}40%{opacity:1;transform:none}}',
  '.pg-nota{grid-column:1/-1;margin:0;font-size:11.5px;color:#5E606B;line-height:1.4}',
  '@media (max-width:860px){.ad-preggos{grid-template-columns:auto minmax(0,1fr)}.pg-form{grid-column:1/-1}.pg-in{flex:1;width:auto;min-width:0}}',
  '@media (max-width:560px){.ad-preggos{grid-template-columns:minmax(0,1fr);padding:16px}.pg-card{grid-template-columns:minmax(0,1fr)}.pg-cta{min-width:0}.pg-num strong{font-size:38px}}',
  'body.calmo .pg-res.on,body.calmo .pg-wait i{animation:none}'
].join('');

const LOGO = '<svg width="40" height="40" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="92" fill="#ffffff"></rect><path fill="#000000" d="M108 72h164c83 0 137 49 137 126S355 324 272 324h-58v116H108V72zm106 91v70h59c28 0 43-12 43-35s-15-35-43-35h-59z"></path><path fill="#ffffff" d="M156 177h89l-28-27 22-22 66 66-66 66-22-22 28-27h-89z"></path></svg>';
const HTML = '<div class="ad-preggos" id="pg-ad">' +
  '<a class="ad-pg-brand" href="https://preggos.com.br/?utm_source=tempoechuva&amp;utm_medium=anuncio&amp;utm_campaign=faixa" target="_blank" rel="sponsored noopener">' + LOGO + '<span>Preggos</span></a>' +
  '<div class="ad-pg-text"><span class="ad-pg-h">Descubra quantas licitações abertas <span>combinam com a sua empresa.</span></span><span class="ad-pg-s">Leitor de CNPJ do Preggos: digite o CNPJ e veja na hora, com dados públicos do PNCP.</span></div>' +
  '<form class="pg-form" id="pg-form" novalidate><label for="pg-in" class="sr">CNPJ da empresa</label><input class="pg-in" id="pg-in" inputmode="numeric" autocomplete="off" placeholder="00.000.000/0000-00" maxlength="18" aria-describedby="pg-nota"><button class="pg-go" id="pg-go" type="submit">Ler CNPJ</button></form>' +
  '<div class="pg-res" id="pg-res" aria-live="polite"></div>' +
  '<p class="pg-nota" id="pg-nota">Publicidade do Preggos. O CNPJ digitado é enviado ao Preggos para a consulta; só dados públicos da empresa.</p>' +
  '</div>';

// roda na página (vira texto); sem dependências
function scriptAnuncio() {
  var ad = document.getElementById('pg-ad'); if (!ad) return;
  var form = document.getElementById('pg-form'), inp = document.getElementById('pg-in'), btn = document.getElementById('pg-go'), res = document.getElementById('pg-res');
  var UTM = 'utm_source=tempoechuva&utm_medium=anuncio&utm_campaign=leitor-cnpj';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mask(v) {
    var d = String(v).replace(/\D/g, '').slice(0, 14), o = d.slice(0, 2);
    if (d.length > 2) o += '.' + d.slice(2, 5);
    if (d.length > 5) o += '.' + d.slice(5, 8);
    if (d.length > 8) o += '/' + d.slice(8, 12);
    if (d.length > 12) o += '-' + d.slice(12);
    return o;
  }
  function valido(c) {
    if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
    function dv(n) { var s = 0, p = n - 7; for (var i = 0; i < n; i++) { s += +c[i] * p--; if (p < 2) p = 9; } var r = s % 11; return r < 2 ? 0 : 11 - r; }
    return dv(12) === +c[12] && dv(13) === +c[13];
  }
  function prazo(iso) {
    var t = Date.parse(iso); if (!isFinite(t)) return '';
    var d = Math.ceil((t - Date.now()) / 86400000);
    return d <= 0 ? 'hoje' : d === 1 ? 'amanhã' : d + ' dias';
  }
  function erro(msg) { res.className = 'pg-res on'; res.innerHTML = '<p class="pg-err" role="alert">' + esc(msg) + '</p>'; inp.setAttribute('aria-invalid', 'true'); }
  function mostrar(d) {
    var n = d.total, link = 'https://preggos.com.br/?' + UTM;
    var h = '<div class="pg-card"><div><div class="pg-co">' + esc(d.nome) + '</div>' +
      (d.cnae ? '<div class="pg-cnae"><b>CNAE ' + esc(d.cnae.codigo) + '</b>' + esc(d.cnae.descricao) + '</div>' : '');
    if (n > 0) {
      h += '<div class="pg-num"><strong>' + n.toLocaleString('pt-BR') + '</strong><span>' + (n === 1 ? 'licitação aberta combina' : 'licitações abertas combinam') + ' com o ramo da empresa agora</span></div>' +
        (d.fecha ? '<p class="pg-next">A mais próxima fecha em <b>' + esc(prazo(d.fecha)) + '</b></p>' : '') +
        (d.aviso ? '<div class="pg-av"><i aria-hidden="true"></i><div><b>Nova licitação' + (d.aviso.uf ? ' · ' + esc(d.aviso.uf) : '') + '</b><span>' + esc(d.aviso.objeto) + '</span></div></div>' : '') +
        (n > 1 ? '<span class="pg-mais">+ ' + (n - 1).toLocaleString('pt-BR') + ' no Preggos, com valor, prazo e edital.</span>' : '');
    } else h += '<p class="pg-zero">Nada aberto agora para esse ramo. O Preggos avisa no WhatsApp assim que aparecer.</p>';
    h += '</div><div class="pg-cta"><a class="pg-ver" href="' + link + '" target="_blank" rel="sponsored noopener">' + (n > 0 ? 'Ver ' + (n === 1 ? 'a licitação' : 'as ' + n.toLocaleString('pt-BR')) + ' no Preggos' : 'Receber o aviso no Preggos') + ' <span aria-hidden="true">→</span></a><button type="button" class="pg-outro" id="pg-outro">Consultar outro CNPJ</button></div></div>';
    res.className = 'pg-res on'; res.innerHTML = h;
  }
  inp.addEventListener('input', function () { var m = mask(inp.value); if (m !== inp.value) inp.value = m; inp.removeAttribute('aria-invalid'); });
  res.addEventListener('click', function (e) { if (e.target.id === 'pg-outro') { res.className = 'pg-res'; res.innerHTML = ''; inp.value = ''; inp.focus(); } });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var c = inp.value.replace(/\D/g, '');
    if (c.length !== 14) return erro('Digite os 14 números do CNPJ.');
    if (!valido(c)) return erro('Esse CNPJ não existe. Confira os números.');
    if (!/^https?:$/.test(location.protocol)) return erro('A consulta funciona no site publicado.');
    var vid = ''; try { vid = localStorage.getItem('ac-vid') || ''; } catch (x) { /* sem armazenamento */ }
    btn.disabled = true; btn.textContent = 'Lendo…';
    res.className = 'pg-res on'; res.innerHTML = '<div class="pg-wait" role="status"><i></i><i></i><i></i> Lendo as licitações do PNCP…</div>';
    fetch('/api/preggos/radar/' + c, { headers: { accept: 'application/json', 'x-vid': vid } })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }, function () { return { ok: false, j: null }; }); })
      .then(function (o) {
        if (o.ok && o.j) mostrar(o.j);
        else erro((o.j && o.j.erro) || 'Não deu para ler agora. Tente de novo em alguns minutos.');
      }, function () { erro('Sem conexão. Tente de novo.'); })
      .then(function () { btn.disabled = false; btn.textContent = 'Ler CNPJ'; });
  });
}
// a página do mapa monta o conteúdo no DOMContentLoaded: o anúncio só existe depois disso
const SCRIPT = '(function(){var f=' + scriptAnuncio.toString() + ';if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){setTimeout(f,0)});else setTimeout(f,0)})();';

module.exports = { radar, cnpjValido, curto, BASE, CSS, HTML, SCRIPT };
