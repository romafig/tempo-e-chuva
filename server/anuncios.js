// Anúncios vendidos pela central (CRM): visual do cartão e o script que os coloca nos espaços do site.
//
// Um anunciante aparece no site quando, na central, está na etapa "No ar", tem link do anúncio e a data de
// hoje está dentro do período (início/fim, se preenchidos). A lista pública fica em /data/anuncios.json
// (só campos do anúncio: nada de contato, valor ou notas) e o mapa a lê ao abrir.
// Espaços: "cartao" (abaixo do resumo; no celular, logo depois do mapa), "coluna" (abaixo do anúncio da
// coluna de detalhes) e "faixa" (abaixo da faixa larga). Se houver mais de um anunciante no mesmo espaço,
// cada visita sorteia um. Os anúncios fixos que já existiam continuam no lugar.

const hexOk = (s) => (/^#[0-9a-fA-F]{6}$/.test(String(s || '')) ? String(s).toUpperCase() : '');
function corTexto(hex) {
  const h = hexOk(hex) || '#000000';
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const l = 0.2126 * lin(parseInt(h.slice(1, 3), 16) / 255) + 0.7152 * lin(parseInt(h.slice(3, 5), 16) / 255) + 0.0722 * lin(parseInt(h.slice(5, 7), 16) / 255);
  return l > 0.4 ? '#0B0B0B' : '#FFFFFF';
}
function urlOk(s) {
  try { const u = new URL(String(s || '').trim()); return /^https?:$/.test(u.protocol) ? u.toString() : ''; } catch (e) { return ''; }
}
function comUtm(url) {
  try { const u = new URL(url); if (!u.searchParams.has('utm_source')) { u.searchParams.set('utm_source', 'tempoechuva'); u.searchParams.set('utm_medium', 'anuncio'); } return u.toString(); } catch (e) { return url; }
}
const hostDe = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

const CSS = '.ad-crm{position:relative;display:flex;flex-direction:column;gap:12px;width:100%;max-width:300px;padding:16px 18px;border-radius:18px;background:var(--ad-bg);color:var(--ad-fg);text-decoration:none;border:1px solid rgba(128,128,128,.28);overflow:hidden;transition:transform .3s cubic-bezier(.2,.8,.2,1)}' +
  '.ad-crm:hover{transform:translateY(-3px)}.ad-crm-l{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.7}' +
  '.ad-crm-top{display:flex;align-items:center;gap:10px;min-width:0}.ad-crm-top img{flex:none;width:44px;height:44px;object-fit:contain;border-radius:10px;background:#fff;padding:3px}' +
  '.ad-crm-name{display:block;font-weight:800;font-size:20px;line-height:1.1;overflow-wrap:anywhere}.ad-crm-tag{display:block;font-size:12.5px;opacity:.78;margin-top:3px}' +
  '.ad-crm-text{font-size:15px;line-height:1.4;font-weight:600;overflow-wrap:anywhere}.ad-crm-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px}.ad-crm-foot span:first-child{opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
  '.ad-crm-btn{flex:none;background:var(--ad-ac);color:var(--ad-acfg);font-weight:800;font-size:13px;padding:8px 14px;border-radius:999px}' +
  '.ad-crm-slot{margin-top:14px}.ad-crm-faixa{margin-top:16px;margin-bottom:16px}.ad-crm-faixa .ad-crm{max-width:none}' +
  '@media (max-width:1180px){.ad-crm{max-width:none}}';

const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// cartão em HTML (prévia na central); no site o script monta o mesmo cartão sem innerHTML
function cartaoHTML(a) {
  return '<a class="ad-crm" href="' + esc(a.url) + '" target="_blank" rel="sponsored noopener" style="--ad-bg:' + a.bg + ';--ad-fg:' + a.fg + ';--ad-ac:' + a.ac + ';--ad-acfg:' + a.acFg + '">' +
    '<span class="ad-crm-l">Publicidade</span><span class="ad-crm-top">' + (a.logo ? '<img src="' + esc(a.logo) + '" alt="" width="44" height="44">' : '') +
    '<span><span class="ad-crm-name">' + esc(a.empresa) + '</span>' + (a.titulo ? '<span class="ad-crm-tag">' + esc(a.titulo) + '</span>' : '') + '</span></span>' +
    (a.texto ? '<span class="ad-crm-text">' + esc(a.texto) + '</span>' : '') +
    '<span class="ad-crm-foot"><span>' + esc(a.host) + '</span><span class="ad-crm-btn">' + esc(a.cta || 'Saiba mais') + '</span></span></a>';
}

// lead do CRM -> anúncio público (ou null se não deve aparecer hoje)
function publico(l, hoje, logoUrl) {
  if (!l || l.status !== 'no_ar' || !urlOk(l.adUrl)) return null;
  if (l.inicio && hoje < l.inicio) return null;
  if (l.fim && hoje > l.fim) return null;
  const bg = hexOk(l.adBg) || '#0B1220', ac = hexOk(l.adCor) || '#22D3EE';
  return {
    id: l.id, slot: ['cartao', 'coluna', 'faixa'].indexOf(l.formato) >= 0 ? l.formato : 'cartao',
    empresa: String(l.empresa || '').slice(0, 60), titulo: String(l.adTitulo || '').slice(0, 70), texto: String(l.adTexto || '').slice(0, 160), cta: String(l.adCta || 'Saiba mais').slice(0, 24),
    url: comUtm(urlOk(l.adUrl)), host: hostDe(l.adUrl), bg: bg, fg: corTexto(bg), ac: ac, acFg: corTexto(ac),
    logo: l.logo && logoUrl ? logoUrl + l.logo : ''
  };
}

// script do site: lê /data/anuncios.json e coloca cada anúncio no seu espaço (fora das partes que se redesenham)
const SCRIPT = "(function(){if(!/^https?:$/.test(location.protocol))return;function go(){" +
  "fetch('/data/anuncios.json').then(function(r){return r.ok?r.json():[]}).then(function(l){if(!l||!l.length){if(window.tcAdsense)tcAdsense(false);return}var by={};l.forEach(function(a){(by[a.slot]=by[a.slot]||[]).push(a)});" +
  "function pick(s){var a=by[s];return a&&a.length?a[Math.floor(Math.random()*a.length)]:null}" +
  "function el(t,c,txt){var e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e}" +
  "function card(a){var x=el('a','ad-crm');x.href=a.url;x.target='_blank';x.rel='sponsored noopener';x.setAttribute('aria-label',a.empresa+', publicidade, abre em nova aba');" +
  "[['--ad-bg',a.bg],['--ad-fg',a.fg],['--ad-ac',a.ac],['--ad-acfg',a.acFg]].forEach(function(p){if(/^#[0-9A-F]{6}$/i.test(p[1]))x.style.setProperty(p[0],p[1])});" +
  "x.appendChild(el('span','ad-crm-l','Publicidade'));var top=el('span','ad-crm-top');if(a.logo){var i=el('img');i.src=a.logo;i.alt='';i.width=44;i.height=44;i.loading='lazy';top.appendChild(i)}" +
  "var nm=el('span');nm.appendChild(el('span','ad-crm-name',a.empresa));if(a.titulo)nm.appendChild(el('span','ad-crm-tag',a.titulo));top.appendChild(nm);x.appendChild(top);" +
  "if(a.texto)x.appendChild(el('span','ad-crm-text',a.texto));var ft=el('span','ad-crm-foot');ft.appendChild(el('span',null,a.host));ft.appendChild(el('span','ad-crm-btn',a.cta||'Saiba mais'));x.appendChild(ft);return x}" +
  "function depois(ref,cls,a){if(!ref||!a)return;var w=el('div',cls);w.appendChild(card(a));ref.parentNode.insertBefore(w,ref.nextSibling)}" +
  "function fora(sel){var e=document.querySelector(sel);return e?(e.closest('[data-region]')||e.closest('.ad-slot')||e):null}" +
  "var c=pick('cartao');depois(fora('.ad-sf-desk'),'ad-crm-slot ad-sf-desk',c);depois(fora('.ad-sf-mobile'),'ad-crm-slot ad-sf-mobile',c);" +
  "depois(document.getElementById('ad-crm-pagina'),'ad-crm-slot',c);if(window.tcAdsense)tcAdsense(!!c);" +
  "depois(fora('.ad-speed'),'ad-crm-slot',pick('coluna'));depois(document.querySelector('.ad-band'),'wrap ad-crm-faixa',pick('faixa'))}).catch(function(){if(window.tcAdsense)tcAdsense(false)})}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){setTimeout(go,0)});else go()})();";

module.exports = { CSS, SCRIPT, cartaoHTML, publico, hexOk, urlOk, hostDe, corTexto };
