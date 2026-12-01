# Relatório — Preços de Combustíveis no Brasil (ANP)

**Disciplina:** Visualização de Dados — Universidade Federal Fluminense (UFF)
**Trabalho 02:** Sistema de *Visual Analytics*
**Integrantes:** *William Graham Rocha*

---

## 1. Introdução

O sistema permite investigar onde e quando o combustível fica mais caro no
Brasil. Ele reúne, em vistas coordenadas, a evolução dos preços, as diferenças
entre estados e a dispersão de cerca de 3 milhões de preços de revenda
coletados pela ANP entre janeiro de 2023 e junho de 2026.

O público pretendido são analistas de preço e gestores de frota. São pessoas
que precisam decidir, por exemplo, quanto reservar para combustível no próximo
semestre ou em quais estados a operação paga mais caro.

A motivação vem do próprio dado. A ANP publica a série histórica de preços de
forma aberta, mas cada semestre ocupa cerca de 75 MB de CSV, com uma linha por
coleta. Responder uma pergunta simples como "o meu estado é caro?" exige
agregar milhões de linhas, comparar com uma referência nacional e acompanhar a
evolução no tempo, o que não é viável numa planilha.

O sistema foi pensado para ajudar a investigar quatro perguntas:

- **P1.** Como o preço de cada combustível evoluiu entre 2023 e 2026, e quando
  ocorreram as maiores variações?
- **P2.** Quais UFs pagam mais caro, e quão longe estão da média nacional?
- **P3.** Os preços de uma UF são homogêneos ou dispersos, e diferem dos do
  Brasil?
- **P4.** As diferenças entre UFs se mantêm ao longo do tempo?

---

## 2. Dados e tarefas

### 2.1 Fonte e características

Os dados vêm da **Série Histórica de Preços de Combustíveis** da ANP, publicada
como dado aberto sob licença CC-BY:
<https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis>.

Usamos os arquivos semestrais de combustíveis automotivos de 2023.1 a 2026.1:
sete arquivos CSV, cerca de 516 MB no total. Cada linha é uma coleta, isto é,
o preço de um produto num posto numa data. Depois da limpeza restam 3.029.571
coletas, feitas em 939 dias distintos (42 meses), em 27 UFs e 461 municípios,
de seis produtos: gasolina, gasolina aditivada, etanol, diesel, diesel S10 e
GNV.

Esse volume está muito acima do que uma vista consegue desenhar item a item.
Por isso, todas as vistas mostram dados agregados.

Para o mapa, usamos a malha das UFs da API de malhas do IBGE, na qualidade
mínima (um GeoJSON de cerca de 100 KB), salva junto com a aplicação:
<https://servicodados.ibge.gov.br/api/docs/malhas?versao=3>.

### 2.2 Atributos utilizados

| Atributo | Tipo | Estrutura | Semântica | Cardinalidade |
|----------|------|-----------|-----------|---------------|
| região | categórico | sem ordem | espacial | 5 |
| UF | categórico | sem ordem | espacial | 27 |
| município | categórico | sem ordem | espacial | 461 (só na contagem de cobertura) |
| produto | categórico | sem ordem | — | 6 |
| data da coleta | temporal | sequencial | temporal | 939 dias / 42 meses |
| preço de venda | quantitativo | sequencial | — | R$ 2,39 a R$ 9,99, em centavos |
| unidade | categórico | sem ordem | — | 2 (R$/litro e R$/m³) |

Também derivamos atributos que não existem no dado original:
- o **mês** da coleta;
- o **preço médio** e o **número de coletas** de cada grupo;
- a **faixa de preço** (intervalos de R$ 0,10) e o **percentual de coletas** em
  cada faixa;
- a **mediana** e os percentis 10 e 90 de cada recorte;
- o **desvio da média nacional**: quanto o preço de uma UF num mês fica acima
  ou abaixo da média do país no mesmo mês, em %. É um atributo divergente, com
  ponto médio em zero.

Descartamos as colunas que identificam o posto (nome, CNPJ e endereço), porque
nenhuma pergunta é sobre postos individuais. Descartamos também o preço de
compra, que está vazio em todas as linhas do período.

