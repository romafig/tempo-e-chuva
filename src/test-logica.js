const fs=require('fs');
class DCLogic{ constructor(p){ this.props=p||{}; } setState(o){ Object.assign(this.state,o); } }
class Path2D{ constructor(){ this.n=0; } moveTo(){this.n++} lineTo(){this.n++} closePath(){} addPath(p){ this.n+=p.n; } }
global.requestAnimationFrame=()=>1; global.DCLogic=DCLogic; global.Path2D=Path2D; global.window={devicePixelRatio:1};
const src=fs.readFileSync(__dirname+'/comp.js','utf8')+'\nmodule.exports=Component;';
fs.writeFileSync(__dirname+'/.comp_mod.js',src);
const C=require(__dirname+'/.comp_mod.js');
const c=new C({}); c.mounted=true;
const t=JSON.parse(fs.readFileSync(__dirname+'/../data/brasil-municipios.topojson','utf8'));
let t0=Date.now(); c.build(t); console.log('build ms',Date.now()-t0);
const G=c.G; console.log('muns',G.muns.length,'caps',G.caps.length,'cities2',G.cities2.length,'bb',G.bb.map(x=>x.toFixed(2)));
console.log('stats',G.stats.c, 'states',Object.keys(G.ufC).length, Object.keys(G.stats.uf).length);
console.log('BH',G.byId['3106200'].lv,'RJ',G.byId['3304557'].lv, G.byId['3304557'].rings.length);
// size and view
c.size={w:900,h:680,dpr:1}; const bp=c.basePad(); const f=c.fitView(G.bb,bp.pad,bp.padR); c.s0=f.s; c.view=f; console.log('fit',f);
// pick tests: world coords of BH centroid -> screen -> pick
const bh=G.byId['3106200']; const x=bh.c[0]*f.s+f.tx, y=bh.c[1]*f.s+f.ty; const p=c.pick(x,y); console.log('pick at BH centroid ->',p&&p.name);
const sp=G.byId['3550308']; const p2=c.pick(sp.c[0]*f.s+f.tx, sp.c[1]*f.s+f.ty); console.log('pick SP ->',p2&&p2.name);
console.log('pick sea ->', c.pick(5,5));
const vals=c.renderVals();
console.log('totAlert',vals.totAlert,'of',vals.totMun,'ranking',vals.ranking.map(r=>r.uf+':'+r.pct).join(' '));
console.log('city panel',vals.cName,vals.cUF,vals.cLevel,vals.cType,vals.cWhen);
c.state.q='belo'; c.state.searchOpen=true; const v2=c.renderVals(); console.log('search',v2.results.map(r=>r.name+'/'+r.uf).join(', '), v2.showResults);
c.state.q='sao jo'; console.log('search2',c.renderVals().results.map(r=>r.name).join(', '));
c.state.q='zzzz'; console.log('noRes',c.renderVals().noResults);
c.state.focus={k:'uf',id:'31'}; const v3=c.renderVals(); console.log('uf panel',v3.uName,v3.uPct,v3.uLine,v3.uTop.map(r=>r.name+'('+r.level+')').join(', '));
c.state.hover={id:'3106200',x:300,y:200}; c.view={...c.view,s:c.s0*3}; const v4=c.renderVals(); console.log('tip city',v4.tipCity,v4.tName,v4.tLevel,v4.tType, v4.tipLeft,v4.tipTop);
c.view={...c.view,s:c.s0}; const v5=c.renderVals(); console.log('tip uf',v5.tipUF,v5.tName,v5.tAlerted);
console.log('legend',v5.legend.map(l=>l.name+' '+l.n).join(' | '));
// ---- avisos no formato da API do INMET, linha do tempo, destaque ----
const assert=require('assert');
assert.strictEqual(c.G.stats.c[0],c.G.muns.length,'sem resposta da API, nenhum município tem aviso');
assert.strictEqual(c.renderVals().totAlert,'–');
const br=(ms)=>{const d=new Date(ms-3*3600000),p=n=>String(n).padStart(2,'0');return d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes());};
const N=Date.now(), H=3600000;
const api={hoje:[
  {id:1,descricao:'Tempestade',severidade:'Perigo',id_severidade:7,inicio:br(N-2*H),fim:br(N+10*H),geocodes:'3106200,3550308,',riscos:['Chuva entre 30 e 60 mm/h.'],instrucoes:['Ligue 199.']},
  {id:2,descricao:'Chuvas Intensas',severidade:'Perigo Potencial',id_severidade:6,inicio:br(N-1*H),fim:br(N+30*H),geocodes:'3106200,3304557',riscos:[],instrucoes:[]},
  {id:3,descricao:'Baixa Umidade',severidade:'Perigo',id_severidade:7,inicio:br(N-1*H),fim:br(N+30*H),geocodes:'2304400',riscos:[],instrucoes:[]}
],futuro:[
  {id:4,descricao:'Acumulado de Chuva',severidade:'Grande Perigo',id_severidade:8,inicio:br(N+20*H),fim:br(N+40*H),geocodes:'4314902',riscos:[],instrucoes:[]}
]};
c.alerts=c.parseAlerts(api); c.now=N;
assert.strictEqual(c.alerts.length,4,'Baixa Umidade também entra (calor e tempo seco)');
assert.strictEqual(c.alerts.find(a=>a.id===3).ic,'🏜️'); assert.strictEqual(c.iconOf('Onda de Calor'),'🌡️'); assert.strictEqual(c.iconOf('Vendaval'),'💨'); assert.strictEqual(c.iconOf('Geada'),'❄️');
assert.strictEqual(c.parseBR('2026-11-23 10:00'),Date.UTC(2026,10,23,13,0),'horário de Brasília = UTC-3');
c.state.aStatus='ok'; c.state.aAt=N; c.setTime(0);
assert.strictEqual(c.G.byId['3106200'].lv,2,'BH pega o maior nível (Perigo)');
assert.strictEqual(c.G.byId['3106200'].al.length,2);
assert.strictEqual(c.G.byId['3304557'].lv,1);
assert.strictEqual(c.G.byId['2304400'].lv,2,'Fortaleza com aviso de baixa umidade');
assert.strictEqual(c.G.byId['4314902'].lv,0,'aviso futuro ainda não vale agora');
assert.deepStrictEqual(c.G.stats.c.slice(1),[1,3,0]);
c.view={...c.view,s:c.s0}; c.state.hover=null;
c.state.focus={k:'city',id:'3106200'}; c.state.cityId='3106200';
let v=c.renderVals();
assert.strictEqual(v.cType,'⛈️ Tempestade'); assert.strictEqual(v.cRisks,'Chuva entre 30 e 60 mm/h.'); assert.deepStrictEqual(v.tips,['Ligue 199.']);
assert.strictEqual(v.cOthers.length,1); assert.ok(/^Ao vivo/.test(v.liveText));
// resumo acompanha o local: cidade com bairros -> bairros; estado -> municípios do estado; Brasil -> todos
if (c.hasBairros('3106200') && c.bairrosOf(c.G.byId['3106200'])) { assert.strictEqual(v.sumPlace,'Belo Horizonte'); assert.ok(/^bairros com aviso, de d/.test(v.sumUnit), v.sumUnit); }
else { assert.strictEqual(v.sumPlace,'Minas Gerais'); assert.strictEqual(v.sumUnit,'municípios com aviso, de 853'); }
{ const f0=c.state.focus; c.state.focus={k:'uf',id:'31'}; let w=c.renderVals();
  assert.strictEqual(w.sumPlace,'Minas Gerais'); assert.strictEqual(w.sumUnit,'municípios com aviso, de 853');
  c.state.focus={k:'br',id:'BR'}; w=c.renderVals();
  assert.strictEqual(w.totAlert,'4'); assert.strictEqual(w.sumPlace,'Brasil'); assert.ok(w.isUF && w.uName==='Brasil' && w.uKind==='País inteiro');
  console.log('resumo por local ok:',w.sumUnit);
  c.state.focus=f0; }
