// Globo de acessos da central (só do dono): o mapa-múndi em pontos, girando devagar, com as divisas dos
// estados do Brasil e um ponto aceso em cada cidade de onde vieram visitas. Verde pulsando = no site agora.
// Arraste para girar, role ou use + e − para aproximar. Desenho próprio em canvas, sem biblioteca.
//
// - Terra em pontos: grade de 2° gerada do Natural Earth 1:110m (domínio público), a mesma do globo do Preggos.
// - Divisas dos estados e contorno do Brasil: tirados da malha de municípios do IBGE que o site já usa
//   (data/brasil-municipios.topojson): um trecho é divisa quando separa municípios de estados diferentes,
//   e é contorno do país quando só um município o usa.
// - Posição de cada visita: centro do município do IBGE (cidade + UF da base DB-IP); se não achar, o ponto
//   da própria DB-IP (marcado como aproximado).
const fs = require('fs');
const path = require('path');
const L = require('./lugares');
const V = require('./visitas');
const GEO = require('./geoip');

const LAND_STEP = 2, LAND_COLS = 180, LAND_ROWS = 90;
const LAND_B64 = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAfAP8HAAAAAAAAAAAAAAAAAAAAAADo//z//wcAAAAAAAACAAAAAAAAAAAAhvvw//8PAPABAAAAwAMAAAAAAAAAwADkw////wEABAAAAABgAAAAAAAAAADAUT8A/v8PAAAAAAwA/j8AuAEAAAAAcBHtDcD/fwAAAAAwAPz/fwMAABCAAQD5w/wD8P8FAAAcAIL7//9//xOAAP/ff0668QD/HwAA+A8At///////v3/w/////x8++B8AAOD/1//7////////jP////+/+AE/gAcAn9f//////////w/w/////wEs4AEAAHz+////////////gL////8HeAAcAADg5///////////9ADgAf7/f4AnAAAAAH78////////H0QAAAiA//8f8AcAAIBB4////////38ADwAQAOD//5//AQAAHAT/////////A3AAAAAA/v//+T8AAGDz//////////8DAQAAAMD/////AwAAsP//////////LwAAAAAA6P///2IAAAD+//////////8CAAAAAAD///8/CAAA4P//////////JwAAAAAA8P///wYAAAD+/unz/////z8AAAAAAAD///8HAAAA/pgPPP//////MQAAAAAA8P//PwAAAMBD9v7n/////wcBAAAAAAD///8AAAAAPkD7f/7///8hEAAAAAAA4P//DwAAAIDhAv/n////f8YAAAAAAAD8//8AAAAA+AdE//////8jDwAAAAAAgP//AwAAAMD/APD/////PxgAAAAAAADw/x8AAAAA/n/v//////8HAAAAAAAAAPwDAgAAAOD////7////fwAAAAAAAACgHyAAAACA//9/f/7///8DAAAAAAAAAPQBAAAAAPj//+cv+P//PwAAAAAAAAAAHjAAAADA/////g/+//8EAAAAAAAAAOBhCAAAAP7//99/4D//AAAAAAAAAAAAPAMEAADA////+Qf84BcAAAAAAAAAAAA/AAAAAPz//58fgAf+QAAAAAAAAAAAAA8AAADg////ewA4gA8EAAAAAAAAAADAAAAAAPz//38BgAP4QQAAAAAAAAAAAAgPAADA////zwAwgAwQAAAAAAAAAAAA9Q8AAPj///8HAAVIAAAAAAAAAAAAAID/AQAA////fwBAAAAQAAAAAAAAAAAA+P8AAGDh//8DAAA0GAAAAAAAAAAAAID/HwAAAPj/HwAAgMIBAAAAAAAAAAAA/P8BAACA//8AAAAYXgAAAAAAAAAAAMD/fwAAAPz/BwAAAOOBAQAAAAAAAAAA/P8/AACA/z8AAABgbtQBAAAAAAAAAOD//w8AAPD/AwAAAAQIeAAAAAAAAAAA/P//AQAA/z8AAACAA4APAQAAAAAAAID//w8AAPD/AwAAAAARsEAAAAAAAAAA+P9/AAAA/j8AAAAAAAAAAAAAAAAAAAD//wcAAPD/QwAAAACAIwAAAAAAAAAA8P9/AAAA/z8EAAAAAD8GIAAAAAAAAAD8/wMAAPD/cQAAAAD4ZwAAAAAAAAAAgP8/AAAA/w8HAAAAgP8HAAAAAAAAAAD4/wMAAOD/MAAAAAD//wEBAAAAAAAAgP8PAAAA/g8DAAAA+P8fAAAAAAAAAAD4PwAAAOB/EAAAAID//wMAAAAAAAAAgP8DAAAA/AMAAAAA+P9/AAAAAAAAAAD8HwAAAMA/AAAAAID//wcAAAAAAAAAwP8BAAAA+AEAAAAA8P9/AAAAAAAAAAD8DwAAAIAPAAAAAAAP/gMAAAAAAAAAwB8AAAAAAAAAAAAAEIAfAAEAAAAAAAD+AwAAAAAAAAAAAAAA8AEgAAAAAAAA4AcAAAAAAAAAAAAAAAAAAAYAAAAAAABeAAAAAAAAAAAAAAAAwAAwAAAAAAAAwAMAAAAAAAAAAAAAAAAIgAEAAAAAAAAeAAAAAAAAAAAAAAAAAAAMAAAAAAAA4AEAAAAAAAAAAAAAAAAAAAAAAAAAAAAPAAAAAAAAAAABAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