### 2.3 Preparação

A preparação é feita uma única vez pelo script `scripts/prepara-dados.mjs`,
que usa o DuckDB:

1. seleciona as colunas usadas;
2. converte a data e o preço, que vem com vírgula decimal;
3. descarta as linhas sem preço válido: 9.114 de 3.038.685 (0,3%);
4. padroniza a unidade do GNV, escrita de duas formas na fonte (`R$ / m3` e
   `R$ / m³`);
5. grava o resultado em Parquet: 9 MB, contra os 516 MB de CSV.

A malha do IBGE passa pelo script `scripts/prepara-mapa.mjs`, que associa o
código de cada UF à sua sigla, ao nome e à região, e corrige a orientação dos
polígonos para o formato esperado pelo `d3-geo`.

As demais transformações acontecem no navegador, por SQL, sempre que o usuário
interage:
- **filtragem** por produto, UF e período;
- **agregação** por mês (vista de linha) e por UF (barras);
- **binning** dos preços em faixas de R$ 0,10 (histograma);
- **normalização** em percentual (histograma);
- **derivação** do desvio da média nacional (heatmap).

### 2.4 Limitações

- A pesquisa da ANP é uma **amostra** de postos e municípios, não o conjunto
  de todos os postos do país.
- A **média nacional** usada como referência é a média das coletas. Por isso,
  ela é ponderada pelo número de coletas de cada UF: SP tem 218.674 coletas de
  gasolina, contra 2.889 do AC.
- Algumas combinações de UF e mês têm **poucas coletas**: há meses com apenas
  duas coletas de gasolina numa UF, enquanto a mediana é de 309.
- O **GNV** é medido em R$/m³ e não pode ser comparado no mesmo eixo dos demais
  produtos. Além disso, só é coletado em 22 UFs, e nem todo mês.
- O ano de **2026** vai só até junho.
- Os dados mostram como o preço varia no espaço e no tempo, mas **não as
  causas** dessa variação (impostos, frete, política de preços).

### 2.5 Tarefas

Cada pergunta foi traduzida numa tarefa de análise, que orientou a escolha da
vista correspondente:

| Pergunta | Tarefa | Atributos | Vista |
|----------|--------|-----------|-------|
| P1 | identificar tendência e localizar os extremos no tempo | mês, produto, preço médio | linha |
| P2 | comparar e ordenar as UFs em relação a uma referência; localizar padrões geográficos | UF, região, preço médio, média nacional | barras e mapa |
| P3 | ver a distribuição e comparar duas distribuições | faixa de preço, % das coletas, mediana | histograma |
| P4 | encontrar padrões e exceções em UF × tempo | UF, região, mês, desvio da média | heatmap |

---

## 3. Interface e decisões de design

### 3.1 Apresentação da interface

![Interface do sistema](docs/img/visao-geral.jpg)

A tela segue a ordem "visão geral, zoom e filtro, detalhes sob demanda"
(Shneiderman). Ela é organizada assim:

- **Topo:** o título, uma frase de propósito e um bloco "Como usar",
  recolhido por padrão, com o passo a passo das interações.
- **Barra de controles fixa**, que continua visível ao rolar a página:
  - seleção de produto e de período;
  - botão para limpar os filtros;
  - contador de coletas no recorte;
  - os filtros ativos, cada um removível.
- **Três indicadores:** preço médio do recorte comparado à média nacional,
  variação entre o primeiro e o último mês, e número de coletas.
- **Vistas:** a linha do tempo ocupa a largura toda. Abaixo dela, um único
  painel da P2 reúne o mapa, à esquerda, e as barras, à direita, sob o mesmo
  título e a mesma pergunta. Ao lado desse painel fica o histograma, e o
  heatmap fica embaixo.
- **Rodapé:** fonte e ressalvas.

Cada vista mostra no subtítulo a pergunta que responde. O título é uma frase
de leitura calculada a partir do resultado da consulta, por exemplo: "AC tem o
maior preço médio de GASOLINA (R$ 7,09) e AP o menor (R$ 5,73): 24% mais
caro". Assim, a tela já responde a pergunta antes de qualquer interação.

