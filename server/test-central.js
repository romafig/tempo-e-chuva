// Testes de visitas, anunciantes e central (servidor de verdade numa porta livre, dados numa pasta temporária).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const assert = require('assert');
const crypto = require('crypto');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ac-central-'));
process.env.CENTRAL_DIR = path.join(TMP, 'central');
process.env.VISITAS_DIR = path.join(TMP, 'visitas');
process.env.MP_ACCESS_TOKEN = 'TEST-fake';
process.env.MP_WEBHOOK_SECRET = 'segredo-teste';
delete process.env.CENTRAL_CAMINHO;

const V = require('./visitas');
const C = require('./central');
const { servidor } = require('./servidor');

function pedir(porta, metodo, url, corpo, h) {
  return new Promise((ok, falha) => {
    const b = corpo == null ? null : Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
    const r = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: url, headers: Object.assign({ 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1' }, b ? { 'content-length': b.length } : {}, h || {}) }, (res) => {
      const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => ok({ status: res.statusCode, h: res.headers, txt: Buffer.concat(p).toString('utf8') }));
    });
    r.on('error', falha); if (b) r.write(b); r.end();
  });
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // classificação da origem
  assert.strictEqual(V.origem('https://www.google.com.br/', '/chuva/sp/campinas').fonte, 'Google');
  assert.strictEqual(V.origem('https://l.instagram.com/?u=x', '/').meio, 'social');
  assert.strictEqual(V.origem('', '/').fonte, 'Link direto');
  assert.strictEqual(V.origem('https://www.bing.com/search?q=vai+chover+em+campinas', '/').termo, 'vai chover em campinas');
  assert.strictEqual(V.origem('', '/?utm_source=whatsapp&utm_medium=share').fonte, 'WhatsApp');
  assert.strictEqual(V.origem('https://tempoechuva.com.br/chuva', '/', 'tempoechuva.com.br').meio, 'interno');
  assert.strictEqual(V.aparelho('Mozilla/5.0 (Linux; Android 14) Mobile').dev, 'celular');

  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  const porta = servidor.address().port, base = 'http://127.0.0.1:' + porta, O = { origin: base };

  // visitas: beacon de outra origem é recusado; robô fica de fora
  assert.strictEqual((await pedir(porta, 'POST', '/api/v', { e: 'view', p: '/', r: '' }, { origin: 'https://malicioso.example' })).status, 403);
  await pedir(porta, 'POST', '/api/v', { e: 'view', p: '/chuva/sp/campinas?utm_source=instagram', r: '', v: 'abc123' }, O);
  await pedir(porta, 'POST', '/api/v', { e: 'view', p: '/', r: 'https://www.google.com/', v: 'def456' }, O);
  await pedir(porta, 'POST', '/api/v', { e: 'adv', ad: 'sensorflow.tech', v: 'def456' }, O);
  await pedir(porta, 'POST', '/api/v', { e: 'ad', ad: 'sensorflow.tech', v: 'def456' }, O);
  await pedir(porta, 'POST', '/api/v', { e: 'view', p: '/' }, Object.assign({ 'user-agent': 'Googlebot/2.1' }, O));
  await esperar(1700);
  const r = V.resumo(1);
  assert.strictEqual(r.visualizacoes, 2, 'robô não conta');
  assert.strictEqual(r.visitantes, 2);
  assert.deepStrictEqual(r.anuncios['sensorflow.tech'], { vistos: 1, cliques: 1 });
  assert.ok(r.fontes.some(([f]) => f === 'Instagram') && r.fontes.some(([f]) => f === 'Google'));
  const e0 = V.eventos(1).find((e) => e.fonte === 'Google');
  assert.ok(e0.ip && e0.dev === 'celular' && e0.so === 'iOS', 'guarda IP e aparelho');
  console.log('visitas ok:', r.fontes.map((f) => f.join(' ')).join(', '));
  const vivo = JSON.parse((await pedir(porta, 'GET', '/api/ao-vivo')).txt);
  assert.deepStrictEqual(vivo, { agora: 2, hora: 2, hoje: 2 }, 'contador ao vivo conta pessoas, não cliques');
  console.log('contador ao vivo ok:', JSON.stringify(vivo));

  // online agora e ficha do visitante: tela, idioma, cliques, o que abriu no mapa, CNPJ consultado
  await pedir(porta, 'POST', '/api/v', { e: 'view', p: '/chuva/mg/belo-horizonte', r: '', v: 'ghi789', sw: 412, sh: 915, lg: 'pt-BR', tz: 'America/Sao_Paulo' }, O);
  await pedir(porta, 'POST', '/api/v', { e: 'clk', k: 'Ativar alertas <script>', h: '', v: 'ghi789', p: '/chuva/mg/belo-horizonte' }, O);
  await pedir(porta, 'POST', '/api/v', { e: 'clk', k: 'Abriu Contagem - MG', x: 'mapa', v: 'ghi789', p: '/' }, O);
  await pedir(porta, 'POST', '/api/v', { e: 'pulse', v: 'ghi789', p: '/' }, O);
  V.registrarServidor({ headers: { 'x-vid': 'ghi789', 'user-agent': 'Mozilla/5.0 (iPhone)' }, socket: { remoteAddress: '127.0.0.1' } }, { ev: 'cnpj', cnpj: '11222333000181', emp: 'Escola Teste', cnae: 'Educação', tot: 12 });
  await esperar(1700);
  const OL = require('./online');
  const on = OL.online();
  const pg = on.agora.find((f) => f.id === 'ghi789');
  assert.ok(pg && pg.tela === '412×915' && pg.lg === 'pt-BR' && pg.tz === 'America/Sao_Paulo' && pg.cliques === 2, 'ficha com tela, idioma, fuso e cliques');
  assert.ok(pg.trilha.some((p) => p.tipo === 'mapa' && /Contagem/.test(p.txt)) && pg.trilha.some((p) => p.tipo === 'cnpj') && pg.cnpjs[0].emp === 'Escola Teste');
  const mi = OL.miolo('/c');
  assert.ok(mi.includes('Online agora') && mi.includes('Escola Teste') && !mi.includes('<script>') && mi.includes('&lt;script&gt;'), 'bloco online escapado');
  assert.ok(OL.telaPessoa('/c', 'ghi789').corpo.includes('Chuva em Belo Horizonte (MG)'));
  assert.ok(/Ninguém|Nada registrado/.test(OL.telaPessoa('/c', 'naoexiste').corpo));
  assert.strictEqual(V.resumo(1).visualizacoes, 3, 'cliques e sinais não contam como visualização');
  console.log('online agora ok:', on.agora.length, 'no site');

  // anunciante
  const anuncie = await pedir(porta, 'GET', '/anuncie');
  assert.strictEqual(anuncie.status, 200); assert.ok(/peça a proposta/.test(anuncie.txt) && /api\/v/.test(anuncie.txt) && /id="pv-stage"/.test(anuncie.txt), 'página com prévia');
  assert.strictEqual((await pedir(porta, 'GET', '/privacidade')).status, 200);
  assert.strictEqual((await pedir(porta, 'POST', '/api/anuncie', { empresa: 'X' }, O)).status, 400);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
  const fake = 'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64');
  assert.strictEqual((await pedir(porta, 'POST', '/api/anuncie', { empresa: 'Loja <b>Teste</b>', nome: 'Ana Souza', email: 'ana@exemplo.com', whats: '(31) 98888-7777', formato: 'cartao', periodo: '3', aceite: true, logo: fake }, O)).status, 400, 'logo falsa recusada');
  const ped = await pedir(porta, 'POST', '/api/anuncie', { empresa: 'Loja <b>Teste</b>', nome: 'Ana Souza', email: 'ana@exemplo.com', whats: '(31) 98888-7777', formato: 'cartao', periodo: '3', regiao: 'BH', aceite: true, site: 'loja.exemplo.com', adTexto: 'Pão quente', adBg: '#ffffff', adCor: 'vermelho', logo: 'data:image/png;base64,' + png.toString('base64') }, O);
  assert.strictEqual(ped.status, 200, ped.txt);
  const leads = JSON.parse(fs.readFileSync(path.join(process.env.CENTRAL_DIR, 'leads.json'), 'utf8'));
  assert.strictEqual(leads.length, 1); assert.ok(leads[0].logo && leads[0].status === 'novo');
  assert.strictEqual(leads[0].adUrl, 'https://loja.exemplo.com/'); assert.strictEqual(leads[0].adTexto, 'Pão quente');
  assert.strictEqual(leads[0].adBg, '#FFFFFF'); assert.strictEqual(leads[0].adCor, '#22D3EE', 'cor inválida volta ao padrão');
  console.log('pedido de anúncio ok');

  // central: sem senha não existe; com senha, só entra com ela
  assert.ok(!C.caminho());
  assert.strictEqual((await pedir(porta, 'GET', '/acesso')).status, 404, 'sem conta, a entrada escondida não existe');
  assert.throws(() => C.definirSenha('curta'));
  const conta = C.definirSenha('senha-bem-longa-123', 'Dono@Exemplo.com');
  const CAM = conta.caminho;
  assert.ok(/^\/central-[a-f0-9]{10}$/.test(CAM));
  const rob = await pedir(porta, 'GET', '/robots.txt');
  assert.ok(!rob.txt.includes('central'), 'robots não revela a central');
  const semLogin = await pedir(porta, 'GET', CAM + '/visitas');
  assert.ok(/Entrar/.test(semLogin.txt) && !/Google/.test(semLogin.txt), 'sem login não mostra dados');
  assert.strictEqual(semLogin.h['x-robots-tag'], 'noindex, nofollow');
  const form = { 'content-type': 'application/x-www-form-urlencoded', origin: base };
  assert.strictEqual((await pedir(porta, 'POST', CAM + '/entrar', 'email=dono%40exemplo.com&senha=errada', form)).status, 401);
  assert.strictEqual((await pedir(porta, 'POST', CAM + '/entrar', 'email=outro%40exemplo.com&senha=senha-bem-longa-123', form)).status, 401, 'senha certa com e-mail errado não entra');
  assert.ok(/name="email"/.test(semLogin.txt), 'login pede e-mail');
  // como o navegador manda o formulário de verdade: Origin "null" + Sec-Fetch-Site
  const comoNavegador = await pedir(porta, 'POST', CAM + '/entrar', 'email=dono%40exemplo.com&senha=senha-bem-longa-123', { 'content-type': 'application/x-www-form-urlencoded', origin: 'null', 'sec-fetch-site': 'same-origin' });
  assert.strictEqual(comoNavegador.status, 303, 'formulário do navegador entra');
  // entrada escondida: /acesso mostra o login sem revelar o endereço; depois do login leva à central
  const ac = await pedir(porta, 'GET', '/acesso');
  assert.ok(ac.status === 200 && /action="\/acesso\/entrar"/.test(ac.txt) && !ac.txt.includes(CAM), 'login escondido sem o endereço');
  assert.strictEqual((await pedir(porta, 'POST', '/acesso/entrar', 'email=dono%40exemplo.com&senha=errada', form)).status, 401);
  const acOk = await pedir(porta, 'POST', '/acesso/entrar', 'email=dono%40exemplo.com&senha=senha-bem-longa-123', { 'content-type': 'application/x-www-form-urlencoded', origin: 'null', 'sec-fetch-site': 'same-origin' });
  assert.strictEqual(acOk.status, 303); assert.strictEqual(acOk.h.location, CAM, 'depois do login vai para a central');
  const mapaHtml = fs.readFileSync(path.join(__dirname, '..', 'tempo-e-chuva-leve.html'), 'utf8');
  assert.ok(mapaHtml.includes("location.href='/acesso'") && !/central-[a-f0-9]{10}/.test(mapaHtml), 'atalho na página, sem o endereço secreto');
  assert.strictEqual((await pedir(porta, 'POST', CAM + '/entrar', 'email=dono%40exemplo.com&senha=senha-bem-longa-123', { 'content-type': 'application/x-www-form-urlencoded', origin: 'null', 'sec-fetch-site': 'cross-site' })).status, 403, 'outro site não entra');
  assert.strictEqual(semLogin.h['referrer-policy'], 'same-origin');
  assert.strictEqual((await pedir(porta, 'POST', CAM + '/entrar', 'email=dono%40exemplo.com&senha=senha-bem-longa-123', { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://outro.example' })).status, 403);
  const ent = await pedir(porta, 'POST', CAM + '/entrar', 'email=dono%40exemplo.com&senha=senha-bem-longa-123', form);
  assert.strictEqual(ent.status, 303);
  const ck = ent.h['set-cookie'][0];
  assert.ok(/HttpOnly/.test(ck) && /SameSite=Strict/.test(ck));
  const cookie = { cookie: ck.split(';')[0] };
  const geral = await pedir(porta, 'GET', CAM + '?d=1', null, cookie);
  assert.ok(/Visão geral/.test(geral.txt) && /Instagram/.test(geral.txt) && /Google/.test(geral.txt));
  const vis = await pedir(porta, 'GET', CAM + '/visitas?d=1', null, cookie);
  assert.ok(vis.txt.includes(e0.ip) && /iOS/.test(vis.txt));
  const csv = await pedir(porta, 'GET', CAM + '/visitas.csv?d=1', null, cookie);
  assert.ok(/attachment/.test(csv.h['content-disposition']) && csv.txt.split('\r\n').length === 4);
  const crm = await pedir(porta, 'GET', CAM + '/crm', null, cookie);
  assert.ok(crm.txt.includes('Loja &lt;b&gt;Teste&lt;/b&gt;') && !crm.txt.includes('<b>Teste</b>'), 'escapa o que o anunciante digitou');
  const csrf = /name="csrf" value="([a-f0-9]+)"/.exec(crm.txt)[1];
  const id = leads[0].id;
  // sem csrf não altera
  assert.strictEqual((await pedir(porta, 'POST', CAM + '/crm/' + id, 'status=pago&valor=900', Object.assign({}, form, cookie))).status, 403);
  await pedir(porta, 'POST', CAM + '/crm/' + id, 'csrf=' + csrf + '&status=proposta&valor=1.500,00&formato=cartao&periodo=3&inicio=2026-12-01&fim=2027-02-28&regiao=BH&notas=ok&acao=salvar', Object.assign({}, form, cookie));
  let l = JSON.parse(fs.readFileSync(path.join(process.env.CENTRAL_DIR, 'leads.json'), 'utf8'))[0];
  assert.strictEqual(l.valor, 1500); assert.strictEqual(l.status, 'proposta');
  const prop = await pedir(porta, 'GET', '/proposta/' + l.token);
  assert.ok(/R\$\s?1\.500,00/.test(prop.txt) && /Pagar/.test(prop.txt));
  const logo = await pedir(porta, 'GET', CAM + '/logo/' + l.logo, null, cookie);
  assert.strictEqual(logo.h['content-type'], 'image/png');
  assert.notStrictEqual((await pedir(porta, 'GET', CAM + '/logo/' + l.logo)).h['content-type'], 'image/png', 'logo só com login');
  // financeiro: aviso de pagamento com assinatura errada é recusado (antes de consultar o Mercado Pago)
  const bad = await pedir(porta, 'POST', '/api/pagamento/mp', { type: 'payment', data: { id: '123' } }, { 'x-signature': 'ts=1,v1=' + 'a'.repeat(64), 'x-request-id': 'r1' });
  assert.strictEqual(bad.status, 401);
  // marcar como pago lança a receita
  await pedir(porta, 'POST', CAM + '/crm/' + id, 'csrf=' + csrf + '&status=proposta&valor=1500&formato=cartao&periodo=3&acao=pago', Object.assign({}, form, cookie));
  l = JSON.parse(fs.readFileSync(path.join(process.env.CENTRAL_DIR, 'leads.json'), 'utf8'))[0];
  assert.strictEqual(l.status, 'pago');
  await pedir(porta, 'POST', CAM + '/financeiro', 'csrf=' + csrf + '&acao=novo&tipo=despesa&desc=Hospedagem&valor=120,50&status=pago&data=' + V.dia(Date.now()), Object.assign({}, form, cookie));
  const fin = await pedir(porta, 'GET', CAM + '/financeiro', null, cookie);
  assert.ok(/R\$\s?1\.500,00/.test(fin.txt) && /R\$\s?120,50/.test(fin.txt) && /R\$\s?1\.379,50/.test(fin.txt), 'recebido, despesa e resultado do mês');
  assert.ok(/sensorflow\.tech/.test(fin.txt) && /100,00%/.test(fin.txt), 'desempenho do anúncio');
  console.log('central ok: login, visitas, CSV, CRM, proposta, financeiro');

  // anúncio do CRM no site: só com etapa "No ar", link e dentro do período
  assert.deepStrictEqual(JSON.parse((await pedir(porta, 'GET', '/data/anuncios.json')).txt), [], 'pago mas fora do ar: não aparece');
  const mat = 'csrf=' + csrf + '&status=no_ar&valor=1500&formato=coluna&periodo=3&inicio=&fim=&acao=salvar&adUrl=' + encodeURIComponent('https://loja.exemplo.com/promo') +
    '&adTitulo=' + encodeURIComponent('Pães <quentinhos>') + '&adTexto=' + encodeURIComponent('Entrega em dia de chuva') + '&adCta=Pedir&adBg=%23ffffff&adCor=%23d32f2f';
  await pedir(porta, 'POST', CAM + '/crm/' + id, mat, Object.assign({}, form, cookie));
  const pub = JSON.parse((await pedir(porta, 'GET', '/data/anuncios.json')).txt);
  assert.strictEqual(pub.length, 1);
  assert.strictEqual(pub[0].slot, 'coluna'); assert.strictEqual(pub[0].fg, '#0B0B0B', 'texto escuro em fundo branco'); assert.strictEqual(pub[0].acFg, '#FFFFFF');
  assert.ok(/utm_source=tempoechuva/.test(pub[0].url) && pub[0].host === 'loja.exemplo.com');
  assert.ok(!('email' in pub[0]) && !('valor' in pub[0]) && !('notas' in pub[0]) && !('whats' in pub[0]), 'lista pública sem dados internos');
  assert.strictEqual((await pedir(porta, 'GET', pub[0].logo)).h['content-type'], 'image/png', 'logo pública de quem está no ar');
  const lead2 = await pedir(porta, 'GET', CAM + '/crm/' + id, null, cookie);
  assert.ok(/No ar agora/.test(lead2.txt) && lead2.txt.includes('Pães &lt;quentinhos&gt;'), 'prévia escapada');
  await pedir(porta, 'POST', CAM + '/crm/' + id, mat.replace('&fim=', '&fim=2020-01-31'), Object.assign({}, form, cookie));
  assert.deepStrictEqual(JSON.parse((await pedir(porta, 'GET', '/data/anuncios.json')).txt), [], 'período terminado sai do site');
  assert.strictEqual((await pedir(porta, 'GET', pub[0].logo)).status, 404, 'logo some junto');
  await pedir(porta, 'POST', CAM + '/crm/' + id, mat, Object.assign({}, form, cookie));
  console.log('anúncio do CRM no site ok');
  // sair encerra a sessão
  await pedir(porta, 'GET', CAM + '/sair', null, cookie);
  assert.ok(/Entrar/.test((await pedir(porta, 'GET', CAM, null, cookie)).txt));
  // bloqueio depois de 5 senhas erradas
  for (let i = 0; i < 5; i++) await pedir(porta, 'POST', CAM + '/entrar', 'senha=x' + i, form);
  assert.strictEqual((await pedir(porta, 'POST', CAM + '/entrar', 'email=dono%40exemplo.com&senha=senha-bem-longa-123', form)).status, 429);
  // aviso de pagamento com assinatura certa passa da verificação (a consulta ao Mercado Pago falha com token falso => 500)
  const ts = String(Date.now()), man = 'id:999;request-id:r2;ts:' + ts + ';';
  const v1 = crypto.createHmac('sha256', 'segredo-teste').update(man).digest('hex');
  const good = await pedir(porta, 'POST', '/api/pagamento/mp', { type: 'payment', data: { id: '999' } }, { 'x-signature': 'ts=' + ts + ',v1=' + v1, 'x-request-id': 'r2' });
  assert.notStrictEqual(good.status, 401);

  // prazo da LGPD: arquivo antigo perde IP e identificador
  const velho = V.dia(Date.now() - 100 * 86400000);
  fs.writeFileSync(path.join(process.env.VISITAS_DIR, velho + '.jsonl'), JSON.stringify({ t: Date.now() - 100 * 86400000, ev: 'view', ip: '200.1.2.3', v: 'zzz', p: '/' }) + '\n');
  assert.strictEqual(V.aplicarPrazo(), 1);
  const linha = JSON.parse(fs.readFileSync(path.join(process.env.VISITAS_DIR, velho + '.jsonl'), 'utf8'));
  assert.ok(!linha.ip && !linha.v && linha.p === '/');
  console.log('prazo de 90 dias ok');

  servidor.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  
  // IP do visitante atrás do nginx: X-Real-IP manda; o começo do X-Forwarded-For (que o visitante escreve) não engana
  {
    const assert2 = require('assert');
    process.env.CONFIAR_PROXY = '1';
    delete require.cache[require.resolve('./visitas')];
    const V2 = require('./visitas');
    const req = (h) => ({ headers: h, socket: { remoteAddress: '127.0.0.1' } });
    assert2.strictEqual(V2.ipDe(req({ 'x-real-ip': '200.10.20.30', 'x-forwarded-for': '1.2.3.4, 200.10.20.30' })), '200.10.20.30');
    assert2.strictEqual(V2.ipDe(req({ 'x-forwarded-for': '1.2.3.4, 200.10.20.30' })), '200.10.20.30');
    console.log('IP atrás do proxy ok');
  }
  console.log('testes da central ok');
  process.exit(0);
})().catch((e) => { console.error(e); servidor.close(); process.exit(1); });

