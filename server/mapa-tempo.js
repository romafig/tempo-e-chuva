// Página /mapa-do-tempo: segundo mapa, com satélite, radar, chuva, vento, massas de ar e mar.
// Os dados e o mapa animado vêm do Windy (embed público e gratuito, com a marca deles visível),
// que junta satélites GOES/Meteosat, radares e modelos ECMWF/GFS. Nada aqui é inventado:
// o site só escolhe a camada e o enquadramento (Brasil ou mundo).
const P = require('./paginas');

// camada: [rótulo, overlay do Windy, nível, ícone, explicação curta]
const GRUPOS = [
  ['Agora', [
    ['satelite', 'Satélite', 'satellite', '', '🛰️', 'Imagem de satélite das nuvens, atualizada a cada poucos minutos.'],
    ['radar', 'Radar', 'radar', '', '📡', 'Chuva vista pelos radares meteorológicos onde há cobertura.']
  ]],
  ['Chuva e temporais', [
    ['chuva', 'Chuva', 'rain', '', '🌧️', 'Chuva e trovoadas previstas, em milímetros por hora. Avance no tempo na barra de baixo.'],
    ['temporais', 'Raios e temporais', 'thunder', '', '⛈️', 'Onde a previsão indica tempestades com raios.'],
    ['nuvens', 'Nuvens', 'clouds', '', '☁️', 'Cobertura de nuvens prevista.']
  ]],
  ['Ar', [
    ['vento', 'Vento', 'wind', '', '💨', 'Direção e velocidade do vento perto do chão, em km/h.'],
    ['rajadas', 'Rajadas', 'gust', '', '🌬️', 'Rajadas de vento, os picos mais fortes.'],
    ['temperatura', 'Temperatura', 'temp', '', '🌡️', 'Temperatura do ar a 2 metros do chão.'],
    ['massas', 'Massas de ar', 'temp', '850h', '🧭', 'Temperatura a cerca de 1.500 m de altitude (850 hPa): mostra as massas de ar quente e fria e as frentes chegando, sem o efeito do sol no chão. As linhas são a pressão.'],
    ['umidade', 'Umidade', 'rh', '', '💧', 'Umidade relativa do ar. Abaixo de 30% é tempo muito seco.'],
    ['pressao', 'Pressão', 'pressure', '', '🌀', 'Pressão ao nível do mar: centros de alta (tempo firme) e de baixa (chuva e vento).']
  ]],
  ['Mar', [
    ['ondas', 'Ondas', 'waves', '', '🌊', 'Altura e direção das ondas.'],
    ['ondulacao', 'Ondulação', 'swell1', '', '🏄', 'Ondulação (swell): ondas longas que vêm de tempestades distantes no oceano.'],
    ['correntes', 'Correntes', 'currents', '', '↗️', 'Correntes marítimas na superfície.']
  ]]
];
const CAMADAS = [].concat(...GRUPOS.map((g) => g[1]));

const CSS = `main.mt{max-width:1280px}
.mt-bar{display:flex;flex-wrap:wrap;gap:14px 22px;margin:6px 0 12px}
.mt-g{display:flex;flex-direction:column;gap:6px;min-width:0}.mt-g>span{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.mt-c{display:flex;flex-wrap:wrap;gap:6px}
.mt-b{font:inherit;font-size:14px;font-weight:600;padding:7px 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--text);cursor:pointer;white-space:nowrap;transition:background .2s,border-color .2s}
.mt-b:hover{border-color:var(--soft)}.mt-b[aria-pressed=true]{background:#0EA5E9;border-color:#0EA5E9;color:#fff}
.mt-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:0 0 8px}
.mt-info{margin:0;color:var(--soft);font-size:15px;min-height:1.4em;flex:1 1 320px}
.mt-map{position:relative;border:1px solid var(--line);border-radius:18px;overflow:hidden;background:#0b1220;height:min(74vh,720px);min-height:420px}
.mt-map iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
@media (max-width:600px){main.mt h1{font-size:30px}main.mt .sub{font-size:15px;margin-bottom:10px}.mt-map{height:64vh;min-height:360px;border-radius:14px}.mt-bar{flex-wrap:nowrap;overflow-x:auto;gap:14px;margin:0 -16px 10px;padding:0 16px 6px;scrollbar-width:none;-webkit-overflow-scrolling:touch}.mt-bar::-webkit-scrollbar{display:none}.mt-bar .mt-g{flex:none}.mt-bar .mt-c{flex-wrap:nowrap}.mt-info{font-size:14px}}`;

