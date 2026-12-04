// Anúncios interativos da página inicial.
//
// Preggos, "Radar de licitações" (acima do globo do tempo): a pessoa escolhe o estado e o ramo e vê quantos pregões
// eletrônicos estão com proposta aberta agora e os 3 que fecham primeiro. Dados públicos do PNCP, lidos pelo servidor
// (server/licitacoes.js). O estado vem do lugar escolhido no mapa ou, se não houver, do IP (no servidor).
//
// Speedlabor, "Chamado em 2 toques": a pessoa escolhe o que precisa e o equipamento (lista do portfólio publicado no
// site da Speedlabor) e o anúncio monta a mensagem pronta para o WhatsApp da empresa. Mostra se o atendimento está
// aberto agora (segunda a sexta, 8h às 18h, horário de Brasília, como no site deles).
//
// Os links são rel="sponsored": a central já conta vistas e cliques desses anúncios (server/visitas.js).

const LOGO_PG = '<svg width="34" height="34" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="92" fill="#ffffff"></rect><path fill="#000000" d="M108 72h164c83 0 137 49 137 126S355 324 272 324h-58v116H108V72zm106 91v70h59c28 0 43-12 43-35s-15-35-43-35h-59z"></path><path fill="#ffffff" d="M156 177h89l-28-27 22-22 66 66-66 66-22-22 28-27h-89z"></path></svg>';
const UFS = [['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'], ['BA', 'Bahia'], ['CE', 'Ceará'], ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'], ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MT', 'Mato Grosso'], ['MS', 'Mato Grosso do Sul'], ['MG', 'Minas Gerais'], ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'], ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'], ['RS', 'Rio Grande do Sul'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'], ['SP', 'São Paulo'], ['SE', 'Sergipe'], ['TO', 'Tocantins']];
const RAMOS = require('./licitacoes').RAMOS;
const PG_LINK = 'https://preggos.com.br/?utm_source=tempoechuva&amp;utm_medium=anuncio&amp;utm_campaign=radar-licitacoes';

const HTML_PREGGOS = '<div class="pgr" id="pgr">' +
  '<div class="pgr-top"><a class="pgr-brand" href="' + PG_LINK + '" target="_blank" rel="sponsored noopener">' + LOGO_PG + '<span>Preggos</span></a>' +
  '<span class="pgr-live"><i aria-hidden="true"></i>Radar de licitações ao vivo</span></div>' +
  '<div class="pgr-grid">' +
  '<div class="pgr-ctrl"><p class="pgr-q">Quanto o governo está comprando <span>agora</span> no seu estado?</p>' +
  '<label class="pgr-uf"><span>Estado</span><select id="pgr-uf" aria-label="Estado">' + UFS.map(([s, n]) => '<option value="' + s + '"' + (s === 'MG' ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
  '<div class="pgr-chips" role="group" aria-label="Ramo da empresa"><button type="button" class="pgr-chip" data-r="" aria-pressed="true">Tudo</button>' +
  RAMOS.map((r) => '<button type="button" class="pgr-chip" data-r="' + r.id + '" aria-pressed="false">' + r.nome + '</button>').join('') + '</div></div>' +
  '<div class="pgr-out"><div class="pgr-radar" aria-hidden="true"><span class="pgr-sweep"></span><span class="pgr-ring"></span><span class="pgr-ring pgr-ring2"></span><span id="pgr-blips"></span></div>' +
  '<div class="pgr-num" aria-live="polite"><strong id="pgr-n">–</strong><span id="pgr-lbl">pregões eletrônicos abertos</span></div></div>' +
  '</div>' +
  '<ol class="pgr-list" id="pgr-list"></ol>' +
  '<div class="pgr-foot"><a class="pgr-cta" id="pgr-cta" href="' + PG_LINK + '" target="_blank" rel="sponsored noopener">Receber essas licitações no WhatsApp <span aria-hidden="true">→</span></a>' +
  '<span class="pgr-src" id="pgr-src">Dados públicos do PNCP. Publicidade do Preggos.</span></div>' +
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
  // ---- Preggos: radar de licitações ----
  // o cartão inteiro é um link para o Preggos: o seletor de estado não abre a lista, o clique vai para o site
  '.pgr{cursor:pointer}.pgr-uf select,.pgr-chip{cursor:pointer}.pgr-uf select{pointer-events:none}',
  '.pgr{max-width:980px;margin:0 auto;padding:20px 22px;border:1px solid #232329;border-radius:22px;background:radial-gradient(60% 120% at 100% 0%,rgba(43,99,255,.32),transparent 60%),radial-gradient(50% 90% at 0% 100%,rgba(43,99,255,.12),transparent 60%),#070708;color:#F2F3F5;overflow:hidden}',
  '.pgr-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
  '.pgr-brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px;color:#F2F3F5;text-decoration:none}',
  '.pgr-live{display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;background:rgba(43,99,255,.14);color:#AFC4FF;font-size:12.5px;font-weight:700;letter-spacing:.02em}',
  '.pgr-live i{width:8px;height:8px;border-radius:50%;background:#3DDC84;box-shadow:0 0 0 0 rgba(61,220,132,.6);animation:pgrPulse 1.8s infinite}',
  '@keyframes pgrPulse{0%{box-shadow:0 0 0 0 rgba(61,220,132,.55)}70%{box-shadow:0 0 0 9px rgba(61,220,132,0)}100%{box-shadow:0 0 0 0 rgba(61,220,132,0)}}',
  '.pgr-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:18px 26px;align-items:center;margin-top:16px}',
  '.pgr-q{margin:0 0 12px;font-weight:800;font-size:21px;line-height:1.25;letter-spacing:-.01em}.pgr-q span{color:#8AABFF}',
  '.pgr-uf{display:flex;align-items:center;gap:10px;margin-bottom:12px;font-size:13px;color:#9A9CA6}',
  '.pgr-uf select{height:40px;padding:0 34px 0 12px;border-radius:11px;border:1px solid #2C2C35;background:#0E0E12 url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%278%27%3E%3Cpath d=%27M1 1l5 5 5-5%27 stroke=%27%239A9CA6%27 stroke-width=%271.8%27 fill=%27none%27/%3E%3C/svg%3E") no-repeat right 12px center;color:#F2F3F5;font:inherit;font-size:15px;font-weight:700;appearance:none;-webkit-appearance:none;cursor:pointer}',
  '.pgr-uf select:focus{outline:none;border-color:#2B63FF;box-shadow:0 0 0 3px rgba(43,99,255,.25)}',
  '.pgr-chips{display:flex;flex-wrap:wrap;gap:7px}',
  '.pgr-chip{height:34px;padding:0 13px;border-radius:999px;border:1px solid #2C2C35;background:#0E0E12;color:#C9CBD3;font:inherit;font-size:13px;font-weight:700;cursor:pointer;transition:background .15s,border-color .15s,color .15s,transform .12s}',
  '.pgr-chip:hover{border-color:#4A4A55;color:#fff}.pgr-chip:active{transform:scale(.96)}',
  '.pgr-chip[aria-pressed="true"]{background:#2B63FF;border-color:#2B63FF;color:#fff}',
  '.pgr-out{display:flex;align-items:center;gap:18px}',
  '.pgr-radar{position:relative;flex:none;width:118px;height:118px;border-radius:50%;background:radial-gradient(circle,rgba(43,99,255,.18),rgba(43,99,255,.04) 70%);border:1px solid rgba(138,171,255,.35);overflow:hidden}',
  '.pgr-ring{position:absolute;inset:22%;border-radius:50%;border:1px solid rgba(138,171,255,.22)}.pgr-ring2{inset:42%}',
  '.pgr-sweep{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 0deg,rgba(43,99,255,0) 0deg,rgba(43,99,255,0) 280deg,rgba(138,171,255,.55) 360deg);animation:pgrGira 2.6s linear infinite}',
  '@keyframes pgrGira{to{transform:rotate(360deg)}}',
  '.pgr-blip{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:#8AABFF;box-shadow:0 0 10px #8AABFF;animation:pgrBlip 2.6s infinite}',
  '@keyframes pgrBlip{0%,100%{opacity:.35}50%{opacity:1}}',
  '.pgr-num strong{display:block;font-size:52px;font-weight:900;letter-spacing:-.045em;line-height:1;font-variant-numeric:tabular-nums}',
  '.pgr-num span{display:block;margin-top:6px;font-size:13.5px;line-height:1.35;color:#C9CBD3;max-width:24ch}',
  '.pgr-list{list-style:none;margin:16px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}',
  '.pgr-list li{min-width:0;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);animation:pgrIn .4s cubic-bezier(.2,.8,.2,1) both}',
  '.pgr-list li:nth-child(2){animation-delay:.06s}.pgr-list li:nth-child(3){animation-delay:.12s}',
  '@keyframes pgrIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
  '.pgr-pz{display:inline-block;padding:2px 8px;border-radius:999px;background:rgba(255,184,0,.14);color:#FFC94D;font-size:11.5px;font-weight:800;letter-spacing:.02em}',
  '.pgr-pz.hoje{background:rgba(229,72,77,.16);color:#FF8A8F}',
  '.pgr-o{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin-top:7px;font-size:13.5px;line-height:1.4;color:#E6E7EC}',
  '.pgr-m{display:block;margin-top:6px;font-size:12px;color:#8C8F9A}',
  '.pgr-vazio{grid-column:1/-1;padding:14px;border-radius:14px;background:rgba(255,255,255,.04);font-size:14px;color:#C9CBD3}',
  '.pgr-foot{display:flex;align-items:center;justify-content:space-between;gap:12px 18px;flex-wrap:wrap;margin-top:16px}',
  '.pgr-cta{display:inline-flex;align-items:center;gap:8px;height:46px;padding:0 20px;border-radius:13px;background:#fff;color:#000;font-weight:800;font-size:14.5px;text-decoration:none;transition:transform .15s}.pgr-cta:hover{transform:translateY(-1px)}',
  '.pgr-src{font-size:11.5px;color:#5E606B;line-height:1.4}',
  '@media (max-width:820px){.pgr-grid{grid-template-columns:minmax(0,1fr)}.pgr-list{grid-template-columns:minmax(0,1fr)}.pgr-list li:nth-child(n+3){display:none}}',
  '@media (max-width:520px){.pgr{padding:16px}.pgr-q{font-size:18px}.pgr-radar{width:92px;height:92px}.pgr-num strong{font-size:44px}.pgr-chips{flex-wrap:nowrap;overflow-x:auto;margin:0 -16px;padding:0 16px 4px;scrollbar-width:none}.pgr-chips::-webkit-scrollbar{display:none}.pgr-chip{flex:none}.pgr-cta{width:100%;justify-content:center}}',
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
  'body.calmo .pgr-sweep,body.calmo .pgr-blip,body.calmo .pgr-live i,body.calmo .pgr-list li,body.calmo .spx-bolha.mudou{animation:none}',
  '@media (prefers-reduced-motion:reduce){.pgr-sweep,.pgr-blip,.pgr-live i,.pgr-list li,.spx-bolha.mudou{animation:none}}'
].join('');

// roda na página (vira texto); sem dependências
function scriptInterativos() {
  // ---------- Preggos ----------
  var pg = document.getElementById('pgr');
  if (pg) (function () {
    var sel = document.getElementById('pgr-uf'), nEl = document.getElementById('pgr-n'), lbl = document.getElementById('pgr-lbl'), lista = document.getElementById('pgr-list'),
      blips = document.getElementById('pgr-blips'), src = document.getElementById('pgr-src'), chips = pg.querySelectorAll('.pgr-chip');
    var ramo = '', dados = null, pedido = 0, mostrado = 0, anim = 0, tEspera = 0;
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function prazo(iso) {
      var t = Date.parse(iso), d = Math.floor((t - Date.now()) / 86400000);
      if (!isFinite(t)) return '';
      if (t - Date.now() < 86400000) { var h = Math.max(1, Math.round((t - Date.now()) / 3600000)); return 'fecha em ' + h + ' h'; }
      return d === 1 ? 'fecha amanhã' : 'fecha em ' + d + ' dias';
    }
    function reais(v) {
      if (!v) return '';
      if (v >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
      if (v >= 1e3) return 'R$ ' + Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil';
      return 'R$ ' + Math.round(v).toLocaleString('pt-BR');
    }
    function conta(alvo) {
      cancelAnimationFrame(anim);
      var de = mostrado, t0 = performance.now(), dur = document.body.classList.contains('calmo') ? 0 : 700;
      (function q(t) {
        var k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
        mostrado = Math.round(de + (alvo - de) * e); nEl.textContent = mostrado.toLocaleString('pt-BR');
        if (k < 1) anim = requestAnimationFrame(q);
      })(t0);
    }
    function nomeRamo() { for (var i = 0; i < chips.length; i++) if (chips[i].getAttribute('data-r') === ramo) return chips[i].textContent; return ''; }
    function desenha() {
      if (!dados) return;
      if (!dados.pronto) {
        nEl.textContent = '…'; lbl.textContent = 'lendo os pregões de ' + dados.nome + ' no PNCP';
        lista.innerHTML = '<li class="pgr-vazio">O radar está lendo as licitações de ' + esc(dados.nome) + ' agora. Volte em alguns minutos.</li>';
        clearTimeout(tEspera); tEspera = setTimeout(function () { carrega(dados.uf); }, 60000);
        return;
      }
      var r = ramo ? dados.ramos[ramo] : { n: dados.total, top: dados.top };
      conta(r.n);
      lbl.textContent = (r.n === 1 ? 'pregão eletrônico aberto' : 'pregões eletrônicos abertos') + (ramo ? ' de ' + nomeRamo().toLowerCase() : '') + ' em ' + dados.nome;
      // pontos no radar: um por licitação mostrada (posição fixa a partir do texto)
      var b = '';
      r.top.forEach(function (x, i) { var h = 0; for (var j = 0; j < x.o.length; j++) h = (h * 31 + x.o.charCodeAt(j)) | 0; var a = (Math.abs(h) % 360) * Math.PI / 180, d = 18 + (Math.abs(h >> 8) % 26) + i * 4; b += '<span class="pgr-blip" style="left:' + (50 + Math.cos(a) * d).toFixed(1) + '%;top:' + (50 + Math.sin(a) * d).toFixed(1) + '%;animation-delay:' + (i * 0.7) + 's"></span>'; });
      blips.innerHTML = b;
      lista.innerHTML = r.top.length ? r.top.map(function (x) {
        var p = prazo(x.f), m = [x.m, reais(x.v)].filter(Boolean).join(' · ');
        return '<li><span class="pgr-pz' + (/ h$/.test(p) ? ' hoje' : '') + '">' + esc(p) + '</span><span class="pgr-o">' + esc(x.o) + '</span>' + (m ? '<span class="pgr-m">' + esc(m) + '</span>' : '') + '</li>';
      }).join('') : '<li class="pgr-vazio">Nenhum pregão aberto nesse ramo em ' + esc(dados.nome) + ' agora. O Preggos avisa no WhatsApp assim que abrir um.</li>';
      var hr = new Date(dados.at);
      src.textContent = 'Dados públicos do PNCP, lidos às ' + hr.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) + '. Publicidade do Preggos.';
    }
    function carrega(uf) {
      var n = ++pedido;
      fetch('/api/preggos/licitacoes' + (uf ? '/' + uf : ''), { headers: { accept: 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (n !== pedido || !d) return; dados = d; if (sel.value !== d.uf) sel.value = d.uf; desenha(); }, function () { /* sem conexão: fica como está */ });
    }
    // qualquer clique no cartão abre o Preggos (pelo botão principal, para contar como clique no anúncio)
    var cta = document.getElementById('pgr-cta'), ultIr = 0;
    pg.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (a && pg.contains(a)) return; // logo e botão já são links do Preggos
      ev.preventDefault(); ev.stopPropagation();
      var agora = Date.now(); if (agora - ultIr < 800) return; ultIr = agora;
      try { var u = new URL(cta.href); u.searchParams.set('utm_content', (sel.value || '') + (ramo ? '-' + ramo : '')); cta.href = u.toString(); } catch (e) { /* fica o link original */ }
      cta.click();
    }, true);
    for (var i = 0; i < chips.length; i++) chips[i].addEventListener('click', function () {
      ramo = this.getAttribute('data-r');
      for (var j = 0; j < chips.length; j++) chips[j].setAttribute('aria-pressed', chips[j] === this ? 'true' : 'false');
      desenha();
    });
    sel.addEventListener('change', function () { try { localStorage.setItem('pgr-uf', sel.value); } catch (e) { /* sem armazenamento */ } carrega(sel.value); });
    // estado: o que a pessoa escolheu aqui antes; senão o do lugar marcado no mapa ("Cidade - UF"); senão o servidor acha pelo IP
    function ufInicial() {
      try { var s = localStorage.getItem('pgr-uf'); if (s) return s; } catch (e) { /* sem armazenamento */ }
      try { var l = JSON.parse(localStorage.getItem('tec-lugar') || 'null'), m = l && /\b-\s*([A-Z]{2})$/.exec(String(l.nome || '')); if (m) return m[1]; } catch (e) { /* sem lugar */ }
      return '';
    }
    // só lê quando o anúncio chega perto da tela
    var foi = false;
    function vai() { if (foi) return; foi = true; carrega(ufInicial()); }
    if ('IntersectionObserver' in window) { var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); vai(); } }, { rootMargin: '300px' }); io.observe(pg); } else vai();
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

module.exports = { CSS, HTML_PREGGOS, HTML_SPEED, SCRIPT };
