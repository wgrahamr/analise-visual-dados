# Relatório — Preços de Combustíveis no Brasil (ANP)

**Disciplina:** Visualização de Dados — Universidade Federal Fluminense (UFF)
**Trabalho 02:** Sistema de *Visual Analytics*
**Integrantes:** *William Graham Rocha, Tamires da Hora Dos Santos, Rafaela Abrahao de Sa*

---

## 1. Introdução

O sistema permite investigar onde e quando o combustível fica mais caro no
Brasil. Ele reúne, em vistas coordenadas, a evolução dos preços, as diferenças
entre estados e a dispersão de cerca de 3 milhões de preços de revenda
coletados pela ANP entre janeiro de 2023 e junho de 2026.

O público pretendido são analistas de preço e gestores de frota, que precisam
decidir, por exemplo, quanto reservar para combustível no próximo semestre ou
em quais estados a operação paga mais caro.

A motivação vem do próprio dado. A ANP publica a série histórica de preços de
forma aberta, mas cada semestre ocupa cerca de 75 MB de CSV, com uma linha por
coleta. Responder "o meu estado é caro?" exige agregar milhões de linhas,
comparar com uma referência nacional e acompanhar a evolução no tempo, o que
não é viável numa planilha.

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

Os dados vêm da **Série Histórica de Preços de Combustíveis** da ANP, dado
aberto sob licença CC-BY:
<https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis>.
Usamos os sete arquivos semestrais de combustíveis automotivos de 2023.1 a
2026.1 (cerca de 516 MB de CSV). Cada linha é uma coleta: o preço de um
produto num posto numa data. Depois da limpeza restam 3.029.571 coletas, em
939 dias (42 meses), 27 UFs e 461 municípios, de seis produtos: gasolina,
gasolina aditivada, etanol, diesel, diesel S10 e GNV. Com esse volume, todas
as vistas mostram dados agregados.

