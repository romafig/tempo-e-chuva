// Anúncios interativos da página inicial.
//
// SensorFlow, "Temporal x câmara fria" (acima do globo do tempo): mostra quantos municípios do estado estão em aviso do
// INMET que cita risco de corte de energia (o mesmo data/avisos/atual.json que a página já baixa; dado real, nada
// inventado), e a pessoa escolhe o que guarda no frio e quantos pontos quer vigiar. O anúncio mostra o que o SensorFlow
// faz quando o temporal derruba a energia, o preço de lista (R$ 89 por ponto por mês, publicado em sensorflow.tech) e
// monta a mensagem pronta para o WhatsApp comercial deles. O estado vem do que a pessoa escolheu aqui antes, do lugar
// marcado no mapa ou do estado aberto no mapa; senão, o Brasil inteiro.
// (O radar de licitações do Preggos que ficava aqui está no commit 420029a.)
//
// Speedlabor, "Chamado em 2 toques": a pessoa escolhe o que precisa e o equipamento (lista do portfólio publicado no
// site da Speedlabor) e o anúncio monta a mensagem pronta para o WhatsApp da empresa. Mostra se o atendimento está
// aberto agora (segunda a sexta, 8h às 18h, horário de Brasília, como no site deles).
//
// Os links são rel="sponsored": a central já conta vistas e cliques desses anúncios (server/visitas.js). O botão do
// WhatsApp do SensorFlow leva data-ad="sensorflow.tech" para o clique contar para o anunciante, e não para wa.me.

// [sigla, nome, código IBGE do estado (2 primeiros dígitos do código do município)]
const UFS = [['AC', 'Acre', 12], ['AL', 'Alagoas', 27], ['AP', 'Amapá', 16], ['AM', 'Amazonas', 13], ['BA', 'Bahia', 29], ['CE', 'Ceará', 23], ['DF', 'Distrito Federal', 53], ['ES', 'Espírito Santo', 32], ['GO', 'Goiás', 52], ['MA', 'Maranhão', 21], ['MT', 'Mato Grosso', 51], ['MS', 'Mato Grosso do Sul', 50], ['MG', 'Minas Gerais', 31], ['PA', 'Pará', 15], ['PB', 'Paraíba', 25], ['PR', 'Paraná', 41], ['PE', 'Pernambuco', 26], ['PI', 'Piauí', 22], ['RJ', 'Rio de Janeiro', 33], ['RN', 'Rio Grande do Norte', 24], ['RS', 'Rio Grande do Sul', 43], ['RO', 'Rondônia', 11], ['RR', 'Roraima', 14], ['SC', 'Santa Catarina', 42], ['SP', 'São Paulo', 35], ['SE', 'Sergipe', 28], ['TO', 'Tocantins', 17]];

// ---------- SensorFlow ----------
const SF_SITE = 'https://sensorflow.tech/?utm_source=tempoechuva&amp;utm_medium=anuncio&amp;utm_campaign=temporal-energia';
const SF_WA = '5531997177925'; // "Falar com um especialista" no site deles
const SF_PRECO = 89; // mensalidade de lista por ponto monitorado, publicada em sensorflow.tech (dez/2026)
// o que a pessoa guarda no frio: visor (faixa), texto do passo 4, de quem é o sensor e como entra na mensagem.
// Faixas de referência: vacinas e medicamentos termolábeis 2 a 8 °C; alimento resfriado até 5 °C e congelado a −18 °C
// ou menos (RDC 216 da Anvisa). No SensorFlow cada sensor tem a sua faixa.
const SF_ITENS = [
  { id: 'vacinas', chip: 'Vacinas', rot: 'VACINAS', visor: '2 a 8 °C', visorS: 'faixa de alerta', p4: 'Saiu de 2 a 8 °C? Alerta na hora', de: 'das vacinas', msg: 'vacinas (2 a 8 °C)' },
  { id: 'medicamentos', chip: 'Medicamentos', rot: 'MEDICAMENTOS', visor: '2 a 8 °C', visorS: 'faixa de alerta', p4: 'Saiu de 2 a 8 °C? Alerta na hora', de: 'dos medicamentos', msg: 'medicamentos termolábeis (2 a 8 °C)' },
  { id: 'resfriados', chip: 'Alimentos resfriados', rot: 'CÂMARA FRIA', visor: 'até 5 °C', visorS: 'faixa de alerta', p4: 'Passou de 5 °C? Alerta na hora', de: 'da câmara fria', msg: 'alimentos resfriados (até 5 °C)' },
  { id: 'congelados', chip: 'Congelados', rot: 'FREEZER', visor: '−18 °C', visorS: 'ou menos · faixa de alerta', p4: 'Passou de −18 °C? Alerta na hora', de: 'do freezer', msg: 'congelados (−18 °C ou menos)' },
  { id: 'carga', chip: 'Carga refrigerada', rot: 'BAÚ REFRIGERADO', visor: 'sua faixa', visorS: 'definida por sensor', p4: 'Saiu da faixa da carga? Alerta na hora', de: 'do baú', msg: 'carga refrigerada (transporte)' }
];
const at = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ICO = {
  raio: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg>',
  zap: '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.6-.1 1.2z"/></svg>',
  plug: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0V8zM12 17v5"/></svg>',
  termo: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 14.8V4a2 2 0 1 0-4 0v10.8a4 4 0 1 0 4 0z"/><path d="M12 11v6"/></svg>'
};
const I0 = SF_ITENS[0];