Optamos por deixar pouco texto visível na interface. Cada vista traz uma dica
curta de interação, e o passo a passo completo fica no bloco "Como usar", que
começa fechado e só ocupa espaço quando o usuário o abre. Para que as
interações sejam descobertas mesmo sem abri-lo, todo elemento clicável muda o
cursor e ganha contorno ao passar o mouse.

### 3.2 Visualizações

**Linha (P1).**
- **Marcas e canais:** cada linha é um produto. O mês fica na posição
  horizontal, o preço médio mensal na posição vertical, e o produto é
  identificado pela cor.
- **Destaque:** o produto em foco tem traço mais grosso, e os demais ficam
  esmaecidos como contexto.
- **Escalas:** `scaleUtc` no eixo do tempo e `scaleLinear` no eixo de preço.
- **Eixo sem zero:** aqui o eixo de preço não começa em zero, porque numa
  linha o valor é lido pela posição, não pelo comprimento. Começar do zero
  achataria justamente as variações que a pergunta busca.
- **Rótulos diretos:** cada série é rotulada no fim da linha. Isso evita ir até
  a legenda e ajuda quem tem dificuldade para distinguir o verde do etanol e o
  vermelho do diesel.
- **GNV:** aparece sozinho, porque está em outra unidade.
- **Alternativas consideradas:**
  - barras agrupadas por mês seriam 210 barras e usariam o comprimento, menos
    adequado para ler tendência;
  - pequenos múltiplos, um gráfico por produto, perderiam a comparação no
    mesmo eixo.

**Barras (P2).**
- **Marcas e canais:** cada barra horizontal é uma UF, e o comprimento
  representa o preço médio no período. As barras são ordenadas por valor,
  porque a tarefa é de ranking, e ficam na horizontal para acomodar os 27
  rótulos.
- **Escalas:** `scaleLinear` com domínio a partir de zero, para que o
  comprimento seja proporcional ao valor, e `scaleBand` para as UFs.
- **Contexto:** como as diferenças entre UFs são pequenas perto do valor total
  (de R$ 5,73 a R$ 7,09 na gasolina), escrevemos o valor na ponta de cada
  barra. Uma linha tracejada marca a média nacional.
- **Alternativa considerada:** usar só um mapa coroplético para P2. Nós o
  descartamos como vista de comparação porque cor e área são canais menos
  precisos que o comprimento (Munzner; Cleveland e McGill), e os estados
  grandes dominariam a leitura. O mapa entrou como vista complementar,
  descrita a seguir.

**Mapa (P2).**
- **Posição:** fica no mesmo painel das barras, à esquerda delas. As duas
  vistas respondem à mesma pergunta e compartilham o título; a leitura
  regional do mapa aparece numa nota logo abaixo dele.
- **Papel:** é uma vista de navegação geográfica, e não de comparação precisa.
  As barras dizem com exatidão quanto cada UF cobra; o mapa mostra o que as
  barras não mostram, que é a vizinhança. Estados caros ou baratos formam
  blocos contínuos, como o Norte na gasolina. O mapa também permite selecionar
  a UF clicando no território, o que é mais natural que procurar a sigla.
- **Marcas e canais:** cada UF é uma área, e a cor representa o desvio do
  preço médio da UF em relação à média nacional no período.
- **Escala:** a mesma escala divergente roxo–verde do heatmap, com o mesmo
  domínio por produto, para que a cor signifique a mesma coisa nas duas
  vistas.
- **Projeção:** cônica equivalente de Albers (`d3.geoConicEqualArea`, com
  paralelos −2° e −22°), a mesma usada pelo IBGE. Ela preserva as áreas; a
  de Mercator aumentaria os estados do Sul.
- **Estados sem coleta:** ficam em cinza claro, o que acontece com o GNV.
- **Siglas:** só aparecem nos estados grandes o bastante para o texto caber;
  nos pequenos, como SE e AL, a sigla está no tooltip.
- **Nota regional:** indica a região mais cara e a mais barata, pela média dos
  desvios das UFs de cada região.
