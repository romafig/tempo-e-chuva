# Tempo e Chuva

Mapa do Brasil com os avisos de chuva do INMET por município. Zoom do país inteiro até a divisa de cada cidade, passar o mouse mostra os dados, clicar abre o detalhe. Visual preto e branco, com amarelo, laranja e vermelho só nos níveis de aviso.

A ideia de negócio: **sem alerta no celular** (o governo já faz isso). O ganho vem de visualização e de "ao vivo", com anúncios.

## Como abrir

Dê duplo clique em `tempo-e-chuva.html`. É um arquivo único, com o mapa e os dados dentro. Não precisa de servidor nem de internet (sem internet, a página só troca a fonte).

## O que tem na pasta

| Caminho | O que é |
|---|---|
| `tempo-e-chuva.html` | Viewer pronto, gerado por `src/build.py` |
| `src/markup.html` | Layout da página (template com `{{campos}}`, `sc-for` e `sc-if`) |
| `src/comp.js` | Toda a lógica: leitura dos dados, mapa em canvas, zoom, hover, busca, painéis |
| `src/build.py` | Gera o `tempo-e-chuva.html` a partir de `markup.html`, `comp.js` e os dados |
| `src/test-logica.js` | Teste rápido da parte de dados no Node (clique, busca, painéis) |
| `data/brasil-municipios.topojson` | Divisas dos 5.564 municípios e dos 27 estados (1,8 MB) |
| `data/zonas/` | Bairros e zonas do IBGE (Censo 2022), um arquivo por município (2.590 arquivos, 12 MB), gerados por `src/prep-zonas.js` |
| `src/prep-zonas.js` | Refaz `data/zonas/` a partir das malhas do IBGE (ver "Como reconstruir") |
| `tempo-e-chuva-leve.html` | Versão para hospedar (2,7 MB): baixa `data/zonas/CODIGO.json` só quando o zoom chega na cidade. Gerada com `node src/build.js --sem-zonas` |
| `canvas/Main.dc.html` | A mesma página no formato do canvas do Claude (claude.ai) |

## Como reconstruir

```
node src/build.js              # tempo-e-chuva.html completo, abre com duplo clique (~15 MB)
node src/build.js --sem-zonas  # tempo-e-chuva-leve.html, para um site que sirva também a pasta data/zonas
```

Para refazer os bairros e zonas (por exemplo, quando o IBGE publicar malhas novas), baixe e descompacte os três shapefiles do IBGE listados no começo de `src/prep-zonas.js` e rode:

```
node src/prep-zonas.js --bairros BR_bairros_CD2022.shp --subdistritos BR_subdistritos_CD2022.shp --distritos BR_distritos_CD2022.shp
```

Gera de novo o `tempo-e-chuva.html`. Para testar só a lógica de dados: `node src/test-logica.js`.

Se mexer no layout, mexa em `src/markup.html`. O `build.js` encontra as áreas que se atualizam por **texto-âncora** (lista `R` no começo do script). O `build.py` antigo achava as áreas por número de linha e não acompanha o markup atual: não use.

## Site com coletor (atualização de minuto em minuto)

Para publicar como site e guardar o histórico dos avisos:

```
node src/build.js --sem-zonas
node server/servidor.js --coletor
```

| Peça | O que faz |
|---|---|
| `server/coletor.js` | Busca os avisos do INMET (e os alertas e pluviômetros do CEMADEN) de minuto em minuto (`--min N` muda) e grava em `data/avisos/`: `atual.json` (última resposta), `historico.json` (avisos dos últimos 7 dias, inclusive os que já acabaram, um por aviso) e `snapshots/AAAA-MM-DD/HHMM.json.gz` (cópia só quando a resposta do INMET muda; a dos pluviômetros, no máximo a cada 10 min; apagadas depois de 7 dias). Cada coleta leva 2 a 4 s. Os rios da ANA demoram até 8 min, então rodam num processo separado a cada 30 min (`ANA_INTERVALO`), com trava para não rodar duas vezes. O `coletor.log` é aparado quando passa de 5 MB. Também roda sozinho: `node server/coletor.js --uma-vez` serve para o Agendador de Tarefas do Windows ou o cron |
| `server/coletor-oculto.vbs` | Roda o coletor uma vez sem abrir janela; é o que a tarefa agendada chama |
| `server/ana.js` | Busca níveis de rio da ANA para o coletor, com prioridade e limite de tempo |
| `server/servidor.js` | Serve o mapa (página leve), as páginas por lugar, `data/zonas/`, os arquivos de avisos, o service worker e a API de notificações (porta 8080 ou `PORT`). Com `--coletor`, roda o coletor junto |
| `server/lugares.js` | Lê municípios, bairros/zonas e avisos no servidor, com as mesmas regras do mapa |
| `server/paginas.js` | Monta as páginas por estado, cidade e bairro, o `sitemap.xml` e o `robots.txt` |
| `server/push.js` | Notificações push: chaves VAPID, inscrições e envio depois de cada coleta, sem dependências |
| `server/web/` | `sw.js` (service worker), `manifest.webmanifest` e `icone.svg` |
| `server/test-servidor.js` | Testes do servidor: `node server/test-servidor.js` |
| A página no site | Atualiza a cada minuto (`?atualizar=N` muda). Lê a coleta do servidor (`atual.json`, que a CDN entrega), para que milhares de visitantes num temporal não batam todos no INMET. Se a coleta tiver mais de 3 min, busca direto no INMET; se o INMET também falhar, mostra a coleta antiga e avisa que está desatualizada. Os pluviômetros do CEMADEN são buscados a cada 5 min (eles atualizam a cada ~10 min). Com o `historico.json`, a linha do tempo volta até 24 h, mas nunca antes da primeira coleta (antes dela o histórico pode estar incompleto) |