O mapa usa a malha das UFs da API de malhas do IBGE
(<https://servicodados.ibge.gov.br/api/docs/malhas?versao=3>).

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

Atributos derivados: o mês da coleta; o preço médio e o número de coletas de
cada grupo; a faixa de preço (R$ 0,10) e o percentual de coletas por faixa; a
mediana e os percentis 10 e 90; e o **desvio da média nacional**, isto é,
quanto o preço de uma UF fica acima ou abaixo da média do país no mesmo
período, em %. Este último é divergente, com ponto médio em zero.

Descartamos as colunas que identificam o posto (nome, CNPJ e endereço), porque
nenhuma pergunta é sobre postos individuais, e o preço de compra, que está
vazio em todo o período.

### 2.3 Preparação

Um script executado uma única vez, antes da distribuição
(`scripts/prepara-dados.mjs`, com DuckDB), empacota os dados:
- seleciona as colunas;
- converte data e preço;
- descarta as linhas sem preço válido (9.114 de 3.038.685, ou 0,3%);
- padroniza a unidade do GNV, que vinha escrita de duas formas;
- grava um Parquet de 9 MB.

Outro script (`scripts/prepara-mapa.mjs`) acrescenta sigla, nome e região à
malha do IBGE. A aplicação não depende desses scripts em funcionamento.

Durante o uso, as transformações acontecem no navegador, por SQL no
DuckDB-Wasm:
- **filtragem** por produto, UF e período;
- **agregação** por mês, por UF e por UF × mês;
- **binning** em faixas de R$ 0,10;
- **normalização** em percentual;
- **derivação** do desvio da média nacional.

### 2.4 Limitações

- A pesquisa da ANP é uma **amostra** de postos e municípios.
- A **média nacional** é a média das coletas, portanto ponderada pelo número de
  coletas de cada UF: SP tem 218.674 coletas de gasolina, e o AC, 2.889.
- Algumas combinações de UF e mês têm **poucas coletas** (há meses com apenas
  duas coletas de gasolina numa UF; a mediana é 309).
- O **GNV** é medido em R$/m³, não pode ser comparado no mesmo eixo dos
  demais e só é coletado em 22 UFs.
- O ano de **2026** vai só até junho.
- Os dados mostram como o preço varia, mas **não as causas** da variação.

### 2.5 Tarefas

| Pergunta | Tarefa | Atributos | Vista |
|----------|--------|-----------|-------|
| P1 | identificar tendência e localizar extremos no tempo | mês, produto, preço médio | linha |
| P2 | comparar e ordenar UFs em relação a uma referência; localizar padrões geográficos | UF, região, preço médio, média nacional | barras e mapa |
| P3 | ver a distribuição e comparar duas distribuições | faixa de preço, % das coletas, mediana | histograma |
| P4 | encontrar padrões e exceções em UF × tempo | UF, região, mês, desvio da média | heatmap |

---

## 3. Interface e decisões de design

### 3.1 Apresentação da interface

![Interface do sistema](docs/img/visao-geral.jpg)

A tela segue a ordem "visão geral, zoom e filtro, detalhes sob demanda"
(Shneiderman):
- **Topo:** título, propósito e um bloco "Como usar", recolhido por padrão.
- **Barra de controles fixa:** produto, período, limpar filtros, contador de
  coletas e os filtros ativos.
- **Três indicadores:** preço médio do recorte, variação entre o primeiro e o
  último mês, e número de coletas.
- **Vistas:** a linha do tempo, em largura total; um painel da P2 com o mapa à
  esquerda e as barras à direita; o histograma ao lado; o heatmap embaixo.
- **Rodapé:** fonte e ressalvas.

Cada vista traz no subtítulo a pergunta que responde. O título é uma frase
calculada a partir da consulta, como "AC tem o maior preço médio de GASOLINA
(R$ 7,09) e AP o menor (R$ 5,73): 24% mais caro", de modo que a tela já
responde a pergunta antes de qualquer interação.

Deixamos pouco texto visível: cada vista tem uma dica curta, e o passo a passo
fica no "Como usar". Para que as interações sejam descobertas sem abri-lo, os
elementos clicáveis mudam o cursor, e as marcas ganham contorno ao passar o
mouse.

### 3.2 Visualizações

**Linha (P1).**
- **Marcas e canais:** uma linha por produto, com o mês na posição horizontal,
  o preço médio mensal na vertical (`scaleUtc` e `scaleLinear`) e o produto na
  cor.
- **Destaque:** o produto em foco tem traço mais grosso; os demais ficam
  esmaecidos.
- **Eixo sem zero:** numa linha o valor é lido pela posição, e começar do zero
  achataria as variações que a pergunta busca.
- **Rótulos diretos:** cada série é rotulada no fim, o que dispensa a legenda e
  ajuda a distinguir o verde do etanol e o vermelho do diesel.
- **GNV:** aparece sozinho, porque tem outra unidade.
- **Alternativas descartadas:**
  - barras agrupadas por mês (210 barras, e o comprimento é menos adequado
    para tendência);
  - pequenos múltiplos (perderiam a comparação no mesmo eixo).

**Barras (P2).**
- **Marcas e canais:** uma barra horizontal por UF, com o comprimento
  representando o preço médio no período.
- **Ordem e orientação:** ordenadas por valor, porque a tarefa é de ranking, e
  horizontais pelos 27 rótulos.
- **Escala:** `scaleLinear` a partir de zero, para que o comprimento seja
  proporcional ao valor.
- **Contexto:** as diferenças são pequenas perto do valor total (R$ 5,73 a
  R$ 7,09 na gasolina), por isso cada barra mostra o valor, e uma linha
  tracejada marca a média nacional.
- **Alternativa descartada:** usar só um mapa para P2. Cor e área são menos
  precisas que comprimento (Munzner; Cleveland e McGill), e os estados grandes
  dominariam a leitura.

**Mapa (P2).**
- **Papel:** fica no mesmo painel das barras, como vista de navegação. As
  barras dão o valor exato; o mapa mostra a vizinhança, como os blocos
  regionais (o Norte caro na gasolina, por exemplo). Também permite
  selecionar a UF clicando no território.
- **Marcas e canais:** cada UF é uma área, e a cor representa o desvio da média
  nacional no período, com a mesma escala do heatmap.
- **Projeção:** cônica equivalente de Albers (`d3.geoConicEqualArea`), que
  preserva as áreas.
- **Sem coleta:** UFs sem coleta ficam em cinza claro.
- **Leitura regional:** uma nota abaixo do mapa indica a região mais cara e a
  mais barata.
- **Custo:** estados pequenos são difíceis de clicar, mas as barras oferecem a
  mesma seleção.

**Histograma (P3).**
- **Marcas e canais:** barras contíguas, uma por faixa de R$ 0,10, com a
  altura indicando o percentual das coletas.
- **Faixas e eixo:** as faixas são alinhadas aos centavos, e o eixo tem o mesmo
  domínio em qualquer filtro do produto, para que os recortes sejam
  comparáveis. Numa primeira versão, 30 faixas de largura livre criavam um
  padrão serrilhado artificial.
- **Comparação com o Brasil:** a UF selecionada aparece como contorno laranja
  sobre o Brasil, em cinza, com as medianas tracejadas.
- **Por que percentual:** SP sozinha tem 28% das coletas de gasolina, então só
  o percentual torna as distribuições comparáveis.
- **Alternativas descartadas:** o boxplot e a curva de densidade esconderiam o
  pico de preços terminados em ,99 (Percurso 2).

**Heatmap (P4).**
- **Marcas e canais:** uma célula por UF × mês, com as UFs agrupadas por
  região.
- **Por que cor:** como as duas posições já estão ocupadas, o valor vai para a
  cor; o valor exato fica no tooltip.
- **Dois modos:**
  - **desvio da média nacional do mês** (padrão): escala divergente
    roxo–verde (ColorBrewer PRGn), com cinza no zero. Remove a alta comum a
    todas as UFs e responde diretamente a P4;
  - **preço médio:** Viridis invertida, em que o mais escuro é o mais caro.
- **Domínio fixo:** o domínio de cor é fixo por produto, para que a mesma cor
  signifique sempre o mesmo valor.
- **Sem coleta:** as células sem coleta têm legenda própria.
- **Alternativa descartada:** 27 linhas, uma por UF, que ficariam ilegíveis.

### 3.3 Cores

Cada cor tem um único significado:
- **paleta Tableau:** produtos, só na linha;
- **cinza:** elementos sem destaque;
- **laranja:** a UF selecionada no mapa, nas barras, no histograma e no
  heatmap;
- **roxo–verde:** desvio da média, no mapa e no heatmap;
- **Viridis:** preço médio, no modo alternativo do heatmap.

O laranja foi retirado da paleta dos produtos para significar só seleção.
Viridis e ColorBrewer foram escolhidas por serem perceptualmente ordenadas e
evitarem o arco-íris.

Aceitamos uma ambiguidade: roxo e verde aparecem também na linha (diesel S10
e etanol). Como o mapa e o heatmap têm legenda própria e não mostram produtos,
isso não atrapalha a leitura.

### 3.4 Interações e coordenação

A coluna "Tipo" segue a taxonomia de interações de Bertini, vista em aula.

| Interação | Tipo | Pergunta | Efeito |
|-----------|------|----------|--------|
| Escolher o produto (menu ou legenda da linha) | filtragem | P1–P4 | todas as vistas passam a mostrar o produto |
| Escolher o período (botões de ano ou arrastar sobre a linha) | filtragem | P2–P4 | mapa, barras, histograma, heatmap e indicadores são recalculados |
| Clicar num estado, numa barra, no nome de uma UF ou numa linha do heatmap | seleção | P1, P3, P4 | a UF fica laranja no mapa, nas barras e no heatmap; a linha, o histograma e os indicadores passam a mostrá-la |
| Alternar entre desvio e preço no heatmap | mudança de codificação | P4 | troca a escala divergente pela sequencial |
| Passar o mouse sobre as marcas | detalhes sob demanda | todas | tooltip com os valores exatos |
| Remover um filtro ou limpar todos | filtragem | — | volta à visão geral |

As cinco vistas leem um único estado, com produto, UF e período, que
correspondem às facetas do modelo Where–What–When: a UF é o *onde*, o produto
o *o quê* e o período o *quando*. Fixar duas facetas responde sobre a
terceira. Com produto e período fixos, o mapa e as barras mostram onde é mais
caro; com produto e UF fixos, a linha mostra quando o preço mudou.

Cada vista ignora a parte do estado que ela controla: o mapa, as barras e o
heatmap destacam a UF em vez de se filtrarem por ela, e a linha mostra sempre
o período inteiro, já que é nela que ele é escolhido. Não incluímos zoom nem
animações decorativas; as únicas animações são transições curtas que mostram
o efeito de cada filtro.

---

## 4. Implementação

A aplicação usa Vite e TypeScript, com D3.js para as visualizações e
DuckDB-Wasm para as consultas. Tudo roda no navegador: o Vite apenas compila
e serve os arquivos estáticos, sem nenhum processamento de dados no servidor.

```
src/
  main.ts        layout, estado compartilhado, indicadores e filtros ativos
  db.ts          inicialização do DuckDB-Wasm e função de consulta
  queries.ts     estado de filtro e uma consulta SQL por vista
  colors.ts      paleta e escalas de cor
  scales.ts      margin convention e formatação
  tooltip.ts     tooltip compartilhado
  views/         lineChart.ts, mapChart.ts, barChart.ts, histogram.ts, heatmap.ts
scripts/         prepara-dados.mjs (CSV → Parquet), prepara-mapa.mjs (malha do IBGE)
public/data/     precos.parquet, ufs.geojson
```

**Fluxo.** Ao abrir a página, o DuckDB-Wasm carrega o Parquet numa tabela em
memória. A partir daí, o ciclo é sempre o mesmo:

```
interação → estado {produto, uf, periodo} → consultas SQL → resultado agregado → vistas D3
```

Filtragem e agregação são feitas por SQL. Em JavaScript ficam só cálculos
sobre o resultado já agregado, como as frases dos títulos e o desvio exibido
no mapa.

**Consultas.** Todas as consultas usam uma função que monta o `WHERE` a partir
do estado, e cada vista indica quais filtros ignora. Por exemplo, a consulta
do heatmap compara o preço médio de cada UF com a média nacional do mesmo
mês:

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

**Visualizações.**
- As vistas com eixos seguem a *margin convention*.
- Todas atualizam as marcas com `selection.data(...).join(...)` e chaves
  estáveis.
- O recorte de período usa `d3.brushX`, ajustado a meses inteiros.
- O mapa usa `d3.geoConicEqualArea` e `d3.geoPath`.
- As legendas são geradas a partir das mesmas escalas de cor das marcas.

As instruções de execução e de uso estão no `README.md`.

---

## 5. Exemplos de uso

### Percurso 1 — Quando o diesel disparou? (P1)

1. **Ao abrir o sistema**, o título da linha informa que a gasolina passou de
   R$ 5,04 (jan/23) para R$ 6,66 (jun/26), uma alta de 32%. Os rótulos mostram
   o diesel S10 (R$ 7,12) acima da gasolina em junho de 2026, depois de um
   salto no início do ano.
2. **Clicamos em "DIESEL S10"** na legenda e **selecionamos 2026**. O
   indicador mostra +15,6% entre janeiro (R$ 6,16) e junho (R$ 7,12).
3. **Passamos o mouse sobre abril de 2026:** o tooltip mostra o pico, com o
   diesel S10 a R$ 7,47 e a gasolina a R$ 6,76.

![Percurso 1](docs/img/p1-diesel-2026.jpg)

Comparando fevereiro e março no tooltip, vê-se a maior variação mensal da
série: o diesel S10 passou de R$ 6,15 para R$ 7,08 (+15%) num único mês, chegou
ao pico em abril e recuou parcialmente. Para quem orça uma frota, o custo do
diesel mudou de patamar num único trimestre.

### Percurso 2 — Abastecer em SP é mais barato? (P2 e P3)

1. **Com a gasolina, escolhemos 2025.** O mapa aponta o Norte como a região
   mais cara (9% acima da média). As barras mostram AC como o estado mais caro
   (R$ 7,67) e PI como o mais barato (R$ 5,93), com média nacional de R$ 6,25.
2. **Clicamos em SP no mapa.** O estado ganha contorno laranja, e a barra de SP
   aparece em 24º lugar entre 27 UFs. O indicador mostra R$ 6,09, ou 2,5%
   abaixo da média.
3. **No histograma**, a distribuição de SP fica à esquerda da do Brasil. A
   mediana de SP é R$ 5,99, R$ 0,20 abaixo da nacional, e 80% das coletas
   ficam entre R$ 5,69 e R$ 6,47.

![Percurso 2](docs/img/p2-sp-2025.jpg)

SP está entre as gasolinas mais baratas (o AC é 26% mais caro), e seus preços
são mais concentrados que os do Brasil. O histograma também revelou picos nas
faixas terminadas em ,90–,99: conferindo nos dados, 61% dos preços de
gasolina terminam em 9 centavos, um caso típico de preço psicológico.

### Percurso 3 — As diferenças regionais se mantêm? (P4)

1. **Com a gasolina e o período completo**, o heatmap mostra uma faixa roxa
   contínua no Norte (AC, AM, RO, RR) nos 42 meses. Sudeste, Sul e
   Centro-Oeste ficam próximos da média. O AC foi a UF mais cara em 33 dos 42
   meses, em média 19% acima da média nacional.

![Percurso 3 — gasolina](docs/img/p3-heatmap-gasolina.jpg)

2. **Trocamos para etanol**, e o padrão muda de lugar. O AP passa a ser o mais
   caro (+26%), e os estados produtores ficam abaixo da média: MT (−10%), SP
   (−9%), MS (−6%), MG (−4%) e GO (−3%).

![Percurso 3 — etanol](docs/img/p3-heatmap-etanol.jpg)

As diferenças entre UFs são estáveis no tempo, mas o mapa delas depende do
combustível. Isso responde P4 e mostra o valor da coordenação pelo produto.

---

## 6. Discussão final

### Como o sistema atende às tarefas

| Pergunta | Avaliação | Comentário |
|----------|-----------|------------|
| P1 | atendida | a linha, o brush e o tooltip mostram a tendência e os picos |
| P2 | atendida | o ranking com valores e média nacional responde diretamente; o mapa mostra os blocos regionais |
| P3 | atendida | o histograma em percentual compara a UF com o Brasil |
| P4 | parcialmente | o padrão é claro, mas células com poucas coletas aparecem como as demais, sem aviso |

### Limitações

**Dos dados** (seção 2.4): amostragem, média nacional ponderada pelo número de
coletas, lacunas do GNV, 2026 incompleto e ausência das causas.

**Do sistema:**
- os eixos de mês e de UF não têm título;
- a linha indica a UF selecionada só no título, sem o laranja;
- não há anotações explicando os picos;
- no mapa, os estados pequenos são difíceis de clicar, e a cor só permite uma
  leitura aproximada.

### Possíveis melhorias

Sinalizar as células com poucas coletas; incluir a razão entre o preço do
etanol e o da gasolina por UF, que indica onde o etanol compensa para frotas
flex; permitir comparar várias UFs; e descer ao nível de município.

### Aprendizados

- **Dados:** a forma de calcular a média nacional muda o que se entende por
  "estado caro". E a largura das faixas do histograma, que parecia detalhe
  técnico, criou um padrão falso na primeira versão.
- **Interação:** o ganho veio mais da coordenação do que da quantidade de
  interações. Um estado único, em que cada vista declara o que ignora, deixou
  o sistema previsível, e tratar casos sem dados também se mostrou parte do
  design.
- **Design:** partir das perguntas mudou escolhas concretas: o desvio em vez do
  preço absoluto no heatmap, o percentual em vez da contagem no histograma, e
  o eixo com zero nas barras mas não na linha.

---

## Referências

- MUNZNER, T. *Visualization Analysis and Design*. CRC Press, 2015.
- CLEVELAND, W.; McGILL, R. Graphical Perception. *Journal of the American
  Statistical Association*, 1984.
- SHNEIDERMAN, B. The Eyes Have It. *IEEE Symposium on Visual Languages*, 1996.
- BERTINI, E. (2020), taxonomia de interações citada nos slides de Interações e Vistas Múltiplas.
- HARROWER, M.; BREWER, C. A. ColorBrewer.org: An Online Tool for Selecting
  Colour Schemes for Maps. *The Cartographic Journal*, 40(1), 2003.
- ANP. Série Histórica de Preços de Combustíveis. Dados abertos, 2023–2026.
- IBGE. API de Malhas Geográficas, versão 3 (malha das Unidades da Federação).
- Slides da disciplina de Visualização de Dados, Prof. Marcos Lage, IC-UFF.