- **Custo:** os estados pequenos do litoral são difíceis de clicar no mapa.
  Como as barras também selecionam a UF, o usuário sempre tem uma
  alternativa.

**Histograma (P3).**
- **Marcas e canais:** barras contíguas, uma por faixa de preço de R$ 0,10. A
  altura indica o percentual das coletas naquela faixa.
- **Faixas e eixo:** a largura da faixa é fixa e alinhada aos centavos, e o
  eixo horizontal tem o mesmo domínio para todos os filtros de um produto.
  Assim, os recortes podem ser comparados entre si.
- **Por que faixas alinhadas:** os preços são registrados em centavos. Numa
  primeira versão, usamos 30 faixas de largura livre, e algumas faixas
  continham mais valores possíveis que outras, criando um padrão serrilhado
  artificial.
- **Comparação UF × Brasil:** quando uma UF é selecionada, sua distribuição
  aparece como um contorno laranja sobre as barras cinza do Brasil, e as
  medianas são marcadas com linhas tracejadas.
- **Por que percentual:** as duas amostras têm tamanhos muito diferentes (SP
  sozinha tem 28% das coletas de gasolina), então só o percentual permite
  compará-las.
- **Alternativas consideradas:** o boxplot e a curva de densidade esconderiam
  o pico de preços terminados em ,99 discutido no Percurso 2.

**Heatmap (P4).**
- **Marcas e canais:** cada célula é um par UF × mês. As UFs ficam agrupadas
  por região, o que aproxima visualmente estados vizinhos.
- **Por que usar cor:** como as duas posições já estão ocupadas por UF e mês,
  o valor só pode ir para a cor. O heatmap serve para enxergar padrões, e o
  valor exato fica no tooltip.
- **Dois modos de cor:**
  - **desvio da média nacional do mês** (padrão): escala divergente
    roxo–verde (ColorBrewer PRGn), com cinza no zero. Esse modo remove a alta
    de preços comum a todas as UFs, que no valor absoluto dominaria a cor, e
    responde diretamente a P4;
  - **preço médio**: escala sequencial Viridis invertida, em que o mais escuro
    é o mais caro.
- **Domínio fixo:** o domínio de cor é fixo para cada produto, para que a
  mesma cor tenha sempre o mesmo significado, qualquer que seja o filtro.
- **Sem coleta:** células sem dados aparecem em cinza claro, com indicação na
  legenda.
- **Alternativa considerada:** uma linha por UF, que com 27 séries ficaria
  ilegível.

### 3.3 Cores

Reservamos cada cor para um único significado em todo o painel:
- **matizes da paleta Tableau:** identificam os produtos, só na vista de linha;
- **cinza:** marca os elementos sem destaque;
- **laranja:** indica a UF selecionada, em todas as vistas;
- **escala divergente roxo–verde:** desvio da média nacional, no heatmap e no
  mapa;
- **escala sequencial Viridis:** preço médio, no modo alternativo do heatmap.

Retiramos o laranja da paleta dos produtos para que ele só signifique
seleção. As escalas contínuas usam Viridis e ColorBrewer, que variam de forma
perceptualmente uniforme e evitam o arco-íris.

Fica uma ambiguidade, que aceitamos: o roxo e o verde aparecem tanto no
heatmap e no mapa (desvio) quanto na linha (diesel S10 e etanol). Como essas
duas vistas têm legenda própria e não mostram produtos, julgamos que isso não
atrapalha a leitura.

### 3.4 Interações e coordenação

| Interação | Tipo | Pergunta | Efeito |
|-----------|------|----------|--------|
| Escolher o produto (menu ou legenda da linha) | filtragem | P1–P4 | todas as vistas passam a mostrar o produto |
| Escolher o período (botões de ano ou arrastar sobre a linha) | filtragem | P2–P4 | mapa, barras, histograma, heatmap e indicadores são recalculados |
| Clicar num estado do mapa, numa barra, no nome de uma UF ou numa linha do heatmap | seleção | P1, P3, P4 | a UF fica laranja em todas as vistas (contorno no mapa e no heatmap); a linha e o histograma passam a mostrá-la |
| Alternar entre desvio e preço no heatmap | mudança de codificação | P4 | troca a escala divergente pela sequencial |
| Passar o mouse sobre as marcas | detalhes sob demanda | todas | tooltip com valor, desvio e número de coletas |
| Remover um filtro ou limpar todos | filtragem | — | volta à visão geral |