Variáveis: `COLETOR_MIN`, `COLETOR_DIAS` (dias de histórico), `COLETOR_DIR` (pasta de saída), `PORT`, `SITE_URL` (endereço público, ex.: `https://tempoechuva.com.br`; usado nos links, no canonical e no sitemap), `PUSH_CONTATO` (`mailto:` ou `https:` do responsável, pedido pelos serviços de push), `PUSH_NIVEL` (nível mínimo para notificar, padrão 2 = Perigo).

### Páginas por cidade e bairro (Google)

| Endereço | Conteúdo |
|---|---|
| `/chuva` | Estados, com quantos municípios têm aviso |
| `/chuva/sp` | Cidades do estado, separadas por nível de aviso, e a lista completa |
| `/chuva/sp/campinas` | "Vai chover em Campinas hoje?": nível, avisos com riscos e o que fazer, próximos avisos, previsão do INMET, bairros com a cor do aviso, cidades vizinhas com aviso |
| `/chuva/sp/campinas/cambui` | O mesmo para o bairro (ou zona/distrito), com o aviso valendo só quando a área do INMET cobre o bairro |
| `/c/CODIGO`, `/b/CODIGO` | Links curtos (WhatsApp, notificação), redirecionam para a página |
| `/sitemap.xml`, `/robots.txt` | Cerca de 28.400 endereços (abaixo do limite de 50.000 do Google) |

As páginas são HTML pronto (o Google lê sem rodar JavaScript), com título, descrição, canonical, Open Graph e dados estruturados (BreadcrumbList). Os avisos vêm do último `atual.json` do coletor; a previsão é buscada no INMET na hora e guardada por 1 h. Depois de publicar, cadastre o site e o `sitemap.xml` no Google Search Console.

### Velocidade no pico (CDN e cache)

Toda resposta pública sai com `Cache-Control` pensado para CDN, ETag (o navegador recebe 304 quando nada mudou) e compressão brotli/gzip (o mapa cai de 2,7 MB para cerca de 685 KB):

| Tipo | Navegador | CDN |
|---|---|---|
| Páginas por lugar, sitemap | 30 s | 1 min, e entrega a cópia velha por até 5 min enquanto busca a nova (`stale-while-revalidate`) ou 1 dia se o servidor cair (`stale-if-error`) |
| Mapa | sempre confere (ETag, resposta 304 rápida) | 10 min (depois de publicar versão nova, limpe o cache da CDN) |
| Arquivos de avisos | 20 s | 30 s |
| Zonas (bairros) | 1 dia | 7 dias |
| API de push | sem cache | sem cache |

Mesmo sem CDN, cada página montada fica em memória até a próxima coleta (1 min). Para o pico de um temporal, coloque uma CDN na frente (Cloudflare grátis serve): aponte o domínio, deixe o proxy ligado e crie uma regra "Cache Everything" para `/chuva/*`, `/` e `/data/*`, respeitando o cache do servidor. Não coloque `/api/*` em cache. O servidor usa `SITE_URL` ou os cabeçalhos `X-Forwarded-Host`/`X-Forwarded-Proto` para montar os links.

### Compartilhar no WhatsApp

Cada aviso tem um botão "Enviar este aviso no WhatsApp", no painel do mapa e nas páginas. A mensagem já vai pronta: lugar, tipo e nível do aviso, horário, o que fazer e o link curto para a página. Estados e Brasil também têm o botão, com o resumo dos municípios com aviso.

### Notificações push ("alerta de temporal no seu bairro")

