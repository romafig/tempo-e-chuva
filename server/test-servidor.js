// Testes do servidor: páginas por lugar, sitemap, cache, WhatsApp e notificações push.
// Uso: node server/test-servidor.js   (usa os dados reais de data/; o push grava numa pasta temporária)
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.PUSH_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-push-'));
process.env.PUSH_NIVEL = '1';
const L = require('./lugares');
const P = require('./push');
const paginas = require('./paginas');

(async () => {
  // slugs e lugares
  assert.strictEqual(L.slug('São José dos Campos'), 'sao-jose-dos-campos');
  assert.strictEqual(L.slug("Alta Floresta D'Oeste"), 'alta-floresta-doeste');
  const G = L.lugares();
  assert.strictEqual(G.lista.length, 5570);
  assert.ok(G.nBairros > 22000, 'bairros ' + G.nBairros);
  const urls = new Set();
  G.lista.forEach((m) => { assert.ok(!urls.has(m.url), 'url repetida ' + m.url); urls.add(m.url); (m.B || []).forEach((b) => { assert.ok(!urls.has(b.url), 'url repetida ' + b.url); urls.add(b.url); }); });
  console.log('urls únicas:', urls.size);

  // avisos: regra igual à da página, com um aviso de exemplo montado aqui só para o teste de cobertura
  const agora = Date.now();
  const br = (ms) => new Date(ms - 3 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  const bh = G.byId['3106200'];
  const poly = { type: 'Polygon', coordinates: [[[-44.1, -20.1], [-43.8, -20.1], [-43.8, -19.92], [-44.1, -19.92], [-44.1, -20.1]]] }; // sul de BH
  const lista = L.lerAvisos({ hoje: [
    { id: 1, id_aviso: 10, id_sequencia: 1, descricao: 'Tempestade', id_severidade: 7, inicio: br(agora - 3600000), fim: br(agora + 5 * 3600000), geocodes: '3106200,3550308', poligono: JSON.stringify(poly), riscos: ['Chuva forte.'], instrucoes: ['Ligue 199.'] },
    { id: 2, id_aviso: 10, id_sequencia: 0, descricao: 'Tempestade', id_severidade: 6, inicio: br(agora), fim: br(agora + 3600000), geocodes: '3106200' },
    { id: 3, id_aviso: 11, id_sequencia: 1, descricao: 'Baixa umidade', id_severidade: 8, inicio: br(agora), fim: br(agora + 3600000), geocodes: '3106200' }
  ], futuro: [] }).filter((a) => a.chuva);
  assert.strictEqual(lista.length, 1, 'chuva: sequência mais nova');
  assert.strictEqual(lista[0].lv, 2);
  assert.strictEqual(L.avisosDe(bh, agora, lista).length, 1);
  const dentroB = bh.B.filter((b) => L.avisosDe(b, agora, lista).length).length;
  assert.ok(dentroB > 0 && dentroB < bh.B.length, 'só parte dos bairros de BH: ' + dentroB + '/' + bh.B.length);
  console.log('bairros de BH cobertos pelo aviso de teste:', dentroB, 'de', bh.B.length);

  // páginas (com os avisos reais do último atual.json)
  const base = 'https://exemplo.test';
  let r = await paginas.responder('/chuva/sp/campinas', base);
  assert.strictEqual(r.status, 200);
  assert.ok(/<title>Tempo em Campinas hoje/.test(r.corpo));
  assert.ok(r.corpo.includes('<h2>Vai chover em Campinas hoje?</h2>'));
  assert.ok(r.corpo.includes('"@type":"FAQPage"') && r.corpo.includes('Quantos graus está fazendo em Campinas agora?'));
  assert.ok(r.corpo.includes('og:image" content="https://exemplo.test/og.png'));
  // leitor de CNPJ do anúncio do Preggos: CNPJ conferido antes de sair daqui; só o resumo curto volta para a página
  const PG = require('./preggos');
  assert.ok(PG.cnpjValido('11.222.333/0001-81') && !PG.cnpjValido('11222333000182') && !PG.cnpjValido('11111111111111'));
  const pc = PG.curto({ razaoSocial: 'X LTDA', nomeFantasia: null, days: 30, total: 5, nextClose: '2026-12-01T00:00:00Z', cnaes: [{ codigo: '1', descricao: 'd', principal: true }], alerts: [{ objeto: 'a', uf: 'MG' }, { objeto: 'b', uf: 'SP' }] });
  assert.ok(pc.nome === 'X LTDA' && pc.total === 5 && pc.aviso.objeto === 'a' && !('alerts' in pc));
  assert.strictEqual((await PG.radar('11222333000182', '1.2.3.4', 'abc')).status, 400);
  // radar de licitações (PNCP): ramos pelo objeto da compra, só o que ainda está aberto, 3 que fecham primeiro
  const LI = require('./licitacoes');
  const li = LI.enxuga({ objetoCompra: 'Aquisição de MEDICAMENTOS e material médico-hospitalar', dataEncerramentoProposta: '2099-01-02T10:00:00', valorTotalEstimado: 1500, unidadeOrgao: { municipioNome: 'Betim' } });
  assert.ok(li && li.r.indexOf('saude') >= 0 && li.r.indexOf('obras') < 0 && li.m === 'Betim');
  assert.ok(LI.enxuga({ objetoCompra: 'Pavimentação asfáltica', dataEncerramentoProposta: '2099-01-01T00:00:00' }).r.indexOf('obras') >= 0);
  assert.ok(LI.enxuga({ objetoCompra: 'Serviço epidemiológico', dataEncerramentoProposta: '2099-01-01T00:00:00' }).r.indexOf('uniformes') < 0, 'epi só como palavra inteira');
  assert.strictEqual(LI.enxuga({ objetoCompra: 'x' }), null);
  LI._usar({ MG: { at: Date.now(), itens: [li, Object.assign({}, li, { f: Date.now() - 1000 }), Object.assign({}, li, { o: 'Obra', r: ['obras'], f: Date.parse('2099-01-01T00:00:00Z') })] } });
  const lr = LI.resumo('mg');
  assert.ok(lr.pronto && lr.total === 2 && lr.ramos.saude.n === 1 && lr.ramos.obras.n === 1 && lr.top[0].o === 'Obra', 'encerradas ficam de fora; ordem pelo prazo');
  assert.ok(LI.resumo('SP').pronto === false && LI.resumo('XX') === null);
  // localização por IP com a base DB-IP local (montada aqui de um CSV mínimo, sem baixar nada)
  process.env.GEOIP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-geo-'));
  delete require.cache[require.resolve('./geoip')];
  // globo do tempo: leitura do CSV da NOAA (aspas na 1ª coluna, CAVOK, estação sem posição, leitura velha) e grade
  const GTM = require('./globo-tempo');
  const cab = 'raw_text,station_id,observation_time,latitude,longitude,temp_c,dewpoint_c,wind_dir_degrees,wind_speed_kt,wind_gust_kt,visibility_statute_mi,altim_in_hg,sea_level_pressure_mb,wx_string,sky_cover,cloud_base_ft_agl,sky_cover,cloud_base_ft_agl';
  const csvG = [cab,
    '"METAR SBGR 021700Z 29010KT CAVOK 27/21 Q1013",SBGR,2026-12-02T17:00:00.000Z,-23.4320,-46.4690,27,21,290,10,,6+,29.91,,,,,,',
    '"METAR XXXX 021700Z 09020G35KT +TSRA BKN010 OVC050 20/19",XXXX,2026-12-02T17:00:00.000Z,-22.9,-43.2,20,19,90,20,35,1,29.80,1009.5,+TSRA,BKN,1000,OVC,5000',
    '"METAR KQFX 021710Z AUTO 08/07",KQFX,2026-12-02T17:10:00.000Z,-99.9900,-99.9900,8,7,,,,,,,,,,,',
    '"METAR VELH 021000Z 18/10",VELH,2026-12-02T10:00:00.000Z,10,10,18,10,,,,,,,,,,,'].join('\n');
  const og = GTM.montar(csvG, Date.parse('2026-12-02T17:15:00Z'));
  assert.deepStrictEqual(og.meta.est.map((e) => e[0]), ['SBGR', 'XXXX'], 'sem posição e velha ficam de fora');
  const xg = og.meta.est[1];
  assert.ok(xg[6] === 37 && xg[7] === 65 && xg[8] === 1010 && xg[9] === 100 && xg[5] === 90, 'vento, rajada, pressão, nuvens: ' + xg);
  assert.deepStrictEqual(GTM.tempoPresente('+TSRA'), [3, 1]); assert.deepStrictEqual(GTM.tempoPresente('VCSH BR'), [0, 0]);
  assert.strictEqual(og.meta.est[0][9], 0, 'CAVOK = céu limpo');
  assert.strictEqual(og.bin.length, og.meta.w * og.meta.h * og.meta.ordem.length);
  // célula de SP tem temperatura; o meio do Atlântico Sul não tem nada
  const tg = Buffer.from(og.bin.subarray(0, 64800)); for (let i = 1; i < 64800; i++) if (i % 360) tg[i] = (tg[i - 1] + tg[i]) & 255;
  const celG = (lat, lon) => Math.floor(89.5 - lat + 0.5) * 360 + Math.floor(lon + 180);
  assert.ok(tg[celG(-23.5, -46.5)] > 0 && tg[celG(-30, -20)] === 0, 'grade só perto das estações');
  // pedaço detalhado (nível de detalhe): 15° com células de 0,125°, só o que foi pedido + conf; pedido inválido = null
  const pdG = GTM.detalhe({ ix: og.ix }, 8, 7, 't');
  assert.strictEqual(pdG.length, GTM.PED_N * GTM.PED_N * 2);
  assert.strictEqual(GTM.detalhe({ ix: og.ix }, 8, 7, 'conf'), null); assert.strictEqual(GTM.detalhe({ ix: og.ix }, 30, 7, 't'), null); assert.strictEqual(GTM.detalhe({ ix: og.ix }, 8, 7, 'x+t'), null);
  const GI = require('./geoip');
  assert.deepStrictEqual(GI.ip6('2804:7010:4e6::1'), [0x28047010, 0x04e60000]);
  assert.deepStrictEqual(GI.campos('1.0.0.0,1.0.0.255,SA,BR,"São Paulo","Herval d\'Oeste",-1,2'), ['1.0.0.0', '1.0.0.255', 'SA', 'BR', 'São Paulo', "Herval d'Oeste", '-1', '2']);
  const linhasCsv = [];
  for (let i = 0; i < 1100; i++) linhasCsv.push('10.' + (i >> 8) + '.' + (i & 255) + '.0,10.' + (i >> 8) + '.' + (i & 255) + '.255,EU,' + (i % 2 ? 'FR' : 'DE') + ',,,0,0');
  linhasCsv.push('34.116.0.0,34.116.255.255,EU,PL,Mazovia,Warsaw,52.23,21.01', '186.217.204.0,186.217.207.255,SA,BR,"São Paulo",Jaboticabal,0,0', '186.217.208.0,186.217.208.255,SA,BR,"Federal District",Brasília,0,0');
  for (let i = 0; i < 1100; i++) linhasCsv.push('2001:' + i.toString(16) + '::,2001:' + i.toString(16) + ':ffff:ffff:ffff:ffff:ffff:ffff,EU,' + (i % 2 ? 'DE' : 'FR') + ',,,0,0');
  linhasCsv.push('2804:3ed8:bac5::,2804:3ed8:bac5:ffff:ffff:ffff:ffff:ffff,SA,BR,"Minas Gerais","Teófilo Otoni",0,0');
  await GI.montar(require('stream').Readable.from(linhasCsv.join('\n') + '\n'));
  GI.carregar();
  assert.deepStrictEqual(GI.geo('186.217.205.9'), { c: 'Jaboticabal', e: 'SP', p: 'BR' });
  assert.deepStrictEqual(GI.geo('::ffff:186.217.208.1'), { c: 'Brasília', e: 'DF', p: 'BR' });
  assert.strictEqual(GI.geo('186.217.209.1'), null, 'buraco sem dado');
  assert.deepStrictEqual(GI.geo('10.1.2.3'), { c: '', e: '', p: 'DE' });
  assert.deepStrictEqual(GI.geo('2804:3ed8:bac5:12::5'), { c: 'Teófilo Otoni', e: 'MG', p: 'BR' });
  assert.deepStrictEqual(GI.geo('2001:3::1'), { c: '', e: '', p: 'DE' });
  assert.strictEqual(GI.geo('lixo'), null);
  assert.deepStrictEqual(GI.coord(GI.geo('186.217.205.9')), [0, 0]);
  // fora do Brasil também vem cidade e região, e o nome do país em português
  assert.deepStrictEqual(GI.geo('34.116.9.9'), { c: 'Warsaw', e: 'Mazovia', p: 'PL' });
  assert.deepStrictEqual(GI.coord(GI.geo('34.116.9.9')), [52.23, 21.01]);
  assert.strictEqual(GI.paisNome('PL'), 'Polônia');
  // provedor (ASN) do IP: rede de nuvem marcada como provável robô
  assert.strictEqual(GI.asn('34.116.9.9'), null, 'sem base de provedor ainda');
  const linhasAsn = [];
  for (let i = 0; i < 1100; i++) linhasAsn.push('10.' + (i >> 8) + '.' + (i & 255) + '.0,10.' + (i >> 8) + '.' + (i & 255) + '.255,' + (64512 + (i % 2)) + ',Rede ' + (i % 2));
  linhasAsn.push('34.116.0.0,34.118.255.255,396982,"Google LLC"', '177.0.0.0,177.0.255.255,18881,"TELEFÔNICA BRASIL S.A"');
  for (let i = 0; i < 1100; i++) linhasAsn.push('2001:' + i.toString(16) + '::,2001:' + i.toString(16) + ':ffff:ffff:ffff:ffff:ffff:ffff,' + (64512 + (i % 2)) + ',Rede ' + (i % 2));
  await GI.montar(require('stream').Readable.from(linhasAsn.join('\n') + '\n'), 'asn');
  GI.carregar();
  assert.deepStrictEqual(GI.asn('34.118.96.97'), { n: 396982, org: 'Google LLC', dc: true });
  assert.deepStrictEqual(GI.asn('177.0.3.4'), { n: 18881, org: 'TELEFÔNICA BRASIL S.A', dc: false });
  assert.deepStrictEqual(GI.geo('186.217.205.9'), { c: 'Jaboticabal', e: 'SP', p: 'BR' }, 'base de cidade continua carregada');
  // CRM do Preggos: clique no anúncio e consulta de CNPJ vão com cidade e provedor, nunca com o IP
  const PC = require('./preggos-crm');
  const clique = { t: 1795617838742, ev: 'ad', ip: '177.0.3.4', v: 'abc123def', p: '/', fonte: 'Link direto', dev: 'celular', so: 'Android', nav: 'Chrome', ad: 'preggos.com.br' };
  assert.ok(PC.ehPreggos(clique) && PC.ehPreggos({ ev: 'cnpj', cnpj: '06073953000166' }));
  assert.ok(!PC.ehPreggos({ ev: 'adv', ad: 'preggos.com.br' }) && !PC.ehPreggos({ ev: 'ad', ad: 'sensorflow.com.br' }), 'só clique do Preggos e CNPJ');
  const mc = PC.montar(clique);
  assert.strictEqual(mc.id, PC.codigo(clique), 'código fixo do evento');
  assert.strictEqual(JSON.stringify(mc).includes('177.0.3.4'), false, 'IP não sai');
  assert.deepStrictEqual([mc.tipo, mc.v, mc.aparelho, mc.provedor], ['clique', 'abc123def', 'mobile', 'TELEFÔNICA BRASIL S.A']);
  const mg = PC.montar({ t: 1, ev: 'cnpj', ip: '186.217.205.9', v: '', cnpj: '06073953000166' });
  assert.deepStrictEqual([mg.tipo, mg.cnpj, mg.cidade, mg.uf, mg.pais, /^semid/.test(mg.v)], ['cnpj', '06073953000166', 'Jaboticabal', 'SP', 'BR', true]);
  if (!process.env.PREGGOS_CRM_CHAVE) assert.deepStrictEqual(await PC.enviar(), { erro: 'sem chave' });
  // globo da central: divisas dos estados tiradas da malha do IBGE e pontos com a posição do município
  const GL = require('./globo');
  const dv = GL.divisas();
  assert.ok(dv.uf.length > 100 && dv.br.length > 10 && dv.rot.length === 27, 'divisas e siglas dos 27 estados');
  const bl = GL.bloco(7, { pontos: [{ label: 'Campinas / SP', br: true, lat: -22.9, lon: -47.06, aprox: false, visitas: 3, visitantes: 2, agora: 1, ultima: Date.now() }], semLugar: 0 });
  assert.ok(bl.includes('id="globo-palco"') && bl.includes('Campinas / SP') && bl.split('</' + 'script>').length === 3, 'globo com dados e script');
  // app instalável: manifest, ícone do iPhone e registro do service worker em toda página pública
  assert.ok(r.corpo.includes('<link rel="manifest" href="/manifest.webmanifest">') && r.corpo.includes('apple-touch-icon') && r.corpo.includes("register('/sw.js')"));
  const man = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'web', 'manifest.webmanifest'), 'utf8'));
  man.icons.concat(man.screenshots).filter((i) => /^\/icones\//.test(i.src)).forEach((i) => assert.ok(require('fs').existsSync(require('path').join(__dirname, 'web', i.src)), 'falta ' + i.src));
  assert.ok(man.icons.some((i) => i.purpose === 'maskable') && man.display === 'standalone');
  assert.ok(r.corpo.includes('<link rel="canonical" href="https://exemplo.test/chuva/sp/campinas">'));
  assert.ok(r.corpo.includes('"@type":"BreadcrumbList"'));
  assert.ok(r.corpo.includes('https://wa.me/?text='));
  assert.ok(r.corpo.includes('id="push-btn"'));
  assert.ok(!/<script>[^]*<\/script>[^]*<script>[^]*Campinas<\/script>/.test(r.corpo));
  r = await paginas.responder('/c/3509502', base); assert.deepStrictEqual(r, { status: 301, local: '/chuva/sp/campinas' });
  const b0 = G.byId['3106200'].B[0];
  r = await paginas.responder('/b/' + b0.id, base); assert.strictEqual(r.local, b0.url);
  r = await paginas.responder(b0.url, base); assert.strictEqual(r.status, 200); assert.ok(r.corpo.includes('Vai chover no bairro ' + b0.nome.replace(/&/g, '&amp;')));
  r = await paginas.responder('/chuva/sp', base); assert.ok(r.corpo.includes('Todas as cidades de São Paulo') && r.corpo.includes('<h1>Tempo em São Paulo hoje</h1>'));
  r = await paginas.responder('/chuva/ba', base); assert.ok(r.corpo.includes('<h1>Tempo na Bahia hoje</h1>') && r.corpo.includes('Quantos graus está fazendo na Bahia agora?'));
  // atalhos de busca e redes sociais
  assert.deepStrictEqual(await paginas.responder('/tempo/bahia', base), { status: 301, local: '/chuva/ba' });
  assert.deepStrictEqual(await paginas.responder('/tempo/bh', base), { status: 301, local: '/chuva/mg/belo-horizonte' });
  assert.deepStrictEqual(await paginas.responder('/quantos-graus/Salvador', base), { status: 301, local: '/chuva/ba/salvador' });
  assert.deepStrictEqual(await paginas.responder('/previsao-do-tempo/sp/campinas', base), { status: 301, local: '/chuva/sp/campinas' });
  r = await paginas.responder('/tempo/santa-luzia', base); assert.ok(r.status === 200 && r.corpo.includes('noindex') && r.corpo.includes('/chuva/mg/santa-luzia'));
  r = await paginas.responder('/llms.txt', base); assert.ok(r.corpo.includes('https://exemplo.test/chuva/{uf}/{cidade}'));
  assert.strictEqual(await paginas.responder('/chuva/sp/nao-existe', base), null);
  assert.strictEqual(await paginas.responder('/chuva/xx', base), null);
  r = await paginas.responder('/sitemap.xml', base);
  const n = (r.corpo.match(/<loc>/g) || []).length;
  assert.strictEqual(n, 5 + 27 + urls.size); assert.ok(r.corpo.includes('/mapa-do-tempo</loc>') && r.corpo.includes('/sobre</loc>') && r.corpo.includes('/contato</loc>'));
  // AdSense: desligado sem ADSENSE_CLIENT; com ele, ads.txt, script no head e bloco nas páginas de lugar
  const adsAntes = { c: process.env.ADSENSE_CLIENT, s: process.env.ADSENSE_SLOT };
  delete process.env.ADSENSE_CLIENT; delete process.env.ADSENSE_SLOT;
  assert.strictEqual(await paginas.responder('/ads.txt', base), null);
  r = await paginas.responder('/sobre', base); assert.ok(r.corpo.includes('não é um canal oficial') && !r.corpo.includes('adsbygoogle'));
  process.env.ADSENSE_CLIENT = 'pub-0000000000000001'; process.env.ADSENSE_SLOT = '1234567890';
  r = await paginas.responder('/ads.txt', base); assert.strictEqual(r.corpo, 'google.com, pub-0000000000000001, DIRECT, f08c47fec0942fa0\n');
  r = await paginas.responder('/contato', base); assert.ok(r.corpo.includes('adsbygoogle.js?client=ca-pub-0000000000000001') && r.corpo.includes('google-adsense-account'));
  r = await paginas.responder('/chuva/sp/campinas', base); assert.ok(r.corpo.includes("data-ad-slot','1234567890'") && r.corpo.includes('tcAdsense(!!c)'));
  assert.ok(!r.corpo.includes('autorelaxed'), 'multiplex só com ADSENSE_MULTIPLEX');
  process.env.ADSENSE_MULTIPLEX = '6731100197';
  r = await paginas.responder('/chuva/mg/belo-horizonte/savassi', base); assert.ok(r.corpo.includes('data-ad-format="autorelaxed"') && r.corpo.includes('data-ad-slot="6731100197"') && r.corpo.indexOf('autorelaxed') < r.corpo.indexOf('</main>'));
  r = await paginas.responder('/sobre', base); assert.ok(!r.corpo.includes('autorelaxed'), 'multiplex não entra nas páginas institucionais');
  delete process.env.ADSENSE_MULTIPLEX;
  process.env.ADSENSE_CLIENT = 'qualquer-coisa'; assert.strictEqual(require('./adsense').HEAD(), '');
  if (adsAntes.c === undefined) delete process.env.ADSENSE_CLIENT; else process.env.ADSENSE_CLIENT = adsAntes.c;
  if (adsAntes.s === undefined) delete process.env.ADSENSE_SLOT; else process.env.ADSENSE_SLOT = adsAntes.s;
  console.log('adsense ok');
  r = await paginas.responder('/mapa-do-tempo', base); assert.strictEqual(r.status, 200); assert.ok(r.corpo.includes('embed.windy.com') && r.corpo.includes('data-cam="massas"') && r.corpo.includes('data-area="mundo"'));
  r = await paginas.responder('/sitemap.xml', base); assert.ok(n < 50000, 'sitemap passa do limite do Google');
  console.log('sitemap:', n, 'endereços');
  r = await paginas.responder('/robots.txt', base); assert.ok(r.corpo.includes('Sitemap: https://exemplo.test/sitemap.xml'));
  // texto do WhatsApp
  const wa = decodeURIComponent(paginas.waLink('Campinas - SP', lista[0], base + '/c/3509502', agora).split('text=')[1]);
  assert.ok(/^⚠️ Aviso do INMET para Campinas - SP: ⛈️ Tempestade \(Perigo\)\.\n/.test(wa) && wa.endsWith('Veja no Tempo e Chuva: https://exemplo.test/c/3509502'), wa);

  // push: criptografia igual ao vetor do RFC 8291 (apêndice A)
  const out = P.cifrar('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', 'DGv6ra1nlYgDCS1FRnbzlw', 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
  assert.strictEqual(P.b64u(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');

  // push de ponta a ponta: "navegador" com chaves próprias, inscrição, envio e decifragem
  const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const sub = { endpoint: 'https://push.exemplo.test/envio/abc123', keys: { p256dh: P.b64u(ua.getPublicKey()), auth: P.b64u(auth) } };
  assert.strictEqual(P.inscrever({ inscricao: sub, lugar: '9999999' }).ok, false, 'lugar inexistente');
  assert.strictEqual(P.inscrever({ inscricao: Object.assign({}, sub, { endpoint: 'http://x.test/a' }), lugar: '3106200' }).ok, false, 'endpoint sem https');
  assert.strictEqual(P.inscrever({ inscricao: sub, lugar: '3106200' }).ok, true);
  assert.strictEqual(P.inscrever({ inscricao: sub, lugar: b0.id }).ok, true);
  // grava um atual.json temporário com o aviso de teste e intercepta o fetch
  const dirAv = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-av-'));
  fs.writeFileSync(path.join(dirAv, 'atual.json'), JSON.stringify({ coletadoEm: new Date().toISOString(), hoje: [
    { id: 1, id_aviso: 10, id_sequencia: 1, descricao: 'Tempestade', id_severidade: 7, inicio: br(agora - 3600000), fim: br(agora + 5 * 3600000), geocodes: '3106200' }
  ], futuro: [] }));
  const recebidos = [];
  const fetch0 = global.fetch;
  global.fetch = async (url, o) => { recebidos.push({ url: url, o: o }); return { status: 201 }; };
  let res = await P.enviarAlertas(dirAv);
  assert.strictEqual(res.enviados, 2, 'cidade e bairro');
  res = await P.enviarAlertas(dirAv);
  assert.strictEqual(res.fila, 0, 'não repete o mesmo aviso');
  global.fetch = fetch0;
  const rq = recebidos[0];
  assert.strictEqual(rq.url, sub.endpoint);
  assert.strictEqual(rq.o.headers['content-encoding'], 'aes128gcm');
  assert.ok(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/.test(rq.o.headers.authorization));
  // decifra como o navegador (RFC 8291)
  const body = rq.o.body;
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const hm = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
  const shared = ua.computeSecret(asPub);
  const ikm = hm(hm(auth, shared), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub, Buffer.from([1])]));
  const prk = hm(salt, ikm);
  const d = crypto.createDecipheriv('aes-128-gcm', hm(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16), hm(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12));
  d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  assert.strictEqual(plain[plain.length - 1], 2);
  const msg = JSON.parse(plain.subarray(0, -1).toString('utf8'));
  assert.ok(/Tempestade em (Belo Horizonte - MG|.+, Belo Horizonte - MG)/.test(msg.title), msg.title);
  assert.ok(msg.url.startsWith('/chuva/mg/belo-horizonte'));
  console.log('push decifrado:', msg.title, '|', msg.body);
  // inscrição cancelada pelo navegador (410) sai da lista
  fs.writeFileSync(path.join(dirAv, 'atual.json'), JSON.stringify({ coletadoEm: new Date().toISOString(), hoje: [
    { id: 5, id_aviso: 12, id_sequencia: 1, descricao: 'Chuvas Intensas', id_severidade: 8, inicio: br(agora), fim: br(agora + 3600000), geocodes: '3106200' }
  ], futuro: [] }));
  await new Promise((ok) => setTimeout(ok, 20));
  global.fetch = async () => ({ status: 410 });
  await P.enviarAlertas(dirAv);
  global.fetch = fetch0;
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(process.env.PUSH_DIR, 'inscricoes.json'), 'utf8')), {});
  assert.strictEqual(P.cancelar({ endpoint: sub.endpoint }).ok, true);

  // servidor: cache, compressão, ETag, API
  const { servidor } = require('./servidor');
  await new Promise((ok) => servidor.listen(0, ok));
  const porta = servidor.address().port, url = (p) => 'http://localhost:' + porta + p;
  let h = await fetch(url('/chuva/sp/campinas'), { headers: { 'accept-encoding': 'br' } });
  assert.strictEqual(h.status, 200);
  assert.ok(/s-maxage=\d+/.test(h.headers.get('cache-control')) && /stale-while-revalidate/.test(h.headers.get('cache-control')));
  const etag = h.headers.get('etag');
  h = await fetch(url('/chuva/sp/campinas'), { headers: { 'if-none-match': etag } });
  assert.strictEqual(h.status, 304);
  h = await fetch(url('/c/3509502'), { redirect: 'manual' }); assert.strictEqual(h.status, 301);
  h = await fetch(url('/api/push/chave')); const k = await h.json(); assert.strictEqual(P.unb64u(k.chave).length, 65);
  h = await fetch(url('/api/push/inscrever'), { method: 'POST', headers: { origin: 'https://outro-site.test', 'content-type': 'application/json' }, body: '{}' });
  assert.strictEqual(h.status, 403, 'outra origem');
  h = await fetch(url('/js/globo-tempo.' + require('./globo-cliente').VERSAO + '.js')); assert.ok(h.status === 200 && /immutable/.test(h.headers.get('cache-control')) && (await h.text()).includes('window.GT=GT'));
  h = await fetch(url('/data/mundo-110m.json')); assert.strictEqual(h.status, 200);
  h = await fetch(url('/data/mundo-50m/8-7.json')); assert.strictEqual(h.status, 200); assert.ok((await h.json()).c.length > 0, 'costa do Sudeste em 1:50m');
  h = await fetch(url('/api/preggos/licitacoes/MG')); assert.ok(h.status === 200 && (await h.json()).ramos.saude.n === 1);
  h = await fetch(url('/api/preggos/licitacoes')); assert.strictEqual((await h.json()).uf, 'MG', 'sem estado e sem IP do Brasil: Minas');
  h = await fetch(url('/api/preggos/licitacoes/XX')); assert.strictEqual(h.status, 404);
  h = await fetch(url('/data/../server/push.js')); assert.strictEqual(h.status, 404);
  h = await fetch(url('/data/push/vapid.json')); assert.strictEqual(h.status, 404, 'chave privada nunca é servida');
  servidor.close();
  console.log('testes do servidor ok');
})().catch((e) => { console.error(e); process.exit(1); });