console.log('BH agora:',v.cType,'|',v.cWhen,'| outros:',v.cOthers.map(o=>o.name).join(', '));
c.state.focus={k:'city',id:'4314902'}; v=c.renderVals();
assert.ok(v.cNoAlert && v.cHasNext && /Acumulado/.test(v.cNext)); console.log('POA próximo:',v.cNext,'|',v.cNextWhen);
c.setTime(24); v=c.renderVals();
assert.strictEqual(c.G.byId['4314902'].lv,3); assert.strictEqual(c.G.byId['3106200'].lv,1); assert.strictEqual(c.G.byId['3550308'].lv,0);
assert.ok(/^Daqui a 24 h/.test(v.timeLabel),v.timeLabel); assert.strictEqual(v.showLiveBtn,true);
console.log('t=+24',c.G.stats.c.join('/'),'|',v.timeLabel,'|',v.liveText,'| destaque',v.featured.map(f=>f.name+'('+f.level+')').join(', '));
c.setTime(999); assert.strictEqual(c.state.t,72); c.setTime(-5); assert.strictEqual(c.state.t,0);
assert.strictEqual(c.G.stats.c.reduce((a,b)=>a+b,0),c.G.muns.length);
// falha na API depois de já ter dados: mantém os dados e avisa
c.state.aStatus='stale'; v=c.renderVals(); assert.ok(v.aFail && /Falha ao atualizar/.test(v.aFailText));
c.state.aStatus='ok'; v=c.renderVals(); assert.ok(!v.aFail);
// play: começa em 0 e para sozinho em 72
c.setTime(72); c.startPlay(); assert.strictEqual(c.state.t,0); assert.ok(c.state.playing); c.stopPlay(); assert.ok(!c.state.playing);
// ---- bairros (arquivos reais do IBGE em data/bairros) ----
const bdir=__dirname+'/../data/zonas/';
const idx=[]; fs.readdirSync(bdir).forEach(f=>{const t=JSON.parse(fs.readFileSync(bdir+f,'utf8'));Object.values(t.objects)[0].geometries.forEach(g=>idx.push([g.properties.b,g.properties.n,g.properties.k]));});
c.setBairroIndex(idx); c.bairroText=(id)=>{const p=bdir+id+'.json';return fs.existsSync(p)?fs.readFileSync(p,'utf8'):null;};
assert.ok(c.hasBairros('3106200')&&c.hasBairros('3304557')); assert.ok(c.hasBairros('3550308'),'SP tem distritos');
// aviso com polígono só sobre a metade oeste de BH
const half={type:'Polygon',coordinates:[[[-44.2,-20.2],[-43.94,-20.2],[-43.94,-19.6],[-44.2,-19.6],[-44.2,-20.2]]]};
api.hoje.push({id:9,descricao:'Chuvas Intensas',severidade:'Grande Perigo',id_severidade:8,inicio:br(N-1*H),fim:br(N+5*H),geocodes:'3106200',poligono:JSON.stringify(half),riscos:['Risco alto.'],instrucoes:[]});
c.alerts=c.parseAlerts(api); c.now=N; c.setTime(0);
const bh2=c.G.byId['3106200']; const B=c.bairrosOf(bh2);
assert.ok(B.length>400,'BH tem '+B.length+' bairros');
const lvs=[0,0,0,0]; B.forEach(b=>lvs[b.lv]++);
assert.ok(lvs[3]>0&&lvs[3]<B.length,'só parte dos bairros pega o Grande Perigo: '+lvs.join('/'));
assert.strictEqual(bh2.lv,3,'a cidade fica com o maior nível');
const west=B.find(b=>b.lv===3), east=B.find(b=>b.lv!==3);
console.log('BH bairros',B.length,'níveis',lvs.join('/'),'| ex. oeste:',west.name,'| leste:',east.name,'('+c.LV[east.lv].name+')');
// painel do bairro e da cidade
c.state.t=0; c.focusBairro(west.id,false); v=c.renderVals();
assert.strictEqual(v.cName,west.name); assert.ok(/Bairro de Belo Horizonte/.test(v.cState)); assert.strictEqual(v.cLevel,'Grande Perigo'); assert.ok(v.cBackCity);
c.focusBairro(east.id,false); v=c.renderVals(); assert.strictEqual(v.cName,east.name); assert.notStrictEqual(v.cLevel,'Grande Perigo');
c.focusCity('3106200',false); v=c.renderVals(); assert.ok(v.cHasB && /bairros com aviso/.test(v.cBLine)); console.log('BH:',v.cBLine);
// voltar no horário recalcula os bairros
c.setTime(10); assert.ok(B.every(b=>b.lv!==3),'Grande Perigo acaba em 5 h'); c.setTime(0);
// busca por bairro
c.state.q='copacabana'; c.state.searchOpen=true; v=c.renderVals(); assert.ok(v.results.some(r=>/Copacabana, Rio de Janeiro/.test(r.name)),v.results.map(r=>r.name).join('; '));
console.log('busca copacabana:',v.results.map(r=>r.name+'/'+r.uf).join(', '));
c.state.q='';
// link de bairro
const rio=c.G.byId['3304557']; const cop=c.bairrosOf(rio).find(b=>b.name==='Copacabana');
const fb0=c.focusBairro.bind(c); let fbArg=null; c.focusBairro=(code)=>{fbArg=code;};
global.location={hash:'#b='+cop.id}; c.applyHash(); assert.strictEqual(fbArg,cop.id); c.focusBairro=fb0;
// zonas: São Paulo (distritos), Brasília (subdistritos)
const spz=c.G.byId['3550308'], ZS=c.bairrosOf(spz); assert.strictEqual(ZS.length,96); assert.ok(ZS.every(z=>z.k==='d'));
c.focusBairro(ZS.find(z=>z.name==='Pinheiros').id,false); v=c.renderVals(); assert.strictEqual(v.cName,'Pinheiros'); assert.strictEqual(v.cState,'Distrito de São Paulo');
c.focusCity('3550308',false); v=c.renderVals(); assert.ok(/de 96 distritos/.test(v.cBLine),v.cBLine);
const df=c.bairrosOf(c.G.byId['5300108']); assert.ok(df.length>=30 && df[0].k==='s'); c.focusBairro(df.find(z=>z.name==='Taguatinga').id,false); assert.strictEqual(c.renderVals().cState,'Zona de Brasília');
c.state.q='taguatinga'; c.state.searchOpen=true; assert.ok(c.renderVals().results.some(r=>/Taguatinga, Brasília/.test(r.name))); c.state.q='';
global.location={hash:'#b='+ZS[0].id}; let fz=null; const fb1=c.focusBairro; c.focusBairro=(x)=>{fz=x;}; c.applyHash(); assert.strictEqual(fz,ZS[0].id,'link de distrito (9 dígitos)'); c.focusBairro=fb1;
console.log('SP',ZS.length,'distritos | DF',df.length,'zonas |',v.cBLine);
// zoom na cidade enquadra os bairros e passa do limite em que eles aparecem
let to=null; const at0=c.animateTo; c.animateTo=(t)=>{to=t;}; c.zoomToCity(c.G.byId['3106200']); c.animateTo=at0;
assert.ok(to.s/c.s0>=c.ZB,'zoom na cidade mostra os bairros: '+(to.s/c.s0).toFixed(1));
// intervalo de atualização
assert.strictEqual(c.REFRESH_MS,60000,"padrão: a cada minuto"); assert.strictEqual(new C({refreshMin:60}).REFRESH_MS,3600000); assert.strictEqual(new C({refreshMin:0.1}).REFRESH_MS,60000);
// histórico do coletor: voltar no tempo só até a primeira coleta
{
  const { juntar } = require(__dirname+'/../server/coletor.js');
  const t0=new Date(N-10*H).toISOString(), t1=new Date(N).toISOString();
  const r1={hoje:[{id:50,id_aviso:500,id_sequencia:1,descricao:'Tempestade',severidade:'Perigo',id_severidade:7,inicio:br(N-12*H),fim:br(N-4*H),geocodes:'3550308',icone:'xxx'}],futuro:[]};
  let h=juntar([],r1,t0); assert.strictEqual(h.length,1); assert.ok(!('icone' in h[0]),'ícone não vai para o histórico');
  const r2={hoje:[{id:51,id_aviso:500,id_sequencia:2,descricao:'Tempestade',severidade:'Grande Perigo',id_severidade:8,inicio:br(N-12*H),fim:br(N-6*H),geocodes:'3550308'}],futuro:[]};
  h=juntar(h,r2,t1); assert.strictEqual(h.length,1); assert.strictEqual(h[0].id_sequencia,2,'sequência nova substitui'); assert.strictEqual(h[0].vistoPrimeiro,t0);
  // página: o aviso de SP já acabou (há 6 h), mas aparece ao voltar 8 h
  c.alerts=c.parseAlerts({hoje:api.hoje.concat(h),futuro:api.futuro}); c.now=N; c.tMin=-10;
  c.setTime(-8); assert.strictEqual(c.G.byId['3550308'].lv,3); let vh=c.renderVals();
  assert.ok(/^Há 8 h/.test(vh.timeLabel),vh.timeLabel); assert.ok(/^Histórico do INMET/.test(vh.liveText)); assert.deepStrictEqual(vh.tlTicks.slice(0,2),['−10 h','agora']);
  c.setTime(-99); assert.strictEqual(c.state.t,-10,'não volta antes da primeira coleta');
  c.setTime(0); assert.notStrictEqual(c.G.byId['3550308'].lv,3);
  c.tMin=0; c.setTime(-5); assert.strictEqual(c.state.t,0,'sem histórico não volta');
  console.log('histórico ok:',vh.timeLabel,'|',vh.liveText,'|',vh.tlTicks.join(' '));
}
// pluviômetros do CEMADEN (cópia real gravada pelo coletor, se existir)
{
  const zlib=require('zlib'); const sd=__dirname+'/../data/avisos/snapshots/';
  const f=fs.existsSync(sd)?fs.readdirSync(sd).sort().reverse().map(d=>fs.readdirSync(sd+d).filter(x=>/cemaden-pluv/.test(x)).sort().reverse().map(x=>sd+d+'/'+x)).flat()[0]:null;
  if(f){
    const t=zlib.gunzipSync(fs.readFileSync(f)).toString('utf8');
    let got=null; const fakeWin={}; new Function('estacoes',t)((d)=>{got=d;});
    c.setGauges(got); assert.ok(c.gauges.length>3000,'pluviômetros com medição: '+c.gauges.length);
    const bhG=c.gByMun['3106200']||[]; console.log('pluviômetros',c.gauges.length,'| BH',bhG.length,'| atualizado',new Date(c.gAt).toISOString());
    c.focusCity('3106200',false); v=c.renderVals(); assert.ok(v.cHasG||v.cGNone); if(v.cHasG) console.log('BH chuva medida:',v.cGRows.map(r=>r.name+' '+r.mm).join('; '));
    // bairro sem pluviômetro dentro: mais perto até 3 km ou nenhum
    const B2=c.bairrosOf(c.G.byId['3106200']); const r0=c.gaugesFor(B2[0]); assert.ok(Array.isArray(r0.inside));
  } else console.log('(sem cópia do CEMADEN para testar pluviômetros)');
  c.setGauges([{atualizado:'2026-11-23 18:52:39 UTC',estacao:[{codestacao:'X',nomeestacao:'Teste',cidade:'BH',uf:'MG',codibge:3106200,latitude:-19.92,longitude:-43.94,acumulado:12.4,status:0},{codestacao:'Y',status:1,acumulado:5,latitude:-19.9,longitude:-43.9,codibge:3106200},{codestacao:'Z',status:0,acumulado:null,latitude:-19.9,longitude:-43.9,codibge:3106200}]}]);
  assert.strictEqual(c.gauges.length,1,'só ativos com medição'); assert.strictEqual(c.gAt,Date.UTC(2026,10,23,18,52)); assert.strictEqual(c.fmtMM(12.4),'12,4 mm');
  assert.strictEqual(c.gColor(0),c.GCOL[0]); assert.strictEqual(c.gColor(60),c.GCOL[4]);
}
// alertas do CEMADEN e previsão do INMET
c.setCemAlerts({coletadoEm:new Date().toISOString(),alertas:[{codibge:3106200,evento:'Movimentos de Massa - Alto',nivel:'Alto',status:1,datahoracriacao:'2026-11-20 22:34:41.997'},{codibge:3106200,evento:'Hidrológico - Moderado',nivel:'Moderado',status:1,datahoracriacao:'2026-11-21 10:00:00'}]});
c.focusCity('3106200',false); v=c.renderVals(); assert.ok(v.cHasCem); assert.strictEqual(v.cCem[0].nivel,'Alto'); assert.strictEqual(v.cCem[0].desde,'desde 20/11');
const pf=c.parseForecast({'23/11/2026':{manha:{resumo:'Chuva',temp_max:28,temp_min:20,dia_semana:'Segunda-Feira',icone:'data:xxx'},tarde:{resumo:'Pancadas',temp_max:28,temp_min:20},noite:{resumo:'Nublado',temp_max:28,temp_min:20}},'24/11/2026':{resumo:'Sol',temp_max:30,temp_min:18,dia_semana:'Terça-Feira'}});
assert.strictEqual(pf.length,2); assert.strictEqual(pf[0].parts.length,3); assert.strictEqual(pf[0].dia,'Segunda'); assert.strictEqual(pf[1].all.resumo,'Sol'); assert.ok(!JSON.stringify(pf).includes('data:'),'sem ícones');
c.prev['3106200']={at:Date.now(),days:pf}; v=c.renderVals(); assert.ok(v.cHasPrev); assert.strictEqual(v.cPrevToday.length,3); assert.strictEqual(v.cPrevDays[0].temp,'18° a 30°');
console.log('previsão:',v.cPrevToday.map(p=>p.p+' '+p.resumo+' '+p.temp).join(' | '),'|',v.cPrevDays.map(d=>d.dia+' '+d.resumo+' '+d.temp).join(' | '));
// rios da ANA
c.setRios({coletadoEm:new Date().toISOString(),estacoes:[{cod:'56850000',nome:'GOVERNADOR VALADARES',rio:'RIO DOCE',ibge:'3106200',lat:-19.9,lon:-43.95,nivel:259,var24:34,quando:'2026-11-23 17:15'},{cod:'1',nome:'X',rio:'RIO Y',ibge:'3106200',lat:-19.9,lon:-43.9,nivel:100,var24:-8,quando:'2026-11-23 17:15'},{cod:'2',nome:'sem nível',rio:'R',ibge:'3106200',lat:-19.9,lon:-43.9,nivel:null}]});
assert.strictEqual(c.rios.length,2); c.focusCity('3106200',false); v=c.renderVals(); assert.ok(v.cHasRios); assert.strictEqual(v.cRios[0].nivel,'2,59 m'); assert.strictEqual(v.cRios[0].vr,'subiu 34 cm em 24 h'); assert.strictEqual(v.cRios[0].up,'▲'); assert.strictEqual(v.cRios[1].up,'▼');
assert.strictEqual(c.fmtVar(null),'sem dado de 24 h');
{ const {ibgeDe}=require(__dirname+'/../server/ana.js'); assert.strictEqual(ibgeDe('BLUMENAU-SC'),'4202404'); assert.strictEqual(ibgeDe('SÃO PAULO-SP'),'3550308'); assert.strictEqual(ibgeDe('XYZ-ZZ'),null); }
console.log('rios ok:',v.cRios.map(r=>r.up+' '+r.rio+' '+r.nivel+' '+r.vr).join(' | '));
// link compartilhado
global.location={hash:'#c=3550308',href:'https://x.test/p#c=3550308'}; c.focusCity=(id)=>{ c._f=id; }; c.applyHash(); assert.strictEqual(c._f,'3550308');
global.location={hash:'#e=SP'}; c.focusUF=(u)=>{ c._u=u; }; c.applyHash(); assert.strictEqual(c._u,'35');
console.log('testes novos ok');
process.exit(0);