let DIV = null;
// { uf: [[lon,lat,lon,lat,...], ...] divisas entre estados, br: [...] contorno do país, rot: [[sigla, lon, lat], ...] }
function divisas() {
  if (DIV) return DIV;
  const t = JSON.parse(fs.readFileSync(path.join(path.dirname(__dirname), 'data', 'brasil-municipios.topojson'), 'utf8'));
  const sc = t.transform.scale, tr = t.transform.translate;
  const ufs = new Map(), usos = new Map();
  const soma = {};
  t.objects.mun.geometries.forEach((g) => {
    const uf = g.properties && g.properties.uf;
    if (!uf || !L.UF[uf]) return;
    const visto = (a) => { const k = a < 0 ? ~a : a; usos.set(k, (usos.get(k) || 0) + 1); let s = ufs.get(k); if (!s) ufs.set(k, (s = new Set())); s.add(uf); };
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    polys.forEach((p) => p.forEach((ring) => ring.forEach(visto)));
  });
  L.lugares().lista.forEach((m) => { const s = soma[m.uf] || (soma[m.uf] = [0, 0, 0]); s[0] += m.c[0]; s[1] += m.c[1]; s[2]++; });
  // trecho decodificado e enxugado: um ponto a cada ~0,06° (o globo não precisa de mais), 2 casas decimais
  const linha = (k) => {
    let x = 0, y = 0, ux = 1e9, uy = 1e9;
    const out = [], a = t.arcs[k];
    a.forEach((p, i) => {
      x += p[0]; y += p[1];
      const lon = x * sc[0] + tr[0], lat = y * sc[1] + tr[1];
      if (i === 0 || i === a.length - 1 || Math.abs(lon - ux) + Math.abs(lat - uy) > 0.06) { out.push(Math.round(lon * 100) / 100, Math.round(lat * 100) / 100); ux = lon; uy = lat; }
    });
    return out;
  };
  const uf = [], br = [];
  usos.forEach((n, k) => {
    if (n === 1) br.push(linha(k));
    else if (ufs.get(k).size > 1) uf.push(linha(k));
  });
  const rot = Object.keys(soma).map((c) => [L.UF[c][0], Math.round(soma[c][0] / soma[c][2] * 100) / 100, Math.round(soma[c][1] / soma[c][2] * 100) / 100]);
  DIV = { uf: uf.filter((l) => l.length >= 4), br: br.filter((l) => l.length >= 4), rot: rot };
  return DIV;
}

