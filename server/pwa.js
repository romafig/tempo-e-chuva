// App instalável (PWA): metatags, botão "Instalar app", aviso de sem internet e ajustes do modo app.
// Usado pela página do mapa (src/build.js) e pelas páginas de cidade/estado (server/paginas.js). Sem login.

const HEAD = '<link rel="manifest" href="/manifest.webmanifest">' +
  '<link rel="apple-touch-icon" href="/icones/apple-180.png">' +
  '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-title" content="Tempo e Chuva"><meta name="apple-mobile-web-app-status-bar-style" content="black">' +
  '<meta name="application-name" content="Tempo e Chuva"><meta name="format-detection" content="telephone=no">';

const CSS = '.pwa-inst{display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:none;height:36px;padding:0 12px;border-radius:999px;border:1px solid var(--line-2,var(--line2,rgba(128,128,128,.3)));background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;margin-right:6px}' +
  '.pwa-inst[hidden]{display:none}.pwa-inst:hover{background:var(--hover,rgba(128,128,128,.12))}' +
  '@media (max-width:440px){.pwa-inst{width:36px;padding:0}.pwa-inst span{display:none}}' +
  '.pwa-sheet{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:200;max-width:420px;margin:0 auto;padding:18px 18px 16px;border-radius:20px;background:#0B0B0B;color:#FAFAFA;border:1px solid rgba(255,255,255,.14);box-shadow:0 24px 60px -20px rgba(0,0,0,.8);font-size:14.5px;line-height:1.5}' +
  '.pwa-sheet[hidden]{display:none}.pwa-sheet strong{display:block;font-size:16px;margin-bottom:6px}.pwa-sheet ol{margin:6px 0 12px;padding-left:20px}.pwa-sheet li{margin:4px 0}' +
  '.pwa-sheet button{font:inherit;font-weight:700;padding:10px 16px;border-radius:999px;border:0;background:#fff;color:#000;cursor:pointer}' +
  '.pwa-off{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top,0px));transform:translate(-50%,-160%);z-index:210;max-width:calc(100vw - 24px);padding:9px 14px;border-radius:999px;background:#FAFAFA;color:#000;font-size:13px;font-weight:700;box-shadow:0 10px 30px -10px rgba(0,0,0,.6);transition:transform .35s cubic-bezier(.2,.8,.2,1);text-align:center}' +
  '.pwa-off.on{transform:translate(-50%,0)}' +
  // modo app: sem destaque azul no toque, sem atraso de toque duplo, sem arrastar para os lados
  '@media (display-mode:standalone){html,body{overscroll-behavior-x:none;-webkit-tap-highlight-color:transparent}a,button{touch-action:manipulation;-webkit-touch-callout:none}.pwa-inst{display:none!important}}';

// registra o service worker, mostra "Instalar app" quando o navegador permite e avisa quando está sem internet
const SCRIPT = "(function(){if(!('serviceWorker' in navigator))return;" +
  "var app=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;" +
  "function iniciar(){navigator.serviceWorker.register('/sw.js').then(function(r){r.addEventListener('updatefound',function(){var w=r.installing;if(w)w.addEventListener('statechange',function(){if(w.state==='installed'&&navigator.serviceWorker.controller)w.postMessage('atualizar')})})}).catch(function(){})}" +
  "if(document.readyState==='complete')setTimeout(iniciar,1500);else addEventListener('load',function(){setTimeout(iniciar,1500)});" +
  // cor da barra do sistema acompanha o tema claro/escuro
  "var meta=document.querySelector('meta[name=theme-color]');function cor(){if(meta)meta.setAttribute('content',document.documentElement.getAttribute('data-theme')==='light'?'#ffffff':'#000000')}cor();new MutationObserver(cor).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});" +
  // sem internet
  "var off=document.createElement('div');off.className='pwa-off';off.setAttribute('role','status');off.textContent='Sem internet. Mostrando os últimos dados salvos.';" +
  "function rede(){if(!document.body)return;if(!off.parentNode)document.body.appendChild(off);off.classList.toggle('on',!navigator.onLine)}addEventListener('online',rede);addEventListener('offline',rede);if(!navigator.onLine)addEventListener('DOMContentLoaded',rede);" +
  "if(app)return;" +
  // botão Instalar (Chrome, Edge, Android) ou instruções (iPhone/iPad no Safari)
  "var ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);var pedido=null,btn=null;" +
  "function botao(){if(btn)return btn;var t=document.getElementById('theme-btn')||document.getElementById('tema');if(!t)return null;btn=document.createElement('button');btn.type='button';btn.className='pwa-inst';btn.hidden=true;btn.setAttribute('aria-label','Instalar o app Tempo e Chuva');" +
  "btn.innerHTML='<svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 3v12M7 10l5 5 5-5M5 21h14\"></path></svg><span>Instalar app</span>';t.parentNode.insertBefore(btn,t);btn.addEventListener('click',instalar);return btn}" +
  "function mostrar(){var b=botao();if(b)b.hidden=false;else addEventListener('DOMContentLoaded',function(){var b=botao();if(b)b.hidden=false})}" +
  "addEventListener('beforeinstallprompt',function(e){e.preventDefault();pedido=e;mostrar()});" +
  "addEventListener('appinstalled',function(){pedido=null;if(btn)btn.hidden=true});" +
  "function instalar(){if(pedido){pedido.prompt();pedido.userChoice.then(function(c){if(c&&c.outcome==='accepted'&&btn)btn.hidden=true;pedido=null});return}if(ios)folha()}" +
  "function folha(){var f=document.getElementById('pwa-sheet');if(!f){f=document.createElement('div');f.id='pwa-sheet';f.className='pwa-sheet';f.setAttribute('role','dialog');f.setAttribute('aria-label','Como instalar');" +
  "f.innerHTML='<strong>Instalar o Tempo e Chuva</strong>No Safari do iPhone ou iPad:<ol><li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li><li>Escolha <b>Adicionar à Tela de Início</b>.</li><li>Toque em <b>Adicionar</b>.</li></ol><button type=\"button\">Entendi</button>';" +
  "f.querySelector('button').addEventListener('click',function(){f.hidden=true});document.body.appendChild(f)}f.hidden=false}" +
  "if(ios&&/safari/i.test(navigator.userAgent)&&!/crios|fxios|edgios/i.test(navigator.userAgent))mostrar();" +
  "})();";

module.exports = { HEAD, CSS, SCRIPT };