const HTML_SENSOR = '<div class="sfx" id="sfx" data-preco="' + SF_PRECO + '" data-wa="' + SF_WA + '">' +
  '<div class="sfx-top"><a class="sfx-brand" href="' + SF_SITE + '" target="_blank" rel="sponsored noopener"><span class="sf-logo" aria-hidden="true"></span><span><span class="sfx-name">Sensor<span>Flow</span></span><span class="sfx-tag">Monitoramento de temperatura para cadeia de frio</span></span></a>' +
  '<span class="sfx-live"><i aria-hidden="true"></i>Avisos do INMET ao vivo</span></div>' +
  '<div class="sfx-grid"><div class="sfx-l">' +
  '<p class="sfx-h">O temporal derruba a energia. <span>Quem avisa que a câmara fria esquentou?</span></p>' +
  '<div class="sfx-clima"><label class="sfx-uf"><span>Estado</span><select id="sfx-uf" aria-label="Estado"><option value="" data-c="">Brasil inteiro</option>' +
  UFS.map(([s, n, c]) => '<option value="' + s + '" data-c="' + c + '">' + n + '</option>').join('') + '</select></label>' +
  '<div class="sfx-num" aria-live="polite"><strong id="sfx-n">–</strong><span id="sfx-lbl">lendo os avisos do INMET…</span></div>' +
  '<div class="sfx-tipos" id="sfx-tipos"></div></div>' +
  '<span class="sfx-k" id="sfx-k1">O que você guarda no frio?</span>' +
  '<div class="sfx-chips" role="group" aria-labelledby="sfx-k1">' +
  SF_ITENS.map((x, i) => '<button type="button" class="sfx-chip" aria-pressed="' + (i === 0) + '" data-rot="' + at(x.rot) + '" data-visor="' + at(x.visor) + '" data-visor-s="' + at(x.visorS) + '" data-p4="' + at(x.p4) + '" data-de="' + at(x.de) + '" data-msg="' + at(x.msg) + '">' + x.chip + '</button>').join('') + '</div>' +
  '<span class="sfx-k" id="sfx-k2">Quantos pontos? <em>câmaras, freezers, geladeiras ou baús</em></span>' +
  '<div class="sfx-qtd"><div class="sfx-step" role="group" aria-labelledby="sfx-k2"><button type="button" data-d="-1" aria-label="Um ponto a menos">−</button><output id="sfx-q" aria-live="polite">3</output><button type="button" data-d="1" aria-label="Um ponto a mais">+</button></div>' +
  '<span class="sfx-preco"><b id="sfx-tot">R$ ' + (3 * SF_PRECO) + '/mês</b><span id="sfx-tot-s">3 pontos × R$ ' + SF_PRECO + '</span> · instalação e suporte inclusos · sem fidelidade</span></div>' +
  '</div>' +
  // o aparelho: o que o SensorFlow faz quando a energia cai (como no site deles; nenhuma leitura inventada)
  '<div class="sfx-dev"><div class="sfx-dev-top"><span id="sfx-rot">SENSOR · ' + I0.rot + '</span><span class="sfx-ok"><i aria-hidden="true"></i>VIGIANDO 24 H</span></div>' +
  '<div class="sfx-faixa"><strong id="sfx-visor">' + I0.visor + '</strong><span id="sfx-visor-s">' + I0.visorS + '</span></div>' +
  '<span class="sfx-se">Se o temporal derrubar a energia</span>' +
  '<ol class="sfx-passos" id="sfx-passos">' +
  '<li data-c="a"><span class="sfx-ico">' + ICO.raio + '</span><span><span class="sfx-p-t">A energia cai de madrugada</span><span class="sfx-p-s">e ninguém está olhando a câmara.</span></span></li>' +
  '<li data-c="z"><span class="sfx-ico">' + ICO.zap + '</span><span><span class="sfx-p-t">O sensor fica mudo e o WhatsApp toca</span><span class="sfx-bolha" id="sfx-bolha">SensorFlow: o sensor ' + I0.de + ' parou de responder.</span></span></li>' +
  '<li data-c="c"><span class="sfx-ico">' + ICO.plug + '</span><span><span class="sfx-p-t">A luz volta e ele diz a causa</span><span class="sfx-p-s">falta de energia ou queda da internet, no histórico.</span></span></li>' +
  '<li data-c="r"><span class="sfx-ico">' + ICO.termo + '</span><span><span class="sfx-p-t" id="sfx-p4">' + I0.p4 + '</span><span class="sfx-p-s">para quem cuida daquele ponto, com registro selado para a auditoria.</span></span></li>' +
  '</ol>' +
  '<div class="sfx-specs"><span><b>5 s</b> por leitura</span><span><b>8 h</b> sem internet</span><span><b>±0,5 °C</b> na sonda</span></div>' +
  '</div></div>' +
  '<div class="sfx-foot"><a class="sfx-cta" id="sfx-cta" data-ad="sensorflow.tech" href="https://wa.me/' + SF_WA + '" target="_blank" rel="sponsored noopener">' + ICO.zap.replace('width="16" height="16"', 'width="18" height="18"') + 'Falar com um especialista</a>' +
  '<a class="sfx-mais" href="' + SF_SITE.replace('utm_campaign=temporal-energia', 'utm_campaign=temporal-energia&amp;utm_content=simulador') + '#simulador" target="_blank" rel="sponsored noopener">Testar o simulador <span aria-hidden="true">→</span></a></div>' +
  '<p class="sfx-src" id="sfx-src">Avisos do INMET. Preço de lista do SensorFlow; volume e prazo entram na proposta. Publicidade.</p>' +
  '</div>';

