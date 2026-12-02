// Mapa do tempo: satélite, radar, chuva, vento, massas de ar e mar.
// Usado em duas partes do site: a página /mapa-do-tempo (Brasil, mundo e globo) e a página inicial,
// logo abaixo do mapa de avisos do Brasil (mundo e globo).
// Os dados e o mapa animado vêm do Windy (embed público e gratuito, com a marca deles visível),
// que junta satélites GOES/Meteosat, radares e modelos ECMWF/GFS. Nada aqui é inventado:
// o site só escolhe a camada e o enquadramento.
// A visão de globo é nossa (server/globo-cliente.js, WebGL): medições reais dos aeroportos do mundo (METAR da NOAA,
// server/globo-tempo.js). Só as camadas do mar no globo (e a temperatura do mar, que o Windy não libera no embed)
// usam o earth.nullschool.net, também público, com dados WAVEWATCH III, OSCAR e OSTIA.

// Ícones de linha (24x24, traço na cor do texto), no lugar de emojis.
const IC = {
  satelite: '<path d="M13 7 9 3 5 7l4 4"/><path d="m17 11 4 4-4 4-4-4"/><path d="m8 12 4 4 6-6-4-4Z"/><path d="m16 8 3-3"/><path d="M9 21a6 6 0 0 0-6-6"/>',
  radar: '<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/>',
  chuva: '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/>',
  raio: '<path d="M6 16.3A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 .5 9"/><path d="m13 12-3 5h4l-3 5"/>',
  nuvem: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z"/>',
  vento: '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/>',
  rajada: '<path d="M3 8h10a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h6"/><path d="M19 5l2-1M20 9h2"/>',
  termometro: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  camadas: '<path d="m12 2 10 5-10 5L2 7Z"/><path d="m2 12 10 5 10-5"/><path d="m2 17 10 5 10-5"/>',
  gota: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
  pressao: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  ondas: '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
  ondulacao: '<path d="M2 17c3 0 4-2 5-5s3-7 7-7c3 0 5 2 5 4-2-1-5 0-5 3s3 5 8 5"/><path d="M2 21h20"/>',
  mar: '<path d="M10 4a2 2 0 0 1 4 0v6.5a3.5 3.5 0 1 1-4 0Z"/><path d="M2 20c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2c1.3 0 1.9.5 2.5 1"/>',
  correntes: '<path d="M3 8c3-3 6 3 9 0s6-3 9 0"/><path d="m18 5 3 3-3 3"/><path d="M3 16c3-3 6 3 9 0s6-3 9 0"/><path d="m18 13 3 3-3 3"/>',
  brasil: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  mundo: '<path d="M14.1 6.3 9.9 4.2a2 2 0 0 0-1.8 0L3.6 6.4A1 1 0 0 0 3 7.3v12.1a1 1 0 0 0 1.4.9l3.7-1.8a2 2 0 0 1 1.8 0l4.2 2.1a2 2 0 0 0 1.8 0l4.5-2.2a1 1 0 0 0 .6-.9V5.4a1 1 0 0 0-1.4-.9l-3.7 1.8a2 2 0 0 1-1.8 0Z"/><path d="M15 6v15"/><path d="M9 3v15"/>',
  globo: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  expandir: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>',
  mao: '<path d="M18 11V6a2 2 0 0 0-4 0v1"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>'
};
const icone = (n, t) => '<svg width="' + (t || 16) + '" height="' + (t || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + '</svg>';

// camada: [id, rótulo, overlay do Windy (null = só no nullschool), nível, ícone, explicação,
//          caminho no nullschool, overlay no nullschool, aviso quando o globo mostra algo parecido]
const GRUPOS = [
  ['Agora', [
    ['satelite', 'Satélite', 'satellite', '', 'satelite', 'Imagem de satélite das nuvens, atualizada a cada poucos minutos.', 'wind/surface/level', 'total_cloud_water', 'No globo não há foto de satélite: mostra a água das nuvens (modelo GFS).'],
    ['radar', 'Radar', 'radar', '', 'radar', 'Chuva vista pelos radares meteorológicos onde há cobertura.', 'wind/surface/level', 'precip_3hr', 'No globo não há radar: mostra a chuva das últimas 3 horas (modelo GFS).']
  ]],
  ['Chuva e temporais', [
    ['chuva', 'Chuva', 'rain', '', 'chuva', 'Chuva e trovoadas previstas, em milímetros por hora. Avance no tempo na barra de baixo do mapa.', 'wind/surface/level', 'precip_3hr', ''],
    ['temporais', 'Raios e temporais', 'thunder', '', 'raio', 'Onde a previsão indica tempestades com raios.', 'wind/surface/level', 'cape', 'No globo: energia para tempestades (CAPE). Quanto mais forte a cor, mais chance de temporal com raios.'],
    ['nuvens', 'Nuvens', 'clouds', '', 'nuvem', 'Cobertura de nuvens prevista.', 'wind/surface/level', 'total_cloud_water', '']
  ]],
  ['Ar', [
    ['vento', 'Vento', 'wind', '', 'vento', 'Direção e velocidade do vento perto do chão, em km/h.', 'wind/surface/level', '', ''],
    ['rajadas', 'Rajadas', 'gust', '', 'rajada', 'Rajadas de vento, os picos mais fortes.', 'wind/surface/level', 'wind_gust', ''],
    ['temperatura', 'Temperatura', 'temp', '', 'termometro', 'Temperatura do ar a 2 metros do chão.', 'wind/surface/level', 'temp', ''],
    ['massas', 'Massas de ar', 'temp', '850h', 'camadas', 'Temperatura a cerca de 1.500 m de altitude (850 hPa): mostra as massas de ar quente e fria e as frentes chegando, sem o efeito do sol no chão. As linhas são a pressão.', 'wind/isobaric/850hPa', 'temp', ''],
    ['umidade', 'Umidade', 'rh', '', 'gota', 'Umidade relativa do ar. Abaixo de 30% é tempo muito seco.', 'wind/surface/level', 'relative_humidity', ''],
    ['pressao', 'Pressão', 'pressure', '', 'pressao', 'Pressão ao nível do mar: centros de alta (tempo firme) e de baixa (chuva e vento).', 'wind/surface/level', 'mean_sea_level_pressure', '']
  ]],
  ['Mar', [
    ['ondas', 'Ondas', 'waves', '', 'ondas', 'Altura e direção das ondas.', 'ocean/primary/waves', 'significant_wave_height', ''],
    ['ondulacao', 'Ondulação', 'swell1', '', 'ondulacao', 'Ondulação (swell): ondas longas que vêm de tempestades distantes no oceano.', 'ocean/primary/waves', 'significant_wave_height', 'No globo: altura das ondas, com a ondulação animada.'],
    ['mar', 'Temperatura do mar', null, '', 'mar', 'Temperatura da água na superfície do mar. As setas são as correntes.', 'ocean/surface/currents', 'sea_surface_temp', ''],
    ['correntes', 'Correntes', 'currents', '', 'correntes', 'Correntes marítimas na superfície.', 'ocean/surface/currents', '', '']
  ]]
];
const CAMADAS = [].concat(...GRUPOS.map((g) => g[1]));
const AREAS = { brasil: 'Brasil', mundo: 'Mundo', globo: 'Globo 3D' };

const GC = require('./globo-cliente');
const GT_URL = '/js/globo-tempo.' + GC.VERSAO + '.js';
const CSS = GC.CSS + `
.mtc{min-width:0}
.mt-bar{display:flex;flex-wrap:wrap;gap:14px 26px;margin:0 0 16px}
.mt-g{display:flex;flex-direction:column;gap:8px;min-width:0}
.mt-gl{font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--muted)}
.mt-c{display:flex;flex-wrap:wrap;gap:6px}
.mt-b{display:inline-flex;align-items:center;gap:7px;font:inherit;font-size:13.5px;font-weight:600;line-height:1;padding:8px 13px 8px 11px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--soft);cursor:pointer;white-space:nowrap;transition:background .18s,border-color .18s,color .18s,box-shadow .18s}
.mt-b svg{flex:none;opacity:.8;transition:color .18s,opacity .18s}
.mt-b:hover{color:var(--text);border-color:var(--line-2,var(--line2,var(--line)))}
.mt-b:focus-visible{outline:2px solid #0EA5E9;outline-offset:2px}
.mt-b[aria-pressed=true]{background:rgba(14,165,233,.13);border-color:rgba(14,165,233,.6);color:var(--text);box-shadow:0 0 0 3px rgba(14,165,233,.12)}
.mt-b[aria-pressed=true] svg{color:#0EA5E9;opacity:1}
.mt-frame{border:1px solid var(--line-2,var(--line2,var(--line)));border-radius:20px;overflow:hidden;background:var(--card);box-shadow:var(--shadow,0 24px 60px -32px rgba(0,0,0,.7))}
.mt-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 14px;padding:10px 10px 10px 16px;border-bottom:1px solid var(--line)}
.mt-tit{display:flex;align-items:center;gap:10px;min-width:0;font-size:15px;font-weight:700;color:var(--text)}
.mt-tit .mt-nome{display:inline-flex;align-items:center;gap:8px;min-width:0}
.mt-tit .mt-nome svg{color:#0EA5E9}
.mt-live{display:inline-flex;align-items:center;gap:6px;font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#16A34A;padding:4px 8px;border-radius:999px;background:rgba(34,197,94,.13)}
:root:not([data-theme=light]) .mt-live{color:#4ADE80}
.mt-live i{width:6px;height:6px;border-radius:50%;background:currentColor;animation:mtpulso 1.8s ease-in-out infinite}
@keyframes mtpulso{50%{opacity:.25}}
.mt-lugar{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:280px;padding:4px 10px 4px 8px;border-radius:999px;border:1px solid var(--line);background:var(--hover);color:var(--soft);font-size:12.5px;font-weight:600}
.mt-lugar[hidden]{display:none}
.mt-lugar svg{flex:none;color:#F43F5E}
.mt-lugar b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mt-acoes{display:flex;align-items:center;gap:8px}
.mt-seg{display:inline-flex;padding:3px;gap:2px;border-radius:12px;background:var(--hover);border:1px solid var(--line)}
.mt-seg .mt-b{border:0;background:transparent;padding:7px 12px;border-radius:9px;box-shadow:none;color:var(--muted)}
.mt-seg .mt-b:hover{color:var(--text)}
.mt-seg .mt-b[aria-pressed=true]{background:var(--card);color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 1px var(--line)}
.mt-abre{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:10px;border:1px solid var(--line);color:var(--muted);background:var(--card);transition:color .18s,border-color .18s}
.mt-abre:hover{color:var(--text);border-color:var(--line-2,var(--line2,var(--line)))}
.mt-map{position:relative;background:#0b1220;height:min(72vh,700px);min-height:420px}
.mt-map iframe{position:absolute;inset:0;width:100%;height:100%;border:0;transform-origin:50% 50%;transition:transform .4s cubic-bezier(.2,.8,.2,1),opacity .35s ease}
.mt-zoom{position:absolute;right:12px;top:12px;z-index:3;display:flex;flex-direction:column;gap:8px}.mt-zoom[hidden]{display:none}
.mt-zb{width:44px;height:44px;display:grid;place-items:center;padding:0;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(10,10,10,.78);color:#fff;cursor:pointer;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .15s,opacity .2s}.mt-zb:hover{border-color:rgba(255,255,255,.5)}.mt-zb:active{transform:scale(.92)}.mt-zb:disabled{opacity:.35;cursor:default}
.mt-zoom.ld .mt-zb{position:relative}.mt-zoom.ld::after{content:"";position:absolute;left:50%;bottom:-18px;width:14px;height:14px;margin-left:-7px;border-radius:50%;border:2px solid rgba(255,255,255,.25);border-top-color:#fff;animation:mtgira .8s linear infinite}@keyframes mtgira{to{transform:rotate(360deg)}}
.mt-esc{position:absolute;inset:0;z-index:2;display:flex;align-items:flex-end;justify-content:center;padding:18px;border:0;margin:0;background:linear-gradient(to top,rgba(0,0,0,.35),transparent 40%);cursor:pointer;font:inherit}
.mt-esc span{display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border-radius:999px;background:rgba(10,10,10,.78);color:#fff;font-size:13.5px;font-weight:600;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:0 8px 24px -8px rgba(0,0,0,.6)}
@media (hover:hover) and (pointer:fine){.mt-esc{display:none}}
.mt-foot{display:flex;gap:10px;align-items:flex-start;padding:12px 16px;border-top:1px solid var(--line);color:var(--soft);font-size:14px;line-height:1.55}
.mt-foot>svg{flex:none;margin-top:2px;color:#0EA5E9}
.mt-info{margin:0;min-height:1.55em}
.mt-fonte{margin:10px 2px 0;font-size:12.5px;line-height:1.55;color:var(--muted)}
.mt-fonte a{color:inherit;text-decoration:underline;text-underline-offset:2px}
@media (max-width:600px){.mt-lugar{max-width:44vw}.mt-bar{flex-wrap:nowrap;overflow-x:auto;gap:16px;margin:0 -16px 12px;padding:0 16px 6px;scrollbar-width:none;-webkit-overflow-scrolling:touch}.mt-bar::-webkit-scrollbar{display:none}.mt-bar .mt-g{flex:none}.mt-bar .mt-c{flex-wrap:nowrap}
.mt-frame{border-radius:16px}.mt-head{padding:10px 10px 10px 12px}.mt-tit{font-size:14px}.mt-seg .mt-b{padding:7px 10px}.mt-map{height:62vh;min-height:360px}.mt-foot{font-size:13.5px;padding:10px 12px}}`;

// Comportamento de uma instância do mapa (R = elemento raiz, O = opções).
const MT = `function MT(R,O){var C=${JSON.stringify(CAMADAS.map((c) => [c[0], c[2], c[3], c[1], c[5], c[6], c[7], c[8]]))};
var f=R.querySelector('iframe'),box=f.parentNode,info=R.querySelector('.mt-info'),nome=R.querySelector('.mt-nome'),esc=R.querySelector('.mt-esc'),abre=R.querySelector('.mt-abre'),cam=O.cam,area=O.area,ok=!O.lazy,lug=R.querySelector('.mt-lugar'),zb=R.querySelector('.mt-zoom'),L=null,zm=1,ZMAX=4000,gt=null,gtq=0,semGL=!O.gt,gtz=[1,0.75,8],gtInfo='';
// globo próprio (server/globo-cliente.js): medições dos aeroportos desenhadas em WebGL; o mar segue no nullschool
var GTC=['satelite','radar','chuva','temporais','nuvens','vento','rajadas','temperatura','massas','umidade','pressao'];
function atual(){return C.filter(function(x){return x[0]===cam})[0];}
function proprio(c){return area==='globo'&&!semGL&&GTC.indexOf(c[0])>=0;}
function abreGT(){if(gt){gt.mostrar(true);gt.camada(cam);return;}if(gtq)return;gtq=1;var s=document.createElement('script');s.src=O.gt;s.async=true;
s.onload=function(){try{gt=window.GT?window.GT(box,{cam:cam,lugar:L,info:function(t){gtInfo=t+(window.matchMedia&&matchMedia('(pointer:coarse)').matches?' Arraste para girar; dois dedos ou + e − para aproximar.':' Arraste para girar; roda do mouse ou + e − para aproximar.');if(proprio(atual()))info.textContent=gtInfo;},zoom:function(z,a,b){gtz=[z,a,b];if(zb){var bs=zb.querySelectorAll('[data-z]'),d0=z>=b-0.01,d1=z<=a+0.01;if(bs[0].disabled!==d0)bs[0].disabled=d0;if(bs[1].disabled!==d1)bs[1].disabled=d1;}},perdeu:function(){if(gt)gt.parar();gt=null;semGL=true;vai();}}):null;}catch(e){gt=null;}if(!gt)semGL=true;R.globo=gt;vai();};
s.onerror=function(){semGL=true;vai();};document.head.appendChild(s);}
// lugar escolhido na busca ou no mapa da página inicial (src/comp.js avisaLugar): o mapa centraliza e marca o ponto
function valido(d){return d&&isFinite(d.lat)&&isFinite(d.lon)&&Math.abs(d.lat)<=90&&Math.abs(d.lon)<=180?d:null;}
try{L=valido(window.tecLugar)||valido(JSON.parse(localStorage.getItem('tec-lugar')||'null'));}catch(e){}
if(O.hash)try{var h=(location.hash||'').slice(1).split('-');if(h[0]&&C.some(function(c){return c[0]===h[0]}))cam=h[0];if(O.areas.indexOf(h[1])>=0)area=h[1];}catch(e){}
function ns(c){var w=box.clientWidth||800,h=box.clientHeight||600,rr=Math.round(Math.min(w,h)/2-18);
var e=area==='brasil'?Math.round(rr*2.6):area==='mundo'?Math.round(rr*1.6):L?Math.round(rr*2.2):rr;e=Math.max(Math.round(rr*0.6),Math.min(ZMAX,Math.round(e*zm)));
return 'https://earth.nullschool.net/#current/'+c[5]+(c[6]?'/overlay='+c[6]:'')+'/orthographic='+(L?L.lon+','+L.lat:area==='brasil'?'-52,-15':area==='mundo'?'-35,0':'-40,-5')+','+e+(L?'/loc='+L.lon+','+L.lat:'');}
function url(){var c=C.filter(function(x){return x[0]===cam})[0],m=area==='mundo',p=window.innerWidth<600;if(area==='globo'||c[1]===null)return ns(c);
var q={type:'map',location:'coordinates',metricRain:'mm',metricTemp:'°C',metricWind:'km/h',zoom:L?(m?(p?2:4):(p?5:6)):m?(p?1:3):(p?3:4),overlay:c[1],level:c[2]||'surface',lat:L?L.lat:m?5:-15,lon:L?L.lon:m?-35:-52,marker:L?'true':'',message:'true',calendar:'now',pressure:c[0]==='massas'||c[0]==='pressao'?'true':'false'};
if(c[1]==='waves'||c[1]==='swell1')q.product='ecmwfWaves';
return 'https://embed.windy.com/embed.html?'+Object.keys(q).filter(function(k){return q[k]!==''}).map(function(k){return k+'='+encodeURIComponent(q[k])}).join('&');}
function marca(){R.querySelectorAll('[data-cam]').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-cam')===cam)});
R.querySelectorAll('[data-area]').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-area')===area)});
var c=C.filter(function(x){return x[0]===cam})[0],b=R.querySelector('[data-cam="'+cam+'"]');
if(nome&&b)nome.innerHTML=b.innerHTML;
var nsv=area==='globo'||c[1]===null,pp=proprio(c);if(zb){zb.hidden=!nsv;var bs=zb.querySelectorAll('[data-z]');bs[0].disabled=pp?gtz[0]>=gtz[2]-0.01:zm>=7.9;bs[1].disabled=pp?gtz[0]<=gtz[1]+0.01:zm<=0.61;}
if(pp)info.textContent=gtInfo||c[4];else info.textContent=(area==='globo'&&c[7]?c[7]:c[4])+(area==='globo'||c[1]===null?' Gire o globo arrastando; use + e − para aproximar ou afastar.':'');
if(lug){lug.hidden=!L;if(L){lug.querySelector('b').textContent=L.nome||'Seu lugar';lug.title='Lugar marcado no mapa: '+(L.nome||'escolhido na busca');}}
if(abre)abre.href='/mapa-do-tempo#'+cam+(area!=='brasil'?'-'+area:'');}
var ult='',tam=0,pend=false;
function vai(){marca();if(!ok)return;
if(proprio(atual())){Array.prototype.forEach.call(box.querySelectorAll('iframe'),function(x){x.style.display='none';});if(ult){f.src='about:blank';ult='';}abreGT();
if(O.hash)try{history.replaceState(null,'','#'+cam+(area!==O.areas[0]?'-'+area:''))}catch(e){}return;}
if(gt)gt.mostrar(false);Array.prototype.forEach.call(box.querySelectorAll('iframe'),function(x){x.style.display='';});
var u=url();if(u===ult)return;
// o globo se centraliza pelo tamanho da janela dele na hora que abre: só carrega com o quadro já medido
if(u.indexOf('nullschool')>=0&&box.clientWidth<50){pend=true;return;}
var ns2=ult.indexOf('nullschool')>=0&&u.indexOf('nullschool')>=0;ult=u;tam=box.clientWidth;
// o globo só lê o endereço quando abre: troca de camada nele precisa recarregar o quadro
if(ns2){f.src='about:blank';setTimeout(function(){if(ult===u)f.src=u;},60);}else f.src=u;
if(O.hash)try{history.replaceState(null,'','#'+cam+(area!==O.areas[0]?'-'+area:''))}catch(e){}}
function rola(){var b=R.querySelector('[data-cam][aria-pressed=true]'),bar=R.querySelector('.mt-bar');if(b&&bar&&window.innerWidth<600)bar.scrollLeft=b.offsetLeft-bar.clientWidth/2+b.clientWidth/2;}
R.addEventListener('click',function(e){var z=e.target.closest('[data-z]');if(z){var k=parseFloat(z.dataset.z);if(gt&&proprio(atual()))gt.zoom(k>1?1.7:1/1.7);else zoom(k);return;}var b=e.target.closest('[data-cam],[data-area]');if(!b)return;if(b.dataset.cam)cam=b.dataset.cam;if(b.dataset.area&&b.dataset.area!==area){area=b.dataset.area;zm=1;}vai();});
// zoom do globo: o quadro atual amplia na hora (animação) e a versão nítida carrega por trás, entrando quando fica pronta
var vis=f;function zoom(k){var nz=Math.max(0.6,Math.min(8,zm*k));if(Math.abs(nz-zm)<1e-3)return;var z0=zm;zm=nz;var u=url();if(u===ult){zm=z0;marca();return;}ult=u;marca();var reduz=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;vis._s=(vis._s||1)*(nz/z0);if(!reduz)vis.style.transform='scale('+vis._s+')';var nf=document.createElement('iframe');nf.title=f.title;nf.setAttribute('allowfullscreen','');nf.setAttribute('referrerpolicy','strict-origin-when-cross-origin');box.insertBefore(nf,box.firstChild);f=nf;setTimeout(function(){if(f!==nf)return;nf.addEventListener('load',function(){setTimeout(troca,1100);});nf.src=u;},60);if(zb)zb.classList.add('ld');var feito=false;function troca(){if(feito||f!==nf)return;feito=true;var velhos=Array.prototype.slice.call(box.querySelectorAll('iframe')).filter(function(x){return x!==nf});velhos.forEach(function(x){x.style.opacity='0';});vis=nf;if(zb)zb.classList.remove('ld');setTimeout(function(){velhos.forEach(function(x){x.remove();});},400);}setTimeout(troca,5000);}
window.addEventListener('tec-lugar',function(e){L=valido(e.detail);if(gt)gt.lugar(L);vai();});
if(esc)esc.addEventListener('click',function(){esc.remove();});
if(O.hash)window.addEventListener('hashchange',function(){var h=location.hash.slice(1).split('-');if(C.some(function(c){return c[0]===h[0]})){cam=h[0];area=O.areas.indexOf(h[1])>=0?h[1]:O.areas[0];vai();}});
var tw=0;function mediu(){var w=box.clientWidth;if(w<50)return;if(pend){pend=false;vai();return;}clearTimeout(tw);tw=setTimeout(function(){if(ult.indexOf('nullschool')<0||Math.abs(box.clientWidth-tam)<60)return;var u=url();ult='';f.src='about:blank';setTimeout(function(){ult=u;tam=box.clientWidth;f.src=u;},60);},400);}
if(window.ResizeObserver)new ResizeObserver(mediu).observe(box);else window.addEventListener('resize',mediu);
marca();setTimeout(rola,0);
// na página inicial o mapa só carrega quando a seção aparece na tela (nada pesa na abertura do site nem na rolagem até lá)
if(O.lazy&&window.IntersectionObserver){var io=new IntersectionObserver(function(en){if(en.some(function(x){return x.isIntersecting})){io.disconnect();ok=true;vai();}},{threshold:0.15});io.observe(R);}
else{ok=true;if(document.readyState==='complete')vai();else window.addEventListener('load',vai);}}`;

function script(id, o) {
  return '(function(){' + MT + 'var n=0;function go(){var R=document.getElementById(' + JSON.stringify(id) + ');if(!R){if(++n<60)setTimeout(go,250);return;}MT(R,' + JSON.stringify(o) + ');}' +
    'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",go);else go();})();';
}

const escH = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// HTML do mapa. o: { id, areas (a primeira é a inicial), cam, escudo (toque para mexer no celular), abrir (botão de tela cheia) }
function componente(o) {
  const cam = o.cam || 'satelite';
  const c0 = CAMADAS.find((c) => c[0] === cam);
  return '<div class="mtc" id="' + o.id + '">' +
    '<div class="mt-bar" role="toolbar" aria-label="Camadas do mapa">' + GRUPOS.map((g) => '<div class="mt-g"><span class="mt-gl">' + escH(g[0]) + '</span><div class="mt-c">' +
      g[1].map((c) => '<button type="button" class="mt-b" data-cam="' + c[0] + '" aria-pressed="' + (c[0] === cam) + '">' + icone(c[4]) + escH(c[1]) + '</button>').join('') + '</div></div>').join('') + '</div>' +
    '<div class="mt-frame">' +
    '<div class="mt-head"><div class="mt-tit"><span class="mt-live"><i></i>Ao vivo</span><span class="mt-nome">' + icone(c0[4]) + escH(c0[1]) + '</span><span class="mt-lugar" hidden>' + icone('brasil', 14) + '<b></b></span></div>' +
    '<div class="mt-acoes"><div class="mt-seg" role="group" aria-label="Área do mapa">' +
      o.areas.map((a, i) => '<button type="button" class="mt-b" data-area="' + a + '" aria-pressed="' + (i === 0) + '">' + icone(a) + AREAS[a] + '</button>').join('') + '</div>' +
      (o.abrir ? '<a class="mt-abre" href="/mapa-do-tempo" title="Abrir o mapa do tempo em tela cheia" aria-label="Abrir o mapa do tempo em tela cheia">' + icone('expandir') + '</a>' : '') + '</div></div>' +
    '<div class="mt-map"><iframe title="Mapa do tempo animado" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>' +
      '<div class="mt-zoom" hidden><button type="button" class="mt-zb" data-z="1.7" aria-label="Aproximar o globo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" class="mt-zb" data-z="0.5882" aria-label="Afastar o globo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button></div>' +
      (o.escudo ? '<button type="button" class="mt-esc" aria-label="Tocar para mexer no mapa"><span>' + icone('mao') + 'Toque para mexer no mapa</span></button>' : '') + '</div>' +
    '<div class="mt-foot">' + icone('info', 18) + '<p class="mt-info" role="status"></p></div>' +
    '</div>' +
    '<p class="mt-fonte">Mapa e dados: <a href="https://www.windy.com" target="_blank" rel="noopener">Windy.com</a> (satélites GOES e Meteosat, radares, modelos ECMWF e GFS). Globo 3D: medições dos aeroportos do mundo (METAR, <a href="https://aviationweather.gov" target="_blank" rel="noopener">NOAA Aviation Weather Center</a>) sobre o mapa do Natural Earth. Mar no globo e temperatura do mar: <a href="https://earth.nullschool.net" target="_blank" rel="noopener">earth.nullschool.net</a> (WAVEWATCH III, OSCAR e OSTIA). Camadas de previsão são modelo, não observação.</p>' +
    '</div>';
}

// Seção da página inicial, logo abaixo do mapa de avisos do Brasil.
const LANDING = {
  HTML: componente({ id: 'mt-mundo', areas: ['globo', 'mundo'], cam: 'vento', escudo: true, abrir: true }),
  CSS: CSS + '\n.mt-sec{padding-top:72px;scroll-margin-top:56px}.mt-sec .sec-head{margin-bottom:28px}@media (max-width:600px){.mt-sec{padding-top:48px}}',
  SCRIPT: script('mt-mundo', { areas: ['globo', 'mundo'], cam: 'vento', area: 'globo', hash: false, lazy: true, gt: GT_URL })
};

const PAG_CSS = 'main.mt{max-width:1280px}@media (max-width:600px){main.mt h1{font-size:30px}main.mt .sub{font-size:15px;margin-bottom:10px}}';

function pagina(base) {
  const P = require('./paginas');
  const corpo = '<nav class="bc" aria-label="Você está em"><a href="/">Início</a> › <span aria-current="page">Mapa do tempo</span></nav>' +
    '<h1>Mapa do tempo ao vivo</h1><p class="sub">Satélite, radar, chuva, raios, vento, massas de ar e mar (ondas, correntes e temperatura da água), no Brasil, no mundo e num globo 3D. Escolha a camada e use a barra de baixo do mapa para avançar no tempo. Para os avisos oficiais por cidade, veja o <a href="/">mapa de avisos do INMET</a>.</p>' +
    componente({ id: 'mt', areas: ['brasil', 'mundo', 'globo'], cam: 'satelite' }) +
    '<noscript><p>Ative o JavaScript para ver o mapa, ou abra direto no <a href="https://www.windy.com/-15/-52">Windy</a>.</p></noscript>';
  return P.pagina({
    title: 'Mapa do tempo ao vivo: satélite, chuva, vento e mar | Tempo e Chuva',
    desc: 'Mapa do tempo do Brasil e do mundo ao vivo: imagem de satélite, radar, chuva, raios, vento, temperatura, massas de ar, ondas, correntes e temperatura do mar, também num globo 3D.',
    canonical: base + '/mapa-do-tempo', corpo: corpo, css: CSS + PAG_CSS,
    extraJs: script('mt', { areas: ['brasil', 'mundo', 'globo'], cam: 'satelite', area: 'brasil', hash: true, lazy: false, gt: GT_URL })
  }).replace('<main>', '<main class="mt">');
}

module.exports = { pagina, componente, icone, CAMADAS, LANDING };