- No painel do mapa e nas páginas de cidade e bairro há o botão **Receber alerta de temporal**. O navegador pede permissão e o aparelho fica inscrito para aquele lugar (até 20 lugares por aparelho).
- Depois de cada coleta, o servidor manda uma notificação para cada aviso de chuva novo, ou que ficou mais grave, de nível Perigo ou Grande Perigo que cobre o lugar. O mesmo aviso não é repetido. Tocar na notificação abre a página do lugar.
- Funciona no Chrome, Edge e Firefox (computador e Android) e no Safari do iPhone 16.4+ quando o site é adicionado à tela inicial. Exige HTTPS (no `localhost` funciona para teste).
- Arquivos em `data/push/` (nunca servidos): `vapid.json` (chaves do site; não apague, ou as inscrições param), `inscricoes.json` (endereço de entrega do navegador e lugares, sem dados pessoais) e `enviados.json`.
- A criptografia segue o RFC 8291 e foi conferida contra o vetor de teste oficial.

### Coletor agendado neste PC

Existe uma tarefa no Agendador de Tarefas do Windows chamada **Alerta de Chuva - Coletor** (criada em 23/11/2026, renomeada em 24/11/2026). Ela roda `server/coletor-oculto.vbs` de minuto em minuto (limite de 5 min por execução), sem abrir janela, só com o usuário logado e o PC ligado (se o PC estava desligado, roda assim que possível). A saída vai para `data/avisos/coletor.log`.

| Para | Comando (PowerShell) |
|---|---|
| Ver o estado e a próxima execução | `Get-ScheduledTaskInfo -TaskName "Alerta de Chuva - Coletor"` |
| Rodar agora | `Start-ScheduledTask -TaskName "Alerta de Chuva - Coletor"` |
| Pausar | `Disable-ScheduledTask -TaskName "Alerta de Chuva - Coletor"` |
| Voltar a rodar | `Enable-ScheduledTask -TaskName "Alerta de Chuva - Coletor"` |
| Mudar o intervalo (ex.: 5 min) | `$t = Get-ScheduledTask "Alerta de Chuva - Coletor"; $t.Triggers[0].Repetition.Interval = "PT5M"; $t | Set-ScheduledTask` |
| Remover | `Unregister-ScheduledTask -TaskName "Alerta de Chuva - Coletor" -Confirm:$false` |

Se mudar a pasta do projeto de lugar, remova e crie a tarefa de novo (o caminho do `.vbs` fica gravado nela). O `.vbs` usa o Node em `C:Program Files
odejs
ode.exe`.

## Marca: Tempo e Chuva (24/11/2026)