As cinco vistas leem um único estado, com o produto, a UF e o período. Ele
corresponde às facetas do modelo Where–What–When visto em aula: a UF é o
*onde*, o produto é o *o quê* e o período é o *quando*. Fixar duas facetas
responde sobre a terceira. Com produto e período fixos, o mapa e as barras
mostram onde é mais caro. Com produto e UF fixos, a linha mostra quando o
preço mudou.

Cada vista ignora a parte do estado que ela mesma controla:
- o mapa, as barras e o heatmap destacam a UF selecionada em vez de se
  filtrarem por ela, já que são os seletores de UF;
- a linha mostra sempre o período inteiro, já que é nela que o período é
  escolhido.

Não incluímos zoom geométrico nem animações, porque não respondiam a nenhuma
das tarefas.

---

## 4. Implementação

A aplicação usa Vite e TypeScript, com D3.js para as visualizações e
DuckDB-Wasm para as consultas. Tudo roda no navegador: o Vite apenas serve os
arquivos estáticos e o Parquet.

```
src/
  main.ts        layout, estado compartilhado, indicadores e filtros ativos
  db.ts          inicialização do DuckDB-Wasm e função de consulta
  queries.ts     estado de filtro e uma consulta SQL por vista
  colors.ts      paleta e escalas de cor
  scales.ts      margin convention e formatação
  tooltip.ts     tooltip compartilhado
  views/         lineChart.ts, mapChart.ts, barChart.ts, histogram.ts, heatmap.ts
scripts/prepara-dados.mjs   conversão CSV → Parquet
scripts/prepara-mapa.mjs    malha do IBGE → GeoJSON com sigla, nome e região
public/data/precos.parquet  dado carregado pelo navegador
public/data/ufs.geojson     malha das UFs usada pelo mapa
```

**Fluxo.**
1. Ao abrir a página, o DuckDB-Wasm carrega o Parquet numa tabela em memória.
2. Cada interação altera o estado `{ produto, uf, periodo }` e chama uma função
   de atualização.
3. Essa função dispara as consultas de todas as vistas.
4. Cada vista recebe apenas o resultado agregado e se redesenha. Nenhuma
   filtragem é feita em JavaScript.

```
interação → estado → consultas SQL (DuckDB-Wasm) → resultado agregado → vistas D3
```

**Consultas.** Todas as consultas compartilham uma função que monta a cláusula
`WHERE` a partir do estado. Cada vista indica quais filtros devem ser
ignorados; as barras, por exemplo, ignoram a UF. Como exemplo, a consulta do
heatmap calcula o preço médio de cada UF por mês e o compara com a média
nacional do mesmo mês:

```sql
WITH cel AS (     -- preço médio de cada UF em cada mês
  SELECT uf, date_trunc('month', data) AS m, avg(valor_venda) AS preco, count(*) AS n
  FROM precos
  WHERE produto = 'GASOLINA' AND data >= DATE '2025-01-01' AND data < DATE '2026-01-01'
  GROUP BY uf, m),
nac AS (          -- média nacional do mesmo mês
  SELECT date_trunc('month', data) AS m, avg(valor_venda) AS media
  FROM precos
  WHERE produto = 'GASOLINA' AND data >= DATE '2025-01-01' AND data < DATE '2026-01-01'
  GROUP BY m)
SELECT uf, strftime(cel.m, '%Y-%m') AS mes, preco, n,
       (preco / media - 1) * 100 AS desvio   -- % acima ou abaixo da média
FROM cel JOIN nac USING (m);
```

No histograma, a faixa de cada preço é calculada em centavos inteiros, com
`floor(round(v * 100) / 10)`. Em ponto flutuante, R$ 6,00 dividido por 0,1 dá
59,999…, e esse preço cairia na faixa anterior.

