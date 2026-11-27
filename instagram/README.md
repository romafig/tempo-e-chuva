# Instagram (@tempoechuva)

Imagens diárias com os **alertas severos de chuva forte e granizo nas capitais** e dos **estados em alerta laranja ou vermelho**, na identidade do Tempo e Chuva (fundo branco, Archivo, gota-relógio, azul, índice amarelo/laranja/vermelho no canto).

## Onde está o post do dia

`instagram/posts/AAAA-MM-DD/`

| Arquivo | O que é |
|---|---|
| `01-capa.png` | Capa do carrossel: manchete, data e lista das capitais com alerta |
| `02-<capital>.png`… | Um card por capital: nível, tipo, período, chuva (mm/h), vento (km/h), granizo e o que fazer |
| `legenda.txt` | Legenda pronta, com hashtags |
| `SEM-ALERTAS.txt` | Aparece no lugar das imagens quando não há alerta severo novo no dia |
| `pronto.json` | Marca o dia como gerado (o que foi incluído e a fonte) |

### Alerta laranja e vermelho por estado

Para cada estado com aviso de **Perigo** (laranja) ou **Grande Perigo** (vermelho) de chuva, tempestade ou granizo, em **qualquer cidade** (não só na capital), sai um carrossel separado em `posts/AAAA-MM-DD/vermelho-<uf>/` (o nome da pasta é histórico; textos, cores e hashtags seguem o nível real do aviso: "Perigo · alerta laranja" ou "Grande Perigo · alerta vermelho"):

| Arquivo | O que é |
|---|---|
| `01-<estado>.png` | Mapa do estado com as cidades em alerta (na cor do nível), quantas cidades estão em alerta, período e as maiores cidades |
| `02-<cidade>.png`… | Cards das 8 maiores cidades em alerta (capital primeiro, depois por população do Censo 2022, `data/populacao-2022.json`) |
| `legenda.txt` | Legenda com a lista de cidades (até caber no limite do Instagram), o que fazer e o link do estado |

Tamanho 1080×1350 (retrato 4:5). No máximo 10 imagens (capa + 9 capitais); se houver mais, as outras vão só na legenda.

## Regras

- Fonte: API de avisos do INMET ao vivo. Se falhar, usa o `data/avisos/atual.json` do coletor, só se tiver menos de 3 h. Sem dado recente, não gera nada.
- Entra: Tempestade, Chuvas Intensas, Acumulado de Chuva e granizo com nível **Perigo** (laranja) ou **Grande Perigo** (vermelho), valendo em algum momento do dia. Perigo Potencial (amarelo) fica de fora.
- **Calor e tempo seco**: Onda de Calor e Baixa Umidade (Perigo ou Grande Perigo) saem num conjunto separado em `posts/AAAA-MM-DD/calor/`, com arte própria (termômetro com sol ou sol com gota riscada, destaque laranja), números de temperatura acima da média, duração e umidade do ar, e dicas de calor. O carrossel por estado de calor só sai com **Grande Perigo**, porque baixa umidade costuma cobrir centenas de cidades.
- Para conferir o desenho sem publicar: `node instagram/gerar.js --previa PASTA --avisos teste.json` (JSON no formato da API).
- Carrossel das capitais: só as 27 capitais (laranja e vermelho). Carrossel por estado: todas as cidades com laranja ou vermelho (`--nivel-estado 3` volta a ser só vermelho).
- **Sem duplicação**: `publicados.json` guarda cada aviso + cidade + nível já postado (capitais e estados contam separado). Aviso de vários dias aparece só no primeiro dia; se o INMET subir o nível, vira post novo. Registros com mais de 30 dias são apagados.

## Agendamento

Tarefa **Tempo e Chuva - Instagram** no Agendador de Tarefas do Windows: roda às 06:45 e de novo às 07:10 (a segunda só gera se a primeira falhou), com limite de 1 h. Se o PC estava desligado, roda assim que ligar. Precisa do usuário logado e de internet. Log em `instagram/gerar.log`.

```powershell
node instagram/gerar.js                     # gera o de hoje (não refaz se já existe)
node instagram/gerar.js --forcar            # refaz o de hoje
node instagram/gerar.js --data 2026-11-26   # gera outro dia com os avisos já publicados
node instagram/gerar.js --previa C:\temp\previa    # prévia em outra pasta; não marca nada como publicado
node instagram/gerar.js --forcar --nivel-estado 3   # só vermelho nos estados
Start-ScheduledTask "Tempo e Chuva - Instagram"
```

As imagens são desenhadas em HTML e fotografadas pelo Edge sem janela (ou Chrome; outro caminho em `NAVEGADOR`).