const PAISES = { US: 'Estados Unidos', PT: 'Portugal', AR: 'Argentina', PY: 'Paraguai', UY: 'Uruguai', CL: 'Chile', BO: 'Bolívia', PE: 'Peru', CO: 'Colômbia', VE: 'Venezuela', MX: 'México', CA: 'Canadá', GB: 'Reino Unido', DE: 'Alemanha', FR: 'França', ES: 'Espanha', IT: 'Itália', NL: 'Holanda', IE: 'Irlanda', JP: 'Japão', CN: 'China', IN: 'Índia', SG: 'Singapura', AU: 'Austrália', FI: 'Finlândia', SE: 'Suécia', RU: 'Rússia' };

// lugares de onde vieram as visitas no período: [{ label, br, lat, lon, aprox, visitas, visitantes, agora, ultima }]
function pontos(nDias) {
  const G = L.lugares();
  const agora = Date.now();
  const m = new Map();
  let semLugar = 0;
  V.eventos(nDias).forEach((e) => {
    if (e.ev !== 'view') return;
    const g = e.geo;
    if (!g || !(g.c || g.e || g.p)) { semLugar++; return; }
    const chave = (g.c || '') + '|' + (g.e || '') + '|' + (g.p || '');
    let p = m.get(chave);
    if (!p) {
      let ll = null, aprox = false;
      const mun = g.p === 'BR' && g.c && g.e ? G.bySlug[g.e.toLowerCase() + '/' + L.slug(g.c)] : null;
      if (mun) ll = [mun.c[1], mun.c[0]];
      else { ll = GEO.coord(g); aprox = !g.c || g.p !== 'BR'; }
      if (!ll) { semLugar++; return; }
      const label = g.p === 'BR' ? (g.c ? g.c + ' / ' + g.e : (g.e || 'Brasil') + ' (estado)') : (PAISES[g.p] || g.p) + (g.c ? ' · ' + g.c : '');
      p = { label: label, br: g.p === 'BR', lat: ll[0], lon: ll[1], aprox: aprox, visitas: 0, vis: new Set(), vivo: new Set(), ultima: 0 };
      m.set(chave, p);
    }
    const k = e.v || e.ip || String(e.t);
    p.visitas++; p.vis.add(k);
    if (agora - e.t <= 300000) p.vivo.add(k);
    if (e.t > p.ultima) p.ultima = e.t;
  });
  const lista = Array.from(m.values()).map((p) => ({ label: p.label, br: p.br, lat: p.lat, lon: p.lon, aprox: p.aprox, visitas: p.visitas, visitantes: p.vis.size, agora: p.vivo.size, ultima: p.ultima }));
  lista.sort((a, b) => b.agora - a.agora || b.visitantes - a.visitantes || b.visitas - a.visitas);
  return { pontos: lista, semLugar: semLugar };
}

const CSS = `
.globo{margin:18px 0}.globo-h{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 16px;margin-bottom:12px}
.globo-h strong{font-size:17px}.globo-h em{font-style:normal;color:var(--muted);font-weight:500;margin-left:6px}
.globo-leg{display:flex;gap:14px;align-items:center;color:var(--muted);font-size:13px}
.globo-k{display:inline-block;width:9px;height:9px;border-radius:50%;background:#3B82F6;margin-right:6px;vertical-align:middle;flex:none}
.globo-k.vivo{background:#22C55E;box-shadow:0 0 0 3px rgba(34,197,94,.25)}
.globo-g{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px;align-items:start}
.globo-palco{position:relative;width:100%;max-width:620px;margin:0 auto;aspect-ratio:1;touch-action:none;cursor:grab;border-radius:16px;overflow:hidden}
.globo-palco.arrasta{cursor:grabbing}.globo-palco canvas{display:block;width:100%;height:100%}
.globo-tip{position:absolute;transform:translate(-50%,calc(-100% - 14px));pointer-events:none;background:var(--card);border:1px solid var(--line2);border-radius:10px;padding:8px 10px;font-size:13px;line-height:1.4;white-space:nowrap;box-shadow:0 10px 30px -10px rgba(0,0,0,.45);z-index:2}
.globo-tip b{display:block;font-size:14px}.globo-tip span{display:block;color:var(--muted)}
.globo-ctl{position:absolute;left:8px;bottom:8px;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.globo-ctl button{font:inherit;font-size:13px;font-weight:600;min-width:34px;height:32px;padding:0 10px;border-radius:9px;border:1px solid var(--line2);background:var(--card);color:var(--text);cursor:pointer}
.globo-ctl button:hover{background:var(--hover)}.globo-ctl span{font-size:12px;color:var(--muted);margin-left:4px}
.globo-nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:8px;margin-bottom:12px}
.globo-nums div{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--card2)}
.globo-nums b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.globo-nums span{font-size:12.5px;color:var(--muted)}
.globo-ls{list-style:none;margin:0;padding:0;max-height:420px;overflow:auto}
.globo-ls button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;border-radius:9px;cursor:pointer;font-size:14px}
.globo-ls button:hover,.globo-ls button:focus-visible,.globo-ls button.on{background:var(--hover)}
.globo-ls button span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.globo-ls button em{font-style:normal;color:var(--muted);font-variant-numeric:tabular-nums}
@media (max-width:820px){.globo-g{grid-template-columns:minmax(0,1fr)}.globo-ls{max-height:300px}}
@media (max-width:560px){.globo-palco{overflow:visible;margin-bottom:52px}.globo-ctl{left:0;right:0;bottom:-48px;justify-content:center}.globo-ctl span{display:none}}
`;