**Visualizações.**
- Cada vista segue a *margin convention*, desenha os eixos com
  `d3.axisBottom`/`d3.axisLeft` e atualiza as marcas com
  `selection.data(...).join(...)`. As chaves são estáveis, para que os
  elementos sejam atualizados em vez de recriados.
- Transições curtas tornam visível o efeito de cada filtro.
- O recorte de período usa `d3.brushX`: ao soltar o mouse, a seleção é
  ajustada a meses inteiros e se torna o filtro de período.
- O mapa usa `d3.geoConicEqualArea` com `fitExtent` para ajustar o Brasil ao
  painel, e `d3.geoPath` para desenhar cada UF. O desvio de cada UF é
  calculado a partir das mesmas consultas usadas pelas barras: o preço médio
  da UF e a média nacional do período.
- As legendas do heatmap e do mapa são geradas a partir da mesma escala de cor
  usada nas marcas.

As instruções de execução e de uso estão no `README.md`.

---

## 5. Exemplos de uso

### Percurso 1 — Quando o diesel disparou? (P1)

1. **Ao abrir o sistema**, o título da linha já informa que a gasolina passou
   de R$ 5,04 (jan/23) para R$ 6,66 (jun/26), uma alta de 32%. Os rótulos no
   fim das linhas mostram que, em junho de 2026, o diesel S10 (R$ 7,12) estava
   mais caro que a gasolina, e as linhas do diesel têm um salto no início de
   2026.
2. **Clicamos em "DIESEL S10"** na legenda, para colocá-lo em foco.
3. **Selecionamos o ano de 2026.** O brush passa a marcar o período, e o
   indicador de variação mostra +15,6% entre janeiro (R$ 6,16) e junho
   (R$ 7,12).
4. **Passamos o mouse sobre abril de 2026.** O tooltip mostra o pico: diesel
   S10 a R$ 7,47 e diesel comum a R$ 7,34, enquanto a gasolina estava em
   R$ 6,76.

![Percurso 1](docs/img/p1-diesel-2026.jpg)

O percurso responde P1. A maior variação mensal da série é a do diesel em
março de 2026, de cerca de 15% em um único mês, seguida de um pico em abril e
de um recuo parcial. Para quem planeja o orçamento de uma frota, isso
significa que o custo do diesel mudou de patamar num único trimestre.

### Percurso 2 — Abastecer em SP é mais barato? (P2 e P3)

1. **Com a gasolina selecionada, escolhemos 2025.** O mapa indica o Norte como
   a região mais cara (9% acima da média nacional), e as barras mostram AC
   como o estado mais caro (R$ 7,67) e PI como o mais barato (R$ 5,93). A
   média nacional é de R$ 6,25.
2. **Clicamos em SP no mapa.** O estado ganha contorno laranja, e a barra de SP
   fica laranja na 24ª posição entre 27 UFs. O filtro "UF: SP" aparece na
   barra superior, e o contador passa a mostrar 60.534 coletas.
3. **Os indicadores** mostram R$ 6,09, ou 2,5% abaixo da média nacional, e uma
   variação de apenas 1% ao longo do ano.
4. **No histograma**, a distribuição de SP (contorno laranja) fica deslocada
   para a esquerda da do Brasil. A mediana de SP é R$ 5,99, R$ 0,20 abaixo da
   nacional (R$ 6,19), e 80% das coletas ficam entre R$ 5,69 e R$ 6,47.

![Percurso 2](docs/img/p2-sp-2025.jpg)

SP está entre as gasolinas mais baratas do país, e AC é 26% mais caro. Os
preços de SP também são mais concentrados que os do Brasil, o que responde P2
e P3.

O histograma revelou ainda um detalhe que não esperávamos: picos nas faixas
que terminam em ,90–,99. Conferindo nos dados, 61% dos preços de gasolina
terminam em 9 centavos, um caso típico de preço psicológico. Esse padrão só
aparece porque as faixas estão alinhadas aos centavos.

### Percurso 3 — As diferenças regionais se mantêm? (P4)