const SCRIPT = `(function(){var C=${JSON.stringify(CAMADAS.map((c) => [c[0], c[2], c[3], c[1], c[5]]))};
var f=document.getElementById('mt-f'),info=document.getElementById('mt-info'),cam='satelite',area='brasil';
try{var h=(location.hash||'').slice(1).split('-');if(h[0]&&C.some(function(c){return c[0]===h[0]}))cam=h[0];if(h[1]==='mundo')area='mundo';}catch(e){}
function url(){var c=C.filter(function(x){return x[0]===cam})[0],m=area==='mundo',p=window.innerWidth<600;
var q={type:'map',location:'coordinates',metricRain:'mm',metricTemp:'°C',metricWind:'km/h',zoom:m?(p?1:3):(p?3:4),overlay:c[1],level:c[2]||'surface',lat:m?5:-15,lon:m?-35:-52,message:'true',calendar:'now',pressure:c[0]==='massas'||c[0]==='pressao'?'true':'false'};
if(c[1]==='waves'||c[1]==='swell1')q.product='ecmwfWaves';
return 'https://embed.windy.com/embed.html?'+Object.keys(q).filter(function(k){return q[k]!==''}).map(function(k){return k+'='+encodeURIComponent(q[k])}).join('&');}
function marca(){document.querySelectorAll('[data-cam]').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-cam')===cam)});
document.querySelectorAll('[data-area]').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-area')===area)});
var c=C.filter(function(x){return x[0]===cam})[0];info.textContent=c[4];}
var ult='';function vai(){marca();var u=url();if(u===ult)return;ult=u;f.src=u;try{history.replaceState(null,'','#'+cam+(area==='mundo'?'-mundo':''))}catch(e){}}
function rola(){var b=document.querySelector('[data-cam][aria-pressed=true]');if(b&&b.scrollIntoView&&window.innerWidth<600)b.scrollIntoView({block:'nearest',inline:'center'});}
document.addEventListener('click',function(e){var b=e.target.closest('[data-cam],[data-area]');if(!b)return;if(b.dataset.cam)cam=b.dataset.cam;if(b.dataset.area)area=b.dataset.area;vai();});setTimeout(rola,0);
window.addEventListener('hashchange',function(){var h=location.hash.slice(1).split('-');if(C.some(function(c){return c[0]===h[0]})){cam=h[0];area=h[1]==='mundo'?'mundo':'brasil';vai();}});
vai();})();`;

function pagina(base) {
  const esc = P.esc;
  const corpo = '<nav class="bc" aria-label="Você está em"><a href="/">Início</a> › <span aria-current="page">Mapa do tempo</span></nav>' +
    '<h1>Mapa do tempo ao vivo</h1><p class="sub">Satélite, radar, chuva, raios, vento, massas de ar e mar (ondas e correntes), no Brasil e no mundo. Escolha a camada e use a barra de baixo do mapa para avançar no tempo.</p>' +
    '<div class="mt-bar">' + GRUPOS.map((g) => '<div class="mt-g"><span>' + esc(g[0]) + '</span><div class="mt-c">' +
      g[1].map((c) => '<button type="button" class="mt-b" data-cam="' + c[0] + '" aria-pressed="false">' + c[4] + ' ' + esc(c[1]) + '</button>').join('') + '</div></div>').join('') + '</div>' +
    '<div class="mt-top"><p class="mt-info" id="mt-info" role="status"></p><div class="mt-c" role="group" aria-label="Área do mapa">' +
    '<button type="button" class="mt-b" data-area="brasil" aria-pressed="true">📍 Brasil</button><button type="button" class="mt-b" data-area="mundo" aria-pressed="false">🌎 Mundo</button></div></div>' +
    '<div class="mt-map"><iframe id="mt-f" title="Mapa do tempo animado" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' +
    '<p class="muted" style="margin-top:10px">Mapa e dados: <a href="https://www.windy.com" target="_blank" rel="noopener">Windy.com</a>, com satélites GOES e Meteosat, radares e os modelos de previsão ECMWF e GFS. As camadas de previsão são modelo, não observação; para avisos oficiais por cidade, veja o <a href="/">mapa de avisos do INMET</a>.</p>' +
    '<noscript><p>Ative o JavaScript para ver o mapa, ou abra direto no <a href="https://www.windy.com/-15/-52">Windy</a>.</p></noscript>';
  return P.pagina({
    title: 'Mapa do tempo ao vivo: satélite, chuva, vento e mar | Tempo e Chuva',
    desc: 'Mapa do tempo do Brasil e do mundo ao vivo: imagem de satélite, radar, chuva, raios, vento, temperatura, massas de ar, ondas e correntes do mar.',
    canonical: base + '/mapa-do-tempo', corpo: corpo, css: CSS + '', extraJs: SCRIPT
  }).replace('<main>', '<main class="mt">');
}

module.exports = { pagina, CAMADAS };