O produto passou de Alerta de Chuva para **Tempo e Chuva**. A logo é uma gota em traço único com um relógio dentro ("tempo" é clima e hora): o ponteiro dos minutos é a única cor da marca, azul elétrico (#38BDF8 no fundo escuro, #0EA5E9 no claro). No nome, o "e" vai mais leve.

Arquivos em `marca/`: `icone.svg` (ícone quadrado, também usado como ícone do app, das notificações e da aba), `simbolo.svg` (só a gota), `logo-escuro.svg` e `logo-claro.svg` (símbolo + nome). As páginas geradas agora se chamam `tempo-e-chuva.html` e `tempo-e-chuva-leve.html`. A tarefa do Agendador continua "Alerta de Chuva - Coletor".

## Visual (redesign de 24/11/2026)

- Preto e branco como base, com dois temas: **modo preto** (padrão) e **modo claro**. O botão de sol/lua no topo troca o tema, e a escolha fica guardada no navegador (`rc-tema`), valendo também nas páginas por cidade e bairro. O tema é aplicado antes de a página aparecer, então não pisca.
- As únicas cores são as dos níveis de aviso (amarelo, laranja, vermelho), as dos pluviômetros e as dos anúncios (cada um com as cores da própria marca).
- O cartão do mapa fica escuro nos dois temas, como uma tela de radar, porque o desenho do mapa foi feito para fundo escuro.
- Efeitos no estilo React Bits, feitos em CSS e um pouco de JavaScript no `src/build.js` (funções `countUp` e `efeitos`), sem biblioteca:
  - grade de pontos no topo;
  - título entrando palavra por palavra, com brilho cinza passando em "chegando";
  - cartões com luz e borda que seguem o ponteiro;
  - número de municípios contando até o valor novo;
  - seções que aparecem ao rolar;
  - números dos passos só com contorno, que se preenchem ao passar o mouse.
- Celular: o mapa ocupa quase a tela toda, os detalhes vêm logo abaixo e um botão flutuante "Ver detalhes" leva até eles. A página nunca rola para o lado (conferido em 375, 1024 e 1600 px).
- Quem pede menos movimento no sistema (ou aperta "Reduzir movimento" no mapa) recebe a página sem animações.

## Desempenho (24/11/2026)

O mapa é desenhado em camadas para ficar liso em qualquer aparelho:

- **Imagem guardada:** o mapa (níveis, divisas, bairros) é pintado numa imagem fora da tela com 25% de folga em volta. Ao arrastar, ampliar ou passar o mouse, só essa imagem se move; destaques, nomes e pluviômetros são desenhados por cima. Repinta nítido 140 ms depois que o movimento para.
- **Processo paralelo:** a repintura nítida roda num Web Worker com OffscreenCanvas e volta como imagem pronta, então a página não congela. Sem suporte (navegador antigo), a mesma pintura é feita na página.
- **Só o que aparece:** a repintura usa só os estados que estão na área.
- **Resolução automática:** se a repintura pesar (mais de ~110 a 160 ms), a imagem passa a sair em resolução menor; volta ao normal quando o aparelho dá conta.
- **Linha do tempo:** índice de avisos por município e cobertura por bairro calculados uma vez por lista de avisos; cada passo refaz só os estados que mudaram. A barra junta os movimentos num recálculo por quadro, e o Reproduzir espera o mapa novo antes de avançar.
- **Página:** sem desfoque de fundo nos controles sobre o mapa, ponto ao vivo animado só com transform/opacity, efeito de luz dos cartões limitado a um por quadro.
- **Carga:** na versão leve, o índice de busca de bairros (`data/bairros-idx.json`, ~176 KB compactado) é baixado depois que o mapa aparece; a página leva só a lista de cidades com bairros.

Medido neste computador (Chrome, janela 1400×900), por quadro:

| | antes | depois |
|---|---|---|
| Arrastar o Brasil | 133 ms | 7 ms |
| Arrastar São Paulo com bairros | 250 ms | 18 ms |
| Passar o mouse (Brasil) | 184 ms | 12 ms |
| Repintura nítida (página ocupada) | 120 a 180 ms em todo quadro | 3 a 5 ms (o Worker leva ~18 ms) |
| Recalcular um passo da linha do tempo | 25 ms | 3 a 4 ms |

Para medir de novo: abra a página com `?perf` no endereço; ela passa a responder ao evento `ac-bench` (usado só para testes).

## App instalável (PWA, 25/11/2026)

O site vira app no celular e no computador, sem login e sem loja de aplicativos.

**Arquivos**
- `server/web/manifest.webmanifest`: nome, cores, atalhos (Mapa e Estados) e capturas de tela que aparecem na janela de instalação.
- `server/web/icones/`:
  - ícones PNG 192 e 512, um maskable para Android e um de 180 para iPhone;
  - selo das notificações;
  - capturas `tela-celular.png` e `tela-computador.png`, feitas com dados reais.
- `server/web/sw.js`: o service worker. Já mostrava as notificações; agora guarda cópias para abrir sem internet.
  - Páginas: tenta a rede primeiro (até 4 s). Sem rede, abre a última cópia salva. Se a página nunca foi aberta, mostra a tela "Sem internet".
  - Avisos e previsão do INMET: rede primeiro; sem rede, os últimos salvos. Os avisos já são salvos na instalação.
  - Bairros, ícones e fontes: usa a cópia salva e renova em segundo plano.
  - Nunca guarda `/api/`, respostas `no-store`/`private` (a central e o login) nem nada pessoal.
  - Para forçar todos a renovar o cache, troque `VERSAO`.
- `server/pwa.js`: o que vai em todas as páginas (mapa e cidades):
  - metatags de app (iPhone e Android);
  - registro do service worker;
  - botão "Instalar app" no topo: aparece só quando o navegador permite instalar. No celular vira só o ícone. No Safari do iPhone, abre as instruções de "Adicionar à Tela de Início";
  - aviso "Sem internet. Mostrando os últimos dados salvos.";
  - barra do sistema acompanha o tema claro ou escuro;
  - no modo app: sem destaque azul ao tocar e sem arrastar a tela para os lados.

**Testado**
- No Chrome de verdade:
  - app instalável, sem erros no manifest;
  - sem internet, o mapa e as cidades já visitadas abrem;
  - uma cidade nunca aberta mostra a tela "Sem internet".
- Sem rolagem lateral em 320, 375 e 414 px no mapa, Brasil, estado, cidade, bairro, `/anuncie` e `/privacidade`.
- **HTTPS:** em produção o app precisa de HTTPS. Em localhost já funciona.

## Buscas, redes sociais e IAs (25/11/2026)

O objetivo é responder às buscas do jeito que as pessoas escrevem, como "tempo na Bahia", "quantos graus em Belo Horizonte" ou "previsão do tempo Campinas".

**Temperatura medida agora**
- Vem de `server/tempo.js`: METAR dos aeroportos (aviationweather.gov, serviço público da NOAA, cerca de 100 aeroportos do Brasil).
- A medição é real e de hora em hora. A página usa a estação mais próxima, até 45 km.
- Sem estação perto, mostra a mínima e a máxima da previsão do INMET e diz isso na página.
- A lista de estações fica em `data/metar-estacoes.json` e é renovada a cada 7 dias. As leituras ficam 15 min em memória.

**Páginas**
- Títulos e H1:
  - cidade: "Tempo em X hoje: 27°C agora, previsão e chuva";
  - estado: "Tempo na Bahia hoje" (com a preposição certa de cada estado);
  - Brasil: "Previsão do tempo hoje no Brasil".
- Cada página tem um cartão "agora" e a seção "Vai chover hoje?".
- Também tem "Perguntas comuns" visível, com dados estruturados FAQPage. São perguntas como "Quantos graus está fazendo em X agora?", "Qual a previsão do tempo para hoje?", "Vai chover?", "Como vai estar amanhã?" e "Tem alerta de temporal?". As respostas são montadas com os dados de agora.
- O estado lista os aeroportos do mais quente para o mais frio, com a capital em destaque. O Brasil lista as capitais.
- Capitais têm apelidos: BH, Floripa, POA, SP, Rio.

**Atalhos para digitar e compartilhar**
- Formatos: `/tempo/{cidade ou estado}`, `/previsao-do-tempo/...`, `/quantos-graus/...`, `/temperatura/...` e `/clima/...`. Exemplos: `/tempo/bahia`, `/tempo/bh`, `/tempo/salvador`, `/tempo/sp/campinas`.
- Todos redirecionam (301) para a página oficial.
- Quando há cidades com o mesmo nome:
  - se uma delas é capital, vai para a capital;
  - se não, abre uma página (sem indexação) para escolher o estado.

**Prévia nas redes**
- Imagem de 1200×630 em `server/web/og.png`, servida em `/og.png`.
- Metatags og/twitter em todas as páginas.
- Na página do mapa, o servidor troca `__BASE__` pelo endereço público.

**IAs**
- `/llms.txt` explica o site e como montar o link de cada lugar.
- O `robots.txt` libera explicitamente GPTBot, ClaudeBot, PerplexityBot, Google-Extended e outros.
- A página inicial tem dados estruturados WebSite com busca por cidade (`/tempo/{cidade}`).
- O rodapé do mapa ganhou links para os 27 estados, para os buscadores acharem as páginas.

## Como o mapa funciona

| Parte | Como |
|---|---|
| Dados | TopoJSON com duas camadas: `mun` (municípios) e `estados`. Os pontos são decodificados na carga e projetados em coordenadas planas |
| Desenho | Um `<canvas>`. Os municípios são agrupados por nível num único `Path2D` cada, então desenhar tudo custa 4 preenchimentos e 2 traços |
| Zoom e movimento | Roda do mouse, arrastar, duplo clique, botões e pinça no celular. Zoom animado ao clicar num estado ou buscar uma cidade |
| Hover e clique | Busca por caixa e teste de ponto dentro do polígono. Zoom abaixo de 2,4× mostra o estado, acima mostra o município |
| Rótulos | Siglas dos estados em zoom baixo, caixinhas ligadas por linha para os estados pequenos do litoral, nomes de cidades em zoom alto |

## Sobre os dados

| Ponto | Situação |
|---|---|
| Níveis de aviso | **Reais, ao vivo.** A página busca `https://apiprevmet3.inmet.gov.br/avisos/ativos` ao abrir e a cada minuto (`loadAlerts()` no `comp.js`; no site, pela coleta do servidor). O intervalo muda pelo endereço (`tempo-e-chuva.html?atualizar=60` = de hora em hora) ou pela propriedade `refreshMin`. A API libera CORS, então funciona até com o arquivo aberto do disco, sem servidor |
| Como vira cor no mapa | Só avisos de chuva (descrição com chuva, tempestade ou granizo). Severidade 6/7/8 = Perigo Potencial/Perigo/Grande Perigo. O campo `geocodes` traz os códigos IBGE, os mesmos ids do topojson. Cada município fica com o maior nível valendo no horário escolhido |
| Linha do tempo | De agora até +72 h, usando `inicio` e `fim` dos avisos já publicados (listas `hoje` e `futuro`). Horários de Brasília. A API não traz histórico; no site, o coletor guarda e a linha do tempo volta até 24 h (desde a primeira coleta). Aberto do disco, começa em agora |
| Se a API falhar | Sem dados, o mapa fica sem cor e a página diz que não conseguiu buscar. Com dados antigos, mantém e mostra "Falha ao atualizar" com botão para tentar de novo. Nunca mostra dado inventado |
| Bairros e zonas | Malhas do IBGE, Censo 2022 (`geoftp.ibge.gov.br/.../censo_2022/`). Cada município usa bairros oficiais; sem eles, subdistritos (2 ou mais); sem eles, distritos (2 ou mais). Resultado: 895 municípios com bairros (17.575), 13 com subdistritos (211, ex.: as regiões administrativas de Brasília e as unidades de Goiânia) e 1.682 com distritos (5.068, ex.: os 96 distritos de São Paulo). 2.980 municípios têm um distrito só e aparecem inteiros |
| Bairros no mapa | Aparecem com zoom acima de 8× (máximo 400×). Buscar ou clicar numa cidade enquadra os bairros dela. O `build.js` embute cada cidade num `<script type="application/json" id="b-CODIGO">` que só é lido quando o zoom chega nela, mais um índice de nomes para a busca. Um bairro recebe os avisos da cidade cuja área (`poligono` do aviso) cobre o bairro. Como as áreas do INMET têm centenas de km, a maioria dos bairros fica com o mesmo nível da cidade; a diferença aparece nas bordas das áreas |
| Capitais sem divisão interna | Rio Branco e São Luís têm um distrito só no IBGE e aparecem inteiras |
| Chuva medida (CEMADEN) | Pluviômetros do CEMADEN: `https://resources.cemaden.gov.br/dados/311_24.json` (o mesmo arquivo do mapa interativo deles), com a chuva acumulada nas últimas 24 h de ~6 mil estações (~4 mil com medição), atualizado a cada ~10 min. É JSONP e não libera CORS, então a página carrega como `<script>` (`loadGauges()`), o que funciona até com duplo clique; isso executa o arquivo do CEMADEN na página, como o próprio site deles faz. Aparecem como pontos azuis a partir do zoom de cidade, com os mm em zoom alto; o painel mostra os pluviômetros da cidade ou do bairro (ou o mais perto, até 3 km). Só existe a janela de 24 h |
| Alertas do CEMADEN | Risco de deslizamento e inundação por município: `https://painelalertas.cemaden.gov.br/wsAlertas2`. Não libera leitura pelo navegador, então o coletor grava `data/avisos/cemaden-alertas.json` e a página do site lê; aberto do disco não aparece. No mapa, triângulo com "!" no município; no painel, o evento e o nível |
| Previsão (INMET) | `https://apiprevmet3.inmet.gov.br/previsao/CODIGO_IBGE`: 5 dias, com manhã/tarde/noite nos primeiros, temperatura e resumo. Buscada quando o painel abre uma cidade, guardada por 30 min |
| Rios (ANA) | Telemetria da ANA: `http://telemetriaws1.ana.gov.br/ServiceANA.asmx` (lista de estações e leituras de 24 h, uma estação por pedido, vários segundos cada). O coletor (`server/ana.js`) busca, a cada coleta, até `ANA_MIN` minutos (padrão 8): primeiro estações de rio em municípios com aviso do INMET Perigo/Grande Perigo ou alerta do CEMADEN, depois capitais, depois o resto em rodízio. Represas (PCH, UHE, açude, barragem, montante/jusante) ficam de fora. Estações sem leitura ficam 24 h fora da fila. Grava `data/avisos/ana-rios.json` com nível (cm), variação em 24 h e chuva. No site: quadrados com ▲/▼ no mapa, tooltip e lista "Rios" no painel. **Sem cota de alerta**: esta fonte não informa a cota de inundação, então a página mostra só se o rio subiu ou desceu |
| Fontes testadas e deixadas de fora | Estações do INMET (`apitempo.inmet.gov.br`): a lista abre, mas os dados medidos voltam vazios sem token (o INMET dá token gratuito por cadastro). API oficial do CEMADEN (`sws.cemaden.gov.br`): pede token. CPTEC/INPE (`servicos.cptec.inpe.br/XML`): funciona pelo servidor, mas repete a previsão do INMET. API nova da ANA (HidroWeb): pede login |
| Municípios faltando | As divisas são anteriores a 2013: faltam Nazária (PI), Pescaria Brava e Balneário Rincão (SC), Pinto Bandeira (RS), Paraíso das Águas (MS) e Mojuí dos Campos (PA). Avisos para eles não aparecem no mapa até trocar a malha (IBGE 2022) |
| Divisas | Vêm de `github.com/tbrugz/geodata-br` (`geojson/geojs-100-mun.json`), simplificadas com mapshaper a 12% |
| Correção | Rio de Janeiro, Cururupu e Godofredo Viana vinham sem contorno (polígono com várias ilhas mal formado). Foram convertidos para MultiPolygon antes de simplificar |
| Como o arquivo foi gerado | `mapshaper mun.json -each 'uf=id.slice(0,2)' -rename-layers mun -simplify 12% keep-shapes -dissolve uf + name=estados -o target=* brasil.topojson format=topojson quantization=80000` |

## Anunciantes, visitas e central (24/11/2026)

- **/anuncie**: formatos, audiência real dos últimos 30 dias (aparece a partir de 100 visualizações) e formulário com logo (PNG/JPG/WebP até 400 KB, conferida pelo conteúdo). O pedido cai no CRM.
- **/proposta/TOKEN**: proposta do anunciante com botão de pagar por Pix ou cartão (Mercado Pago Checkout Pro). O aviso do Mercado Pago (`/api/pagamento/mp`) confere a assinatura e consulta o pagamento antes de marcar como pago; o valor entra sozinho no financeiro.
- **/privacidade**: o que é registrado e por quanto tempo (LGPD). Link no rodapé do mapa e das páginas.
- **Visitas** (`server/visitas.js`): cada página manda um aviso leve (sendBeacon) com página e origem. O servidor anota hora, IP, local aproximado (cabeçalhos da CDN), origem (Google, Instagram, WhatsApp, link direto, outro site, campanha utm), termo buscado quando o buscador informa, aparelho/sistema/navegador e anúncios vistos/clicados. Robôs ficam de fora. IP e identificador são apagados depois de 90 dias (`VISITAS_DIAS_IP`). Arquivos em `data/visitas/`, nunca servidos.
- **Central escondida** (`server/central.js`): só existe depois de criar a senha e não aparece em link, sitemap nem robots.txt.
  - Login com e-mail e senha. Criar ou trocar o acesso (no servidor): `node server/central.js --senha` (pergunta e-mail e senha). Guarda o e-mail e só o hash (scrypt) da senha em `data/central/conta.json` e mostra o endereço, do tipo `/central-xxxxxxxxxx`. O endereço não fica escrito neste README de propósito.
  - Entrada escondida na página principal: 5 toques seguidos no "© 2026 Tempo e Chuva" do rodapé (ou Ctrl+Alt+Shift+A) abrem `/acesso`, um login que não mostra o endereço da central; depois de acertar e-mail e senha, leva até ela. Sem conta criada, `/acesso` não existe.
  - Telas: visão geral (visitas, únicos, origem, buscas, páginas, cidades, aparelhos, pedidos, caixa), visitas (tabela com IP e filtros, CSV), CRM (etapas, valor, período, notas, logo, histórico, proposta por WhatsApp/e-mail, link de pagamento) e financeiro (recebido, despesas, resultado, a receber, 12 meses, desempenho de cada anúncio, lançamentos, CSV).
  - Segurança: cookie HttpOnly + SameSite=Strict (+ Secure em HTTPS), sessão de 12 h, bloqueio de 15 min após 5 senhas erradas, token CSRF nos formulários, conferência de origem, páginas sem cache e sem indexação.
- **Variáveis**: `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` (Mercado Pago), `SITE_WHATSAPP` (contato na proposta), `SITE_CONTATO` (e-mail em /privacidade), `CONFIAR_PROXY=1` atrás da CDN (para pegar o IP real do visitante), `CENTRAL_CAMINHO` (trocar o endereço), `CENTRAL_DIR`, `VISITAS_DIR`.
- **Cidades dos visitantes** precisam da Cloudflare com "Add visitor location headers" ligado. Termos do Google só pelo Search Console (o Google não repassa a busca).
- **Testes**: `node server/test-central.js`.
- **Anúncios vendidos entram no ar sozinhos** (`server/anuncios.js`): no CRM, preencha o material (link, chamada, texto, botão, cor de fundo e do botão; a logo vem do pedido) e ponha a etapa em "No ar". Dentro do período (início/fim), o anúncio aparece em `/data/anuncios.json` (só campos do anúncio, sem contato nem valor) e o site o coloca no espaço do formato: "cartão" abaixo do resumo (no celular, depois do mapa) e também nas páginas de cidade/bairro, "coluna" abaixo do anúncio da coluna de detalhes, "faixa" abaixo da faixa larga. Com mais de um no mesmo espaço, cada visita sorteia um. A cor do texto se ajusta ao fundo. Desde 07/12/2026 a página inicial não tem mais o cartãozinho do SensorFlow nem o 300×250 da Speedlabor, que serviam de ponto de encaixe: lá, "cartão" e "coluna" ficam sem lugar ("cartão" continua nas páginas de cidade e bairro) e "faixa" entra abaixo da primeira faixa de anúncio (hoje a do Preggos, acima do globo). A central mostra a prévia e se o anúncio está no ar agora; o financeiro mostra vistos e cliques com o nome do anunciante.
- **Contador ao vivo** na página principal: pessoas diferentes nos últimos 5 minutos, na última hora e hoje (`/api/ao-vivo`, guardado 15 s pela CDN, atualizado a cada 30 s com a aba aberta). Fica abaixo do selo "ao vivo" no topo; no celular, logo depois do mapa. Só aparece no site hospedado e quando já houve visita no dia.

## O que falta fazer

Esta versão ainda tem itens da ideia antiga (alerta). Ajustes combinados:

| # | Tarefa | Detalhe |
|---|---|---|
| 1 | ~~Tirar o cadastro de alertas~~ | **Mudou** em 24/11/2026: agora há notificação push real por cidade/bairro e botão de WhatsApp em cada aviso (ver "Notificações push" e "Compartilhar no WhatsApp") |
| 2 | Selo "Ao vivo" | Ponto verde piscando, "atualizado às HH:MM" e opção de reduzir movimento |
| 3 | Linha do tempo com play | Controle embaixo do mapa, de agora até +72 h com os avisos reais já publicados. Botão "Ao vivo" volta para agora. Ao mudar o horário, recalcula o nível de cada município e os totais |
| 4 | Botão compartilhar | Usa `navigator.share` e, se não existir, copia o link |
| 5 | "Em destaque agora" | Lista das cidades grandes com maior nível, clicável, levando o mapa até a cidade |
| 6 | ~~Dados reais do INMET~~ | **Feito**, inclusive bairros e zonas (ver "Sobre os dados"). Próximo: fontes realmente por bairro (Alerta Rio, CGE-SP, Defesas Civis) e juntar essas fontes ao coletor (`server/coletor.js`, já feito) |
| 7 | Anúncios | Desde 24/11/2026 os espaços do mapa têm anúncios próprios: Preggos (banner 728×90 embaixo do mapa e, desde 25/11, dois cartões com foto da tela do app nas laterais: `src/anuncios/preggos-painel.png` na esquerda, escondido no celular, e `preggos-radar.png` na direita; imagens recortadas de preggos.com.br/site/img/app-web.png; utm_content=lateral-esquerda/lateral-direita), Speedlabor (300×250 no painel da direita) e SensorFlow (nativo na coluna da esquerda), com `rel="sponsored"` e `utm_source=tempoechuva`. A SensorFlow usa logo, cores e texto do próprio site (cadeia de frio) e fica abaixo do resumo (computador) ou logo depois do mapa (celular). As páginas por cidade e bairro ainda não têm anúncios. Desde 07/12/2026 o espaço acima do globo (antes o radar de licitações do Preggos, que está no commit 420029a) tem o anúncio interativo do SensorFlow (`server/anuncios-interativos.js`): quantos municípios do estado estão em aviso do INMET que cita risco de corte de energia (lido do mesmo `data/avisos/atual.json` da página), o que a pessoa guarda no frio (vacinas, medicamentos, resfriados, congelados, carga), quantos pontos (preço de lista R$ 89 por ponto/mês, do site deles) e a mensagem pronta para o WhatsApp comercial (5531997177925). O botão do WhatsApp leva `data-ad="sensorflow.tech"` para o clique contar para o SensorFlow na central (`server/visitas.js` lê `data-ad` antes do endereço do link). Ainda em 07/12/2026 a página inicial ficou só com três anúncios, todos de SensorFlow e Preggos: o interativo do SensorFlow acima do globo, o leitor de CNPJ do Preggos abaixo do globo e o cartão do Preggos da direita (`preggos-radar.png`, aparece também no celular). Depois, no mesmo dia, a coluna da esquerda ficou: abertura, resumo, "Em destaque agora", "Onde há mais avisos" e, no fim, esse cartão do Preggos (classe `ad-pg-lat`, utm_content=lateral-esquerda); a coluna da direita ficou só com os detalhes do lugar. Também em 07/12/2026 as duas faixas trocaram de lugar: o leitor de CNPJ do Preggos fica acima do globo e o anúncio interativo do SensorFlow abaixo dele. Saíram o cartão do Preggos da esquerda, o cartãozinho do SensorFlow, o 300×250 da Speedlabor e o "Chamado em 2 toques" da Speedlabor (este no commit 8e50d6e) |
| 9 | Hospedar | Servidor Node com HTTPS (para o push), `SITE_URL` e `PUSH_CONTATO` definidos, CDN na frente e o sitemap no Google Search Console |
| 8 | Chat ao vivo (opcional) | Como no Pandora. Exige backend e moderação |

## Prompt sugerido para o Cowork

> Leia o README.md desta pasta. Execute as tarefas 1 a 5 da tabela "O que falta fazer", editando `src/markup.html` e `src/comp.js`, rode `python3 src/build.py` e `node src/test-logica.js`, e me mostre o `tempo-e-chuva.html` atualizado. Mantenha o visual preto e branco e não altere os dados em `data/`.

## Limites conhecidos

| Ponto | Detalhe |
|---|---|
| Scroll | Rolar sobre o mapa dá zoom, como no Pandora. Isso pode atrapalhar quem só quer descer a página |
| Celular | Com o mapa inteiro na tela, um dedo rola a página. Depois do zoom, o dedo move o mapa |
| Precisão das divisas | Simplificadas. Em zoom máximo ficam menos detalhadas que o original do IBGE |
| Teste visual | A lógica foi testada em Node e num navegador simulado (jsdom). O desenho do mapa em si não foi conferido numa tela real |