// roda no navegador (sem crases nem ${ dentro: vai como texto)
const SCRIPT = String.raw`(function(){
var box=document.getElementById('globo-palco');if(!box)return;
var D=JSON.parse(document.getElementById('globo-dados').textContent);
var cv=box.querySelector('canvas'),ctx=cv.getContext('2d'),tip=document.getElementById('globo-tip');
var RAD=Math.PI/180,HOME={lon:-52,lat:-14,z:1.9};
var nf=function(v){return Number(v).toLocaleString('pt-BR')};
var still=matchMedia('(prefers-reduced-motion: reduce)').matches;
// terra em pontos
var bin=atob(D.land.b64),land=[];
for(var r=0;r<D.land.rows;r++)for(var c=0;c<D.land.cols;c++){var i=r*D.land.cols+c;if(!(bin.charCodeAt(i>>3)&(1<<(i&7))))continue;
 var la=(90-(r+.5)*D.land.step)*RAD;land.push(Math.sin(la),Math.cos(la),(-180+(c+.5)*D.land.step)*RAD)}
// divisas: cada linha vira [sen(lat),cos(lat),lon(rad),...]
function prep(ls){return ls.map(function(l){var o=[];for(var k=0;k<l.length;k+=2){var a=l[k+1]*RAD;o.push(Math.sin(a),Math.cos(a),l[k]*RAD)}return o})}
var UFL=prep(D.div.uf),BRL=prep(D.div.br);
var pts=D.pontos;
var v={lon:HOME.lon,lat:HOME.lat,z:HOME.z,toLon:null,toLat:null,toZ:null,hold:0,drag:false,sel:-1};
var cor={};function lerCores(){var s=getComputedStyle(document.documentElement),g=function(k,d){return s.getPropertyValue(k).trim()||d};
 cor={text:g('--text','#FAFAFA'),bg:g('--bg','#000'),muted:g('--muted','#A1A1A1'),acc:'#3B82F6',ok:'#22C55E',claro:document.documentElement.getAttribute('data-theme')==='light'}}
lerCores();new MutationObserver(lerCores).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
var size=0;function medir(){var w=Math.round(box.clientWidth);if(!w||w===size)return;size=w;var dpr=Math.min(window.devicePixelRatio||1,2);cv.width=cv.height=Math.round(w*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
new ResizeObserver(medir).observe(box);medir();
var visivel=true;new IntersectionObserver(function(es){visivel=es.some(function(e){return e.isIntersecting})}).observe(box);
var hit=[],last=performance.now();
function frame(now){requestAnimationFrame(frame);if(!visivel||document.hidden||!size){last=now;return}
 var dt=Math.min(64,now-last);last=now;
 if(v.toLon!==null){var d=((v.toLon-v.lon+540)%360)-180,k=Math.min(1,dt/260);v.lon+=d*k;v.lat+=(v.toLat-v.lat)*k;v.z+=(v.toZ-v.z)*k;
  if(Math.abs(d)<.15&&Math.abs(v.toLat-v.lat)<.15&&Math.abs(v.toZ-v.z)<.01){v.toLon=v.toLat=v.toZ=null;v.hold=now+9000}}
 else if(!v.drag&&now>v.hold&&!still&&v.z<1.3)v.lon+=dt*.004;
 var c=size/2,R=size*.43*v.z,lon0=v.lon*RAD,s0=Math.sin(v.lat*RAD),c0=Math.cos(v.lat*RAD);
 function P(sl,cl,lo){var dl=lo-lon0,cd=Math.cos(dl);return[c+R*cl*Math.sin(dl),c-R*(c0*sl-s0*cl*cd),s0*sl+c0*cl*cd]}
 ctx.clearRect(0,0,size,size);
 ctx.save();ctx.beginPath();ctx.rect(0,0,size,size);ctx.clip();
 var halo=ctx.createRadialGradient(c,c,R*.86,c,c,R*1.16);halo.addColorStop(0,'rgba(59,130,246,0)');halo.addColorStop(.45,cor.acc);halo.addColorStop(1,'rgba(59,130,246,0)');
 ctx.globalAlpha=cor.claro?.12:.22;ctx.fillStyle=halo;ctx.fillRect(0,0,size,size);
 var disc=ctx.createRadialGradient(c-R*.35,c-R*.4,R*.1,c,c,R);disc.addColorStop(0,cor.acc);disc.addColorStop(1,cor.bg);
 ctx.globalAlpha=cor.claro?.1:.16;ctx.fillStyle=disc;ctx.beginPath();ctx.arc(c,c,R,0,Math.PI*2);ctx.fill();
 ctx.globalAlpha=.35;ctx.strokeStyle=cor.acc;ctx.lineWidth=1;ctx.stroke();
 // terra em pontos
 var dot=Math.max(1.1,size/300)*Math.min(1.6,Math.sqrt(v.z));ctx.fillStyle=cor.text;
 for(var i=0;i<land.length;i+=3){var p=P(land[i],land[i+1],land[i+2]);if(p[0]<-5||p[0]>size+5||p[1]<-5||p[1]>size+5)continue;
  var fz=v.z>1.4?.55:1;ctx.globalAlpha=(p[2]>0?(cor.claro?.16:.18)+p[2]*(cor.claro?.3:.4):.04)*fz;var s=p[2]>0?dot*(.75+p[2]*.45):dot*.7;ctx.fillRect(p[0]-s/2,p[1]-s/2,s,s)}
 // divisas: estados (fino) e contorno do Brasil (mais forte); só o lado da frente
 function linhas(L,a,w){ctx.globalAlpha=a;ctx.lineWidth=w;ctx.strokeStyle=cor.text;ctx.beginPath();
  for(var j=0;j<L.length;j++){var l=L[j],ant=false;for(var k=0;k<l.length;k+=3){var q=P(l[k],l[k+1],l[k+2]);if(q[2]>0.01){if(ant)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1]);ant=true}else ant=false}}
  ctx.stroke()}
 linhas(UFL,cor.claro?.35:.32,Math.max(.6,Math.min(1.1,.45*v.z)));linhas(BRL,cor.claro?.7:.62,Math.max(.9,Math.min(1.8,.7*v.z)));
 // siglas dos estados quando aproximado
 if(v.z>=1.6){ctx.font='600 '+Math.round(Math.min(13,6+v.z*2.2))+'px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=cor.muted;
  D.div.rot.forEach(function(u){var a=u[2]*RAD,q=P(Math.sin(a),Math.cos(a),u[1]*RAD);if(q[2]>.2){ctx.globalAlpha=Math.min(.9,(v.z-1.5)*1.2)*q[2];ctx.fillText(u[0],q[0],q[1])}})}
 // acessos: do menor para o maior
 var t=now/1000,tela=[];
 for(var n=pts.length-1;n>=0;n--){var pt=pts[n],a=pt.lat*RAD,q=P(Math.sin(a),Math.cos(a),pt.lon*RAD);if(q[2]<=.02)continue;
  var rr=Math.min(10,2.6+Math.sqrt(pt.visitantes)*1.15)*(.7+q[2]*.3)*Math.max(1,size/460);
  var col=pt.agora?cor.ok:cor.acc,ph=(t*(pt.agora?.9:.35)+n*.37)%1;
  ctx.globalAlpha=(1-ph)*(pt.agora?.7:.3)*q[2];ctx.strokeStyle=col;ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(q[0],q[1],rr+ph*rr*(pt.agora?3.2:2),0,Math.PI*2);ctx.stroke();
  ctx.globalAlpha=.25*q[2];ctx.fillStyle=col;ctx.beginPath();ctx.arc(q[0],q[1],rr*1.9,0,Math.PI*2);ctx.fill();
  ctx.globalAlpha=.55+q[2]*.45;ctx.beginPath();ctx.arc(q[0],q[1],rr,0,Math.PI*2);ctx.fill();
  if(v.sel===n){ctx.globalAlpha=1;ctx.strokeStyle=cor.text;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(q[0],q[1],rr+4,0,Math.PI*2);ctx.stroke()}
  tela.push({x:q[0],y:q[1],i:n})}
 ctx.restore();ctx.globalAlpha=1;hit=tela;
 if(tipI>=0){var h=null;for(var m=0;m<hit.length;m++)if(hit[m].i===tipI)h=hit[m];if(h){tip.style.left=h.x+'px';tip.style.top=h.y+'px'}else mostrar(-1)}
}
requestAnimationFrame(frame);
// dica
var tipI=-1;
function mostrar(i){tipI=i;if(i<0){tip.hidden=true;return}var p=pts[i];
 tip.innerHTML='<b></b><span></span><span></span>';var e=tip.children;e[0].textContent=p.label;
 e[1].textContent=nf(p.visitantes)+(p.visitantes===1?' visitante · ':' visitantes · ')+nf(p.visitas)+(p.visitas===1?' visita':' visitas');
 e[2].textContent=(p.agora?p.agora+' no site agora':'última '+quando(p.ultima))+(p.aprox?' · posição aproximada':'');tip.hidden=false}
function quando(ms){var m=Math.round((Date.now()-ms)/60000);if(m<60)return 'há '+Math.max(1,m)+' min';var h=Math.round(m/60);if(h<24)return 'há '+h+' h';var d=Math.round(h/24);return 'há '+d+(d===1?' dia':' dias')}
function perto(x,y){var b=-1,bd=18*18;hit.forEach(function(h){var d=(h.x-x)*(h.x-x)+(h.y-y)*(h.y-y);if(d<bd){bd=d;b=h.i}});return b}
function xy(e){var b=cv.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]}
// arrastar gira; um toque/clique num ponto seleciona
var px=0,py=0,mexeu=0;
cv.addEventListener('pointerdown',function(e){v.drag=true;v.toLon=v.toLat=v.toZ=null;px=e.clientX;py=e.clientY;mexeu=0;cv.setPointerCapture(e.pointerId);box.classList.add('arrasta')});
cv.addEventListener('pointermove',function(e){if(v.drag){var k=150/Math.max(120,size)/v.z;v.lon-=(e.clientX-px)*k;v.lat=Math.max(-70,Math.min(70,v.lat+(e.clientY-py)*k));mexeu+=Math.abs(e.clientX-px)+Math.abs(e.clientY-py);px=e.clientX;py=e.clientY;if(mexeu>4)mostrar(-1);return}
 var q=xy(e),i=perto(q[0],q[1]);if(i!==tipI)mostrar(i)});
function solta(e){if(!v.drag)return;v.drag=false;v.hold=performance.now()+6000;box.classList.remove('arrasta');if(mexeu<=4){var q=xy(e),i=perto(q[0],q[1]);marcar(i);mostrar(i)}}
cv.addEventListener('pointerup',solta);cv.addEventListener('pointercancel',solta);
cv.addEventListener('pointerleave',function(){if(!v.drag)mostrar(-1)});
cv.addEventListener('wheel',function(e){e.preventDefault();zoom(e.deltaY<0?1.25:1/1.25)},{passive:false});
function zoom(f){var z=Math.max(.9,Math.min(9,(v.toZ!==null?v.toZ:v.z)*f));v.toZ=z;if(v.toLon===null){v.toLon=v.lon;v.toLat=v.lat}v.hold=performance.now()+9000}
function ir(lon,lat,z,i){v.toLon=lon;v.toLat=Math.max(-60,Math.min(60,lat));v.toZ=z;marcar(i===undefined?-1:i);mostrar(-1)}
var ls=document.querySelectorAll('.globo-ls button');
function marcar(i){v.sel=i;ls.forEach(function(b){b.classList.toggle('on',+b.getAttribute('data-i')===i)})}
ls.forEach(function(b){b.addEventListener('click',function(){var i=+b.getAttribute('data-i'),p=pts[i];ir(p.lon,p.lat,p.br?4.5:2.2,i)})});
document.getElementById('globo-br').addEventListener('click',function(){ir(HOME.lon,HOME.lat,HOME.z)});
document.getElementById('globo-mundo').addEventListener('click',function(){ir(v.lon,10,1)});
document.getElementById('globo-mais').addEventListener('click',function(){zoom(1.5)});
document.getElementById('globo-menos').addEventListener('click',function(){zoom(1/1.5)});
})();`;

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');