1. **Com a gasolina e o período completo**, o heatmap no modo "desvio da média
   nacional" mostra uma faixa roxa contínua nos estados do Norte (AC, AM, RO,
   RR) ao longo dos 42 meses. Sudeste, Sul e Centro-Oeste ficam próximos da
   média. O título resume: o AC foi a UF mais cara em 33 dos 42 meses, em
   média 19% acima da média nacional.

![Percurso 3 — gasolina](docs/img/p3-heatmap-gasolina.jpg)

2. **Trocamos o produto para etanol**, e o padrão muda de lugar. O AP passa a
   ser o mais caro (26% acima da média), e os estados produtores ficam abaixo
   da média: MT (−10%), SP (−9%), MS (−6%), MG (−4%) e GO (−3%).

![Percurso 3 — etanol](docs/img/p3-heatmap-etanol.jpg)

As diferenças entre UFs são bastante estáveis: os estados caros continuam
caros mês após mês. O mapa dessas diferenças, porém, depende do combustível.
Isso responde P4 e mostra por que a coordenação pelo produto é útil: a mesma
vista conta histórias diferentes conforme o produto escolhido.

---

## 6. Discussão final

### Como o sistema atende às tarefas

| Pergunta | Avaliação | Comentário |
|----------|-----------|------------|
| P1 | atendida | a linha, o brush e o tooltip permitem ver a tendência e localizar os picos |
| P2 | atendida | o ranking ordenado, com valores e média nacional, responde diretamente; o mapa mostra os blocos regionais |
| P3 | atendida | o histograma em percentual permite comparar a UF com o Brasil |
| P4 | parcialmente | o padrão é claro, mas células com poucas coletas aparecem com a mesma intensidade das demais, sem nenhum aviso |

### Limitações

**Dos dados** (detalhadas na seção 2.4): amostragem, média nacional ponderada
pelo número de coletas, lacunas do GNV, ano de 2026 incompleto e ausência de
informação sobre as causas das variações.

**Do sistema:**
- os eixos de mês e de UF não têm título;
- a vista de linha indica a UF selecionada só no título, sem usar o laranja das
  outras vistas;
- não há anotações explicando os picos;
- no mapa, os estados pequenos do litoral são difíceis de ver e de clicar, e
  a cor só permite uma leitura aproximada; para valores exatos é preciso
  recorrer às barras ou ao tooltip.

### Possíveis melhorias

- Sinalizar no heatmap as células com poucas coletas.
- Incluir uma vista da razão entre o preço do etanol e o da gasolina por UF.
  Para frotas flex, ela indica onde o etanol compensa.
- Permitir comparar várias UFs ao mesmo tempo.
- Descer ao nível de município.

### Aprendizados

- **Sobre os dados:** a forma de calcular a média nacional muda o que se
  entende por "estado caro". E a largura das faixas do histograma, que
  parecia um detalhe técnico, criou um padrão falso na primeira versão.
- **Sobre a interação:** o ganho maior veio da coordenação, mais do que da
  quantidade de interações. Um estado único, em que cada vista declara o que
  ignora, deixou o comportamento do sistema previsível. Tratar casos sem dados,
  como o GNV em estados onde ele não é coletado, também se mostrou parte do
  design.
- **Sobre o design:** partir das perguntas mudou escolhas concretas: o desvio
  em vez do preço absoluto no heatmap, o percentual em vez da contagem no
  histograma, e o eixo com zero nas barras mas não na linha.

---

## Referências

- MUNZNER, T. *Visualization Analysis and Design*. CRC Press, 2015.
- CLEVELAND, W.; McGILL, R. Graphical Perception. *Journal of the American
  Statistical Association*, 1984.
- SHNEIDERMAN, B. The Eyes Have It. *IEEE Symposium on Visual Languages*, 1996.
- BERTINI, E. (2020), taxonomia de interações citada nos slides de Interações e Vistas Múltiplas.
- ANP. Série Histórica de Preços de Combustíveis. Dados abertos, 2023–2026.
- IBGE. API de Malhas Geográficas, versão 3 (malha das Unidades da Federação).
- Slides da disciplina de Visualização de Dados, Prof. Marcos Lage, IC-UFF.