// Speedlabor: o que consta no site deles (serviços e portfólio)
const SP_PRECISA = [['manutenção', 'Manutenção'], ['peças de reposição', 'Peças'], ['reagentes e insumos', 'Reagentes e insumos'], ['assessoria científica', 'Assessoria científica'], ['comprar um equipamento', 'Comprar equipamento']];
const SP_EQUIP = [['Mindray', ['BS 360e']], ['Vyttra', ['BM 200', 'BM 240 PRO', 'BM 300', 'BM 360 PRO', 'Hemacounter SL 5380']], ['Ortho', ['Vitros 250', 'Vitros 3600', 'Vitros 4600', 'Vitros 5600']]];
const SP_WA = '5531995638939';

const HTML_SPEED = '<div class="spx" id="spx">' +
  '<div class="spx-top"><a class="spx-brand" href="https://speedlabor.com.br/?utm_source=tempoechuva&amp;utm_medium=anuncio&amp;utm_campaign=chamado" target="_blank" rel="sponsored noopener"><img src="anuncio:speedlabor-logo.png" alt="" width="46" height="30"><span><span class="spx-name">SPEED<span>LABOR</span></span><span class="spx-tag">Manutenção e assessoria para laboratórios e hospitais</span></span></a>' +
  '<span class="spx-hora" id="spx-hora"><i aria-hidden="true"></i><span>Seg a sex, 8h às 18h</span></span></div>' +
  '<p class="spx-h">Equipamento do laboratório parado? <span>Monte o chamado em 2 toques.</span></p>' +
  '<div class="spx-grid"><div class="spx-passos">' +
  '<div class="spx-passo"><span class="spx-k">1. O que você precisa?</span><div class="spx-chips" role="group" aria-label="O que você precisa" id="spx-p">' +
  SP_PRECISA.map(([v, n], i) => '<button type="button" class="spx-chip" data-v="' + v + '" aria-pressed="' + (i === 0) + '">' + n + '</button>').join('') + '</div></div>' +
  '<div class="spx-passo"><span class="spx-k">2. Qual equipamento?</span><div class="spx-chips spx-eq" role="group" aria-label="Equipamento" id="spx-e">' +
  SP_EQUIP.map(([m, l]) => '<span class="spx-marca">' + m + '</span>' + l.map((e) => '<button type="button" class="spx-chip" data-v="' + m + ' ' + e + '" aria-pressed="false">' + e + '</button>').join('')).join('') +
  '<button type="button" class="spx-chip" data-v="" aria-pressed="true">Outro</button></div></div></div>' +
  '<div class="spx-zap"><span class="spx-k">Sua mensagem</span><div class="spx-bolha" id="spx-msg"></div>' +
  '<a class="spx-go" id="spx-go" href="https://wa.me/' + SP_WA + '" target="_blank" rel="sponsored noopener"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.1.1.6-.1 1.2z"/></svg>Enviar no WhatsApp</a>' +
  '<a class="spx-tel" href="tel:+553121272555" rel="sponsored noopener">ou ligue (31) 2127-2555</a></div></div>' +
  '<p class="spx-nota">Speedlabor Diagnósticos, Belo Horizonte. Mindray, Vyttra e Ortho: equipamentos do portfólio da Speedlabor. Publicidade.</p>' +
  '</div>';