// bloco HTML da central: globo + lista dos lugares
function bloco(nDias, pronto) {
  const r = pronto || pontos(nDias);
  const p = r.pontos;
  const vivos = p.reduce((a, x) => a + x.agora, 0), total = p.reduce((a, x) => a + x.visitantes, 0), fora = p.filter((x) => !x.br).length;
  const dados = { land: { b64: LAND_B64, step: LAND_STEP, cols: LAND_COLS, rows: LAND_ROWS }, div: divisas(), pontos: p };
  return '<section class="card globo"><div class="globo-h"><div><strong>Mapa de acessos</strong><em>' + fmt(p.length) + (p.length === 1 ? ' lugar' : ' lugares') + '</em></div>' +
    '<span class="globo-leg"><span><i class="globo-k vivo"></i>no site agora</span><span><i class="globo-k"></i>visitou no período</span></span></div>' +
    '<div class="globo-g"><div class="globo-palco" id="globo-palco"><canvas role="img" aria-label="Globo com os lugares de onde vieram as visitas nos últimos ' + nDias + (nDias === 1 ? ' dia' : ' dias') + '"></canvas>' +
    '<div class="globo-tip" id="globo-tip" role="status" hidden></div>' +
    '<div class="globo-ctl"><button type="button" id="globo-br">Brasil</button><button type="button" id="globo-mundo">Mundo</button><button type="button" id="globo-mais" aria-label="Aproximar">+</button><button type="button" id="globo-menos" aria-label="Afastar">−</button><span>Arraste para girar</span></div></div>' +
    '<div><div class="globo-nums"><div><b>' + fmt(vivos) + '</b><span>no site agora</span></div><div><b>' + fmt(total) + '</b><span>visitantes localizados</span></div><div><b>' + fmt(fora) + '</b><span>' + (fora === 1 ? 'lugar fora do Brasil' : 'lugares fora do Brasil') + '</span></div></div>' +
    (p.length ? '<ol class="globo-ls">' + p.slice(0, 40).map((x, i) => '<li><button type="button" data-i="' + i + '" title="Mostrar no globo"><i class="globo-k' + (x.agora ? ' vivo' : '') + '"></i><span>' + esc(x.label) + '</span><em>' + fmt(x.visitantes) + '</em></button></li>').join('') + '</ol>'
      : '<p class="muted">' + (GEO.pronto() ? 'Nenhuma visita com localização no período.' : 'A base de localização está sendo baixada; os pontos aparecem em alguns minutos.') + '</p>') +
    (r.semLugar ? '<p class="muted" style="margin:10px 0 0;font-size:13px">' + fmt(r.semLugar) + (r.semLugar === 1 ? ' visita ficou' : ' visitas ficaram') + ' fora do mapa (sem IP ou IP sem localização).</p>' : '') +
    '</div></div></section>' +
    '<script type="application/json" id="globo-dados">' + JSON.stringify(dados).replace(/</g, '\\u003c') + '</script><script>' + SCRIPT + '</script>';
}

module.exports = { bloco, pontos, divisas, CSS };
