// Google AdSense: script no <head>, /ads.txt e um bloco de anúncio nas páginas de lugar quando não há patrocinador.
//
// Fica desligado até existir ADSENSE_CLIENT (ex.: ca-pub-1234567890123456) no ambiente do servidor
// (no VPS: /opt/tempo-e-chuva/dados/.env). Com ele:
//   - todas as páginas públicas carregam o adsbygoogle.js (vale também para os "anúncios automáticos",
//     ligados e ajustados no painel do AdSense);
//   - /ads.txt passa a responder com a linha do Google (sem ela a conta rende menos);
//   - se ADSENSE_SLOT também existir (número do bloco criado no painel), as páginas de estado, cidade e bairro
//     mostram esse bloco no espaço "cartao" quando nenhum anunciante da central estiver no ar ali;
//   - se ADSENSE_MULTIPLEX existir, as páginas de cidade e bairro terminam com um bloco Multiplex.
// Os anúncios vendidos direto (central, Preggos, Speedlabor) continuam com prioridade.

const cliente = () => {
  const m = /^(?:ca-)?pub-(\d{16})$/.exec(String(process.env.ADSENSE_CLIENT || '').trim());
  return m ? 'ca-pub-' + m[1] : '';
};
const bloco = () => (/^\d{6,12}$/.test(String(process.env.ADSENSE_SLOT || '').trim()) ? String(process.env.ADSENSE_SLOT).trim() : '');

// vai no <head> de toda página pública (vazio enquanto não houver conta)
function HEAD() {
  const c = cliente();
  if (!c) return '';
  return '<meta name="google-adsense-account" content="' + c + '"><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + c + '" crossorigin="anonymous"></script>';
}

// conteúdo do /ads.txt (null = 404)
function adsTxt() {
  const c = cliente();
  return c ? 'google.com, ' + c.replace(/^ca-/, '') + ', DIRECT, f08c47fec0942fa0\n' : null;
}

// chamado pelo script dos anúncios da central depois de saber se o espaço "cartao" ficou com alguém
function SCRIPT() {
  const c = cliente(), s = bloco();
  if (!c || !s) return '';
  return "window.tcAdsense=function(ocupado){if(ocupado||window.__tcAdsOk)return;var ref=document.getElementById('ad-crm-pagina');if(!ref)return;window.__tcAdsOk=1;" +
    "var w=document.createElement('div');w.className='ad-crm-slot ad-gg';var l=document.createElement('span');l.className='ad-gg-l';l.textContent='Publicidade';w.appendChild(l);" +
    "var i=document.createElement('ins');i.className='adsbygoogle';i.style.display='block';i.setAttribute('data-ad-client','" + c + "');i.setAttribute('data-ad-slot','" + s + "');i.setAttribute('data-ad-format','auto');i.setAttribute('data-full-width-responsive','true');" +
    "w.appendChild(i);ref.parentNode.insertBefore(w,ref.nextSibling);try{(window.adsbygoogle=window.adsbygoogle||[]).push({})}catch(e){}};";
}
// bloco Multiplex (grade "conteúdo recomendado", formato autorelaxed): no fim das páginas de cidade e bairro.
// Liga com ADSENSE_MULTIPLEX (número do bloco). Não disputa espaço com os patrocinadores: fica depois de tudo.
const multiplex = () => (/^\d{6,12}$/.test(String(process.env.ADSENSE_MULTIPLEX || '').trim()) ? String(process.env.ADSENSE_MULTIPLEX).trim() : '');
function MULTIPLEX() {
  const c = cliente(), s = multiplex();
  if (!c || !s) return '';
  return '<section class="ad-mx" aria-label="Publicidade"><span class="ad-gg-l">Publicidade</span><ins class="adsbygoogle" style="display:block" data-ad-format="autorelaxed" data-ad-client="' + c + '" data-ad-slot="' + s + '"></ins><script>(window.adsbygoogle=window.adsbygoogle||[]).push({})</script></section>';
}
const CSS = '.ad-mx{margin:28px 0 8px}.ad-gg{min-height:120px}.ad-gg-l{display:block;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.55;margin-bottom:6px}';

module.exports = { HEAD, adsTxt, SCRIPT, MULTIPLEX, CSS, cliente, bloco, multiplex };