const CSS = [
  // ---- SensorFlow: temporal x câmara fria (cores e letras do site deles) ----
  // fora dos controles, o clique no cartão abre o site do SensorFlow
  '.sfx{position:relative;max-width:980px;margin:0 auto;padding:20px 22px;border:1px solid #1E2A44;border-radius:22px;background:radial-gradient(55% 110% at 100% 0%,rgba(167,139,250,.26),transparent 60%),radial-gradient(50% 90% at 0% 100%,rgba(34,211,238,.17),transparent 62%),#090C11;color:#F1F5F9;overflow:hidden;cursor:pointer}',
  '.sfx-top{display:flex;align-items:center;justify-content:space-between;gap:10px 14px;flex-wrap:wrap}',
  '.sfx-brand{display:flex;align-items:center;gap:10px;color:inherit;text-decoration:none}.sfx-brand .sf-logo{width:42px;height:42px}',
  '.sfx-name{display:block;font-family:var(--display);font-stretch:108%;font-weight:800;font-size:21px;line-height:1;letter-spacing:-.01em}',
  '.sfx-name span,.sfx-h span,.sfx-faixa strong{background:linear-gradient(95deg,#67E8F9,#C4B5FD);-webkit-background-clip:text;background-clip:text;color:transparent}',
  '.sfx-tag{display:block;margin-top:4px;font-size:12px;color:#94A3B8}',
  '.sfx-live{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;background:rgba(34,211,238,.09);border:1px solid rgba(34,211,238,.2);color:#A5F3FC;font-size:12.5px;font-weight:700;letter-spacing:.02em}',
  '.sfx-live i{width:8px;height:8px;border-radius:50%;background:#22D3EE;animation:sfxPulse 1.8s infinite}',
  '@keyframes sfxPulse{0%{box-shadow:0 0 0 0 rgba(34,211,238,.55)}70%{box-shadow:0 0 0 9px rgba(34,211,238,0)}100%{box-shadow:0 0 0 0 rgba(34,211,238,0)}}',
  '.sfx-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:18px 26px;margin-top:16px;align-items:start}',
  '.sfx-h{margin:0;font-weight:800;font-size:22px;line-height:1.22;letter-spacing:-.015em}',
  '.sfx-clima{margin-top:14px;padding:14px;border-radius:16px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08)}',
  '.sfx-uf{display:flex;align-items:center;gap:10px;font-size:13px;color:#94A3B8;cursor:default}',
  '.sfx-uf select{height:38px;padding:0 34px 0 12px;border-radius:11px;border:1px solid #243049;background:#0C111B url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%278%27%3E%3Cpath d=%27M1 1l5 5 5-5%27 stroke=%27%2394A3B8%27 stroke-width=%271.8%27 fill=%27none%27/%3E%3C/svg%3E") no-repeat right 12px center;color:#F1F5F9;font:inherit;font-size:15px;font-weight:700;appearance:none;-webkit-appearance:none;cursor:pointer}',
  '.sfx-uf select:focus{outline:none;border-color:#22D3EE;box-shadow:0 0 0 3px rgba(34,211,238,.22)}',
  '.sfx-num{display:flex;align-items:center;gap:14px;margin-top:12px}',
  '.sfx-num strong{flex:none;font-size:48px;font-weight:900;letter-spacing:-.045em;line-height:.95;font-variant-numeric:tabular-nums}',
  '.sfx-num span{font-size:13.5px;line-height:1.38;color:#CBD5E1}',
  '.sfx-tipos{display:flex;flex-wrap:wrap;gap:6px}.sfx-tipos:not(:empty){margin-top:10px}',
  '.sfx-tipo{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;background:rgba(250,204,21,.12);color:#FDE68A;font-size:11.5px;font-weight:800}',
  '.sfx-tipo i{width:7px;height:7px;border-radius:2px;background:currentColor}',
  '.sfx-tipo.s7{background:rgba(251,146,60,.14);color:#FDBA74}.sfx-tipo.s8{background:rgba(248,113,113,.16);color:#FCA5A5}',
  '.sfx-k{display:block;margin:16px 0 8px;font-size:11.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#94A3B8}',
  '.sfx-k em{font-style:normal;font-weight:600;letter-spacing:0;text-transform:none;color:#64748B;margin-left:4px}',
  '.sfx-chips{display:flex;flex-wrap:wrap;gap:7px}',
  '.sfx-chip{height:34px;padding:0 13px;border-radius:999px;border:1px solid #243049;background:rgba(255,255,255,.03);color:#CBD5E1;font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:background .15s,border-color .15s,color .15s,transform .12s}',
  '.sfx-chip:hover{border-color:#3B4A6B;color:#fff}.sfx-chip:active{transform:scale(.96)}',
  '.sfx-chip[aria-pressed="true"]{background:linear-gradient(120deg,#22D3EE,#A78BFA);border-color:transparent;color:#061018}',
  '.sfx-qtd{display:flex;align-items:center;gap:12px 16px;flex-wrap:wrap}',
  '.sfx-step{flex:none;display:inline-flex;align-items:center;border:1px solid #243049;border-radius:12px;overflow:hidden;background:rgba(255,255,255,.03)}',
  '.sfx-step button{width:40px;height:40px;border:0;background:none;color:#E2E8F0;font:inherit;font-size:20px;font-weight:700;line-height:1;cursor:pointer}',
  '.sfx-step button:hover{background:rgba(255,255,255,.07)}.sfx-step button:disabled{opacity:.3;cursor:default;background:none}',
  '.sfx-step output{min-width:40px;text-align:center;font-weight:800;font-size:17px;font-variant-numeric:tabular-nums}',
  '.sfx-preco{font-size:12px;color:#94A3B8;line-height:1.4}',
  '.sfx-preco b{display:block;font-size:21px;color:#F1F5F9;font-weight:900;letter-spacing:-.02em;font-variant-numeric:tabular-nums}',
  // o aparelho
  '.sfx-dev{position:relative;padding:16px;border-radius:18px;background:linear-gradient(180deg,#0F1623,#0A0F18);border:1px solid #1F2A40;box-shadow:0 24px 50px -24px rgba(34,211,238,.35),inset 0 1px 0 rgba(255,255,255,.05)}',
  '.sfx-dev-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-family:ui-monospace,"Cascadia Mono","JetBrains Mono",Consolas,monospace;font-size:11.5px;letter-spacing:.06em;color:#94A3B8}',
  '.sfx-ok{display:inline-flex;align-items:center;gap:6px;color:#4ADE80;white-space:nowrap}.sfx-ok i{width:7px;height:7px;border-radius:50%;background:#4ADE80;box-shadow:0 0 8px #4ADE80}',
  '.sfx-faixa{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;margin-top:8px}',
  '.sfx-faixa strong{font-size:40px;font-weight:900;letter-spacing:-.04em;line-height:1.05;font-variant-numeric:tabular-nums}',
  '.sfx-faixa span{font-size:12px;color:#94A3B8}',
  '.sfx-se{display:block;margin:14px 0 4px;padding-top:12px;border-top:1px solid rgba(255,255,255,.07);font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#64748B}',
  '.sfx-passos{list-style:none;margin:0;padding:0}',
  '.sfx-passos li{position:relative;display:grid;grid-template-columns:30px minmax(0,1fr);gap:10px;padding:7px 0;opacity:.42;transition:opacity .4s}',
  '.sfx-passos li:not(:last-child)::after{content:"";position:absolute;left:14.5px;top:39px;bottom:-5px;width:1px;background:rgba(255,255,255,.1)}',
  '.sfx-passos li.on,.sfx-passos li.foi{opacity:1}',
  '.sfx-ico{display:grid;place-items:center;width:30px;height:30px;border-radius:10px;background:rgba(255,255,255,.06);color:#94A3B8;transition:background .4s,color .4s,box-shadow .4s}',
  '.sfx-passos li[data-c="a"].on .sfx-ico,.sfx-passos li[data-c="a"].foi .sfx-ico{background:rgba(251,191,36,.15);color:#FCD34D}',
  '.sfx-passos li[data-c="z"].on .sfx-ico,.sfx-passos li[data-c="z"].foi .sfx-ico{background:rgba(37,211,102,.15);color:#4ADE80}',
  '.sfx-passos li[data-c="c"].on .sfx-ico,.sfx-passos li[data-c="c"].foi .sfx-ico{background:rgba(34,211,238,.14);color:#67E8F9}',
  '.sfx-passos li[data-c="r"].on .sfx-ico,.sfx-passos li[data-c="r"].foi .sfx-ico{background:rgba(251,113,133,.15);color:#FDA4AF}',
  '.sfx-passos li.on .sfx-ico{box-shadow:0 0 0 4px rgba(255,255,255,.05),0 0 18px -2px currentColor}',
  '.sfx-p-t{display:block;font-size:13.5px;font-weight:800;color:#E2E8F0;line-height:1.3}',
  '.sfx-p-s{display:block;margin-top:2px;font-size:12px;color:#94A3B8;line-height:1.38}',
  '.sfx-bolha{display:inline-block;margin-top:6px;padding:7px 10px;border-radius:12px 12px 12px 4px;background:#1F5C4A;color:#EAF7F1;font-size:12.5px;line-height:1.35;transform-origin:0 100%;transition:transform .35s cubic-bezier(.2,.8,.2,1)}',
  '.sfx-passos li:not(.on):not(.foi) .sfx-bolha{transform:scale(.94)}',
  '.sfx-specs{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}',
  '.sfx-specs span{padding:4px 9px;border-radius:8px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);font-size:11.5px;color:#CBD5E1}.sfx-specs b{color:#67E8F9;font-weight:800}',
  // rodapé
  '.sfx-foot{display:flex;align-items:center;gap:10px 12px;flex-wrap:wrap;margin-top:18px}',
  '.sfx-cta{display:inline-flex;align-items:center;gap:9px;height:46px;padding:0 20px;border-radius:13px;background:linear-gradient(120deg,#22D3EE,#A78BFA);color:#061018;font-weight:800;font-size:14.5px;text-decoration:none;box-shadow:0 12px 30px -12px rgba(103,232,249,.7);transition:transform .15s,filter .15s}',
  '.sfx-cta:hover{transform:translateY(-1px);filter:brightness(1.06)}',
  '.sfx-mais{display:inline-flex;align-items:center;gap:6px;height:46px;padding:0 16px;border-radius:13px;border:1px solid #2A3654;color:#E2E8F0;font-weight:700;font-size:14px;text-decoration:none;transition:border-color .15s,color .15s}.sfx-mais:hover{border-color:#475569;color:#fff}',
  '.sfx-src{margin:12px 0 0;font-size:11.5px;color:#64748B;line-height:1.4}',
  '@media (max-width:820px){.sfx-grid{grid-template-columns:minmax(0,1fr)}}',
  '@media (max-width:520px){.sfx{padding:16px}.sfx-h{font-size:19px}.sfx-num strong{font-size:42px}.sfx-chips{flex-wrap:nowrap;overflow-x:auto;margin:0 -16px;padding:0 16px 4px;scrollbar-width:none}.sfx-chips::-webkit-scrollbar{display:none}.sfx-chip{flex:none}.sfx-faixa strong{font-size:34px}' +
    // no celular, mais curto: sem as linhas de apoio dos passos, preço ao lado da quantidade, simulador como link simples
    '.sfx-p-s,.sfx-k em{display:none}.sfx-passos li{padding:5px 0}.sfx-passos li:not(:last-child)::after{top:37px}.sfx-qtd{flex-wrap:nowrap}.sfx-preco{min-width:0}.sfx-preco b{font-size:19px}' +
    '.sfx-cta{width:100%;justify-content:center}.sfx-mais{width:100%;justify-content:center;height:auto;padding:6px 0;border:0}}',
  // ---- Speedlabor: chamado em 2 toques ----
  '.spx{max-width:980px;margin:0 auto;padding:20px 22px;border:1px solid #2A1F45;border-radius:22px;background:radial-gradient(60% 110% at 100% 0%,rgba(214,51,111,.3),transparent 58%),radial-gradient(55% 90% at 0% 100%,rgba(91,110,225,.26),transparent 60%),#0C0716;color:#F1E9F4}',
  '.spx-top{display:flex;align-items:center;justify-content:space-between;gap:10px 14px;flex-wrap:wrap}',
  '.spx-brand{display:flex;align-items:center;gap:10px;color:inherit;text-decoration:none}.spx-brand img{display:block;width:46px;height:auto}',
  '.spx-name{display:block;font-family:var(--display);font-stretch:108%;font-weight:800;font-size:21px;letter-spacing:.02em;line-height:1}.spx-name span{color:#D6336F}',
  '.spx-tag{display:block;margin-top:3px;font-size:12px;color:#B09FC0}',
  '.spx-hora{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.06);font-size:12.5px;font-weight:700;color:#D9CCE3}',
  '.spx-hora i{width:8px;height:8px;border-radius:50%;background:#8A7E96}.spx-hora.aberto i{background:#3DDC84;box-shadow:0 0 0 3px rgba(61,220,132,.22)}.spx-hora.aberto{color:#B8F5CF}',
  '.spx-h{margin:16px 0 0;font-weight:800;font-size:21px;line-height:1.25}.spx-h span{background:linear-gradient(100deg,#FF6FA3,#9DAAFF);-webkit-background-clip:text;background-clip:text;color:transparent}',
  '.spx-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px 24px;margin-top:14px;align-items:start}',
  '.spx-passo+.spx-passo{margin-top:14px}',
  '.spx-k{display:block;margin-bottom:8px;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#B09FC0}',
  '.spx-chips{display:flex;flex-wrap:wrap;gap:7px;align-items:center}',
  '.spx-marca{flex-basis:100%;margin-top:4px;font-size:11.5px;font-weight:700;color:#8A7E96}.spx-marca:first-child{margin-top:0}',
  '.spx-chip{height:34px;padding:0 13px;border-radius:999px;border:1px solid #3A2D57;background:rgba(255,255,255,.04);color:#E5DAEE;font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:background .15s,border-color .15s,transform .12s}',
  '.spx-chip:hover{border-color:#6B4E93}.spx-chip:active{transform:scale(.96)}',
  '.spx-chip[aria-pressed="true"]{background:linear-gradient(120deg,#D6336F,#5B6EE1);border-color:transparent;color:#fff}',
  '.spx-eq .spx-chip[data-v=""]{margin-top:4px}',
  '.spx-zap{padding:14px;border-radius:16px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.07)}',
  '.spx-bolha{position:relative;padding:11px 13px;border-radius:14px 14px 14px 4px;background:#1F5C4A;color:#EAF7F1;font-size:14px;line-height:1.45;min-height:64px;transition:background .2s}',
  '.spx-bolha.mudou{animation:spxPop .3s ease}',
  '@keyframes spxPop{0%{transform:scale(.98)}60%{transform:scale(1.01)}100%{transform:none}}',
  '.spx-go{display:flex;align-items:center;justify-content:center;gap:8px;height:46px;margin-top:12px;border-radius:13px;background:#25D366;color:#06170D;font-weight:800;font-size:14.5px;text-decoration:none;transition:transform .15s,filter .15s}.spx-go:hover{transform:translateY(-1px);filter:brightness(1.05)}',
  '.spx-tel{display:block;margin-top:8px;text-align:center;font-size:12.5px;color:#B09FC0;text-decoration:none}.spx-tel:hover{color:#fff}',
  '.spx-nota{margin:14px 0 0;font-size:11.5px;color:#7E7090;line-height:1.4}',
  '@media (max-width:820px){.spx-grid{grid-template-columns:minmax(0,1fr)}}',
  '@media (max-width:520px){.spx{padding:16px}.spx-h{font-size:18px}}',
  'body.calmo .sfx-live i,body.calmo .spx-bolha.mudou{animation:none}body.calmo .sfx-passos li,body.calmo .sfx-ico,body.calmo .sfx-bolha{transition:none}',
  '@media (prefers-reduced-motion:reduce){.sfx-live i,.spx-bolha.mudou{animation:none}.sfx-passos li,.sfx-ico,.sfx-bolha{transition:none}}'
].join('');

// roda na página (vira texto); sem dependências
function scriptInterativos() {
  // ---------- SensorFlow ----------
  var sf = document.getElementById('sfx');
  if (sf) (function () {
    function $(id) { return document.getElementById(id); }
    var sel = $('sfx-uf'), nEl = $('sfx-n'), lbl = $('sfx-lbl'), tipos = $('sfx-tipos'), src = $('sfx-src'), qEl = $('sfx-q'), tot = $('sfx-tot'), totS = $('sfx-tot-s'),
      cta = $('sfx-cta'), brand = sf.querySelector('.sfx-brand'), chips = sf.querySelectorAll('.sfx-chip'), passos = sf.querySelectorAll('#sfx-passos li'),
      menos = sf.querySelector('.sfx-step [data-d="-1"]'), mais = sf.querySelector('.sfx-step [data-d="1"]');
    var PRECO = +sf.getAttribute('data-preco') || 89, WA = sf.getAttribute('data-wa');
    var item = chips[0], q = 3, dados = null, falhou = false, mostrado = 0, anim = 0, escolheuUf = false;
    var UFC = {}; // código IBGE do estado -> sigla (das opções do seletor)
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].getAttribute('data-c')) UFC[sel.options[i].getAttribute('data-c')] = sel.options[i].value;
    var SEV = { 6: 'Perigo potencial', 7: 'Perigo', 8: 'Grande perigo' };
    function calmo() { return document.body.classList.contains('calmo') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    // "AAAA-MM-DD HH:MM" no horário de Brasília -> milissegundos
    function ms(s) { var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]) : NaN; }
    // municípios (código IBGE) em aviso do INMET que cita risco de corte de energia, por estado ('' = Brasil)
    function resumo(j) {
      var agora = Date.now(), r = { hoje: {}, prox: {}, at: Date.parse(j && j.coletadoEm) };
      function soma(lista, alvo, vale) {
        (lista || []).forEach(function (a) {
          if (!a || !/energia/i.test(a.riscos || '') || !vale(a)) return;
          var sev = +a.id_severidade || 6, tipo = String(a.descricao || '').trim(), ini = ms(a.inicio);
          String(a.geocodes || '').split(',').forEach(function (g) {
            g = g.trim(); var uf = /^\d{7}$/.test(g) && UFC[g.slice(0, 2)]; if (!uf) return;
            [uf, ''].forEach(function (k) {
              var o = alvo[k] || (alvo[k] = { mun: {}, n: 0, tipos: {}, ini: Infinity });
              if (!o.mun[g]) { o.mun[g] = 1; o.n++; }
              if (tipo && !(o.tipos[tipo] >= sev)) o.tipos[tipo] = sev;
              if (ini < o.ini) o.ini = ini;
            });
          });
        });
      }
      soma(j && j.hoje, r.hoje, function (a) { return !(ms(a.fim) < agora); });
      soma(j && j.futuro, r.prox, function (a) { var t = ms(a.inicio); return t > agora && t < agora + 3 * 864e5; });
      return r;
    }
    function conta(alvo) {
      cancelAnimationFrame(anim);
      // aba em segundo plano não anima (requestAnimationFrame parado): vai direto ao número
      var de = mostrado, t0 = performance.now(), dur = calmo() || document.hidden ? 0 : 700;
      (function f(t) {
        var k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
        mostrado = Math.round(de + (alvo - de) * e); nEl.textContent = mostrado.toLocaleString('pt-BR');
        if (k < 1) anim = requestAnimationFrame(f);
      })(t0);
    }
    function desenha() {
      if (falhou) { nEl.textContent = '–'; lbl.textContent = 'Não deu para ler os avisos do INMET agora.'; tipos.innerHTML = ''; return; }
      if (!dados) return;
      var uf = sel.value, h = dados.hoje[uf], p = dados.prox[uf], o = h || p;
      var mun = function (n) { return n === 1 ? 'município' : 'municípios'; };
      if (h) { conta(h.n); lbl.textContent = mun(h.n) + ' em aviso do INMET com risco de corte de energia hoje'; }
      else if (p) {
        var dia = ''; try { dia = new Date(p.ini).toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' }); } catch (e) { /* sem fuso */ }
        conta(p.n); lbl.textContent = mun(p.n) + ' em aviso do INMET com risco de corte de energia' + (dia ? ' a partir de ' + dia : ' nos próximos dias');
      } else { conta(0); lbl.textContent = 'municípios em aviso do INMET com risco de corte de energia agora. O próximo temporal não marca hora.'; }
      tipos.innerHTML = o ? Object.keys(o.tipos).sort(function (a, b) { return o.tipos[b] - o.tipos[a]; }).slice(0, 4).map(function (t) {
        return '<span class="sfx-tipo s' + o.tipos[t] + '"><i aria-hidden="true"></i>' + esc(t) + ' · ' + esc(SEV[o.tipos[t]] || '') + '</span>';
      }).join('') : '';
      var hr = isFinite(dados.at) ? new Date(dados.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '';
      src.textContent = 'Avisos do INMET' + (hr ? ', lidos às ' + hr : '') + '. Preço de lista do SensorFlow; volume e prazo entram na proposta. Publicidade.';
    }
    function mensagem() {
      var uf = sel.value ? sel.options[sel.selectedIndex].text : '';
      var t = 'Olá! Vim pelo Tempo e Chuva. Quero monitorar ' + q + (q === 1 ? ' ponto' : ' pontos') + ' de ' + item.getAttribute('data-msg') + ' com o SensorFlow.' + (uf ? ' Estado: ' + uf + '.' : '');
      cta.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(t);
    }
    function poeItem(b) {
      item = b;
      for (var j = 0; j < chips.length; j++) chips[j].setAttribute('aria-pressed', chips[j] === b ? 'true' : 'false');
      $('sfx-rot').textContent = 'SENSOR · ' + b.getAttribute('data-rot');
      $('sfx-visor').textContent = b.getAttribute('data-visor');
      $('sfx-visor-s').textContent = b.getAttribute('data-visor-s');
      $('sfx-p4').textContent = b.getAttribute('data-p4');
      $('sfx-bolha').textContent = 'SensorFlow: o sensor ' + b.getAttribute('data-de') + ' parou de responder.';
      mensagem();
    }
    function poeQ(n) {
      q = Math.max(1, Math.min(99, n)); qEl.textContent = q;
      tot.textContent = 'R$ ' + (q * PRECO).toLocaleString('pt-BR') + '/mês';
      totS.textContent = q + (q === 1 ? ' ponto' : ' pontos') + ' × R$ ' + PRECO;
      menos.disabled = q <= 1; mais.disabled = q >= 99;
      mensagem();
    }
    for (var c = 0; c < chips.length; c++) chips[c].addEventListener('click', function () { poeItem(this); });
    menos.addEventListener('click', function () { poeQ(q - 1); });
    mais.addEventListener('click', function () { poeQ(q + 1); });
    sel.addEventListener('change', function () { escolheuUf = true; try { localStorage.setItem('sfx-uf', sel.value); } catch (e) { /* sem armazenamento */ } desenha(); mensagem(); });
    // fora dos controles, qualquer clique no cartão abre o site do SensorFlow (pela marca, para contar como clique no anúncio)
    var ultIr = 0;
    sf.addEventListener('click', function (ev) {
      var t = ev.target; if (!t || !t.closest || t.closest('a[href],button,select,label,output')) return;
      var agora = Date.now(); if (agora - ultIr < 800) return; ultIr = agora;
      brand.click();
    });
    // estado: o que a pessoa escolheu aqui antes; senão o do lugar marcado no mapa ("Cidade - UF"); senão o estado aberto no mapa
    function valeUf(s) { for (var j = 0; j < sel.options.length; j++) if (sel.options[j].value === s) return true; return false; }
    function ufDoLugar(l) { var m = l && /\b-\s*([A-Z]{2})$/.exec(String(l.nome || '')); return m && valeUf(m[1]) ? m[1] : ''; }
    (function () {
      var s = null;
      try { s = localStorage.getItem('sfx-uf'); } catch (e) { /* sem armazenamento */ }
      if (s !== null && valeUf(s)) { escolheuUf = true; sel.value = s; return; }
      try { s = ufDoLugar(JSON.parse(localStorage.getItem('tec-lugar') || 'null')); } catch (e) { s = ''; }
      if (!s) try { s = localStorage.getItem('tec-estado') || ''; } catch (e) { s = ''; }
      sel.value = valeUf(s) ? s : '';
    })();
    // lugar escolhido no mapa depois: o anúncio acompanha, se a pessoa não escolheu o estado aqui
    window.addEventListener('tec-lugar', function (e) { var s = ufDoLugar(e.detail); if (!escolheuUf && s && s !== sel.value) { sel.value = s; desenha(); mensagem(); } });
    // passos do aparelho: um acende de cada vez enquanto o anúncio está na tela
    var k = 0, tPasso = 0;
    function passo() {
      for (var j = 0; j < passos.length; j++) passos[j].className = j < k ? 'foi' : j === k ? 'on' : '';
      k = (k + 1) % (passos.length + 2);
    }
    function liga(v) {
      clearInterval(tPasso);
      if (calmo()) { for (var j = 0; j < passos.length; j++) passos[j].className = 'foi'; return; }
      if (v) { passo(); tPasso = setInterval(passo, 1900); }
    }
    poeItem(chips[0]); poeQ(3);
    // só lê os avisos quando o anúncio chega perto da tela (o arquivo já está no cache: a página usa o mesmo)
    var foi = false;
    function carrega() {
      if (foi) return; foi = true;
      fetch('data/avisos/atual.json', { headers: { accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (j) { dados = resumo(j); desenha(); }, function () { falhou = true; desenha(); });
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { if (es[0].isIntersecting) carrega(); }, { rootMargin: '300px' }).observe(sf);
      new IntersectionObserver(function (es) { liga(es[0].isIntersecting); }, { threshold: 0.2 }).observe(sf);
    } else { carrega(); liga(true); }
  })();

  // ---------- Speedlabor ----------
  var sp = document.getElementById('spx');
  if (sp) (function () {
    var msg = document.getElementById('spx-msg'), go = document.getElementById('spx-go'), hora = document.getElementById('spx-hora');
    function marcado(id) { var b = document.querySelector('#' + id + ' [aria-pressed="true"]'); return b ? b.getAttribute('data-v') : ''; }
    function monta() {
      var p = marcado('spx-p'), e = marcado('spx-e');
      var t = 'Olá, Speedlabor! Vim pelo Tempo e Chuva. Preciso de ' + p + (e ? ' para o ' + e : (p === 'comprar um equipamento' ? ' para o laboratório' : ' para um equipamento do laboratório')) + '.';
      if (p === 'comprar um equipamento') t = 'Olá, Speedlabor! Vim pelo Tempo e Chuva. Quero ' + p + (e ? ': ' + e : ' para o laboratório') + '.';
      msg.textContent = t; msg.classList.remove('mudou'); void msg.offsetWidth; msg.classList.add('mudou');
      go.href = 'https://wa.me/5531995638939?text=' + encodeURIComponent(t);
    }
    ['spx-p', 'spx-e'].forEach(function (id) {
      document.getElementById(id).addEventListener('click', function (ev) {
        var b = ev.target.closest && ev.target.closest('.spx-chip'); if (!b) return;
        this.querySelectorAll('.spx-chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        monta();
      });
    });
    // atendimento: segunda a sexta, 8h às 18h (horário de Brasília)
    function relogio() {
      try {
        var f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(new Date()), d = '', h = 0;
        f.forEach(function (x) { if (x.type === 'weekday') d = x.value; if (x.type === 'hour') h = +x.value % 24; });
        var util = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(d) >= 0, aberto = util && h >= 8 && h < 18;
        hora.classList.toggle('aberto', aberto);
        hora.lastChild.textContent = aberto ? 'Atendendo agora, até as 18h' : (util && h < 8 ? 'Abre hoje às 8h' : 'Fechado agora · seg a sex, 8h às 18h');
      } catch (e) { /* navegador sem fuso: fica o texto fixo */ }
    }
    monta(); relogio(); setInterval(relogio, 60000);
  })();
}
const SCRIPT = '(function(){var f=' + scriptInterativos.toString() + ';if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){setTimeout(f,0)});else setTimeout(f,0)})();';

module.exports = { CSS, HTML_SENSOR, HTML_SPEED, SCRIPT };
