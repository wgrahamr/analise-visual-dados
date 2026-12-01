# Preços de Combustíveis no Brasil (ANP) — Sistema de *Visual Analytics*

Sistema web interativo de análise visual dos preços de revenda de combustíveis no
Brasil, a partir da série histórica da **ANP**. Permite explorar a evolução
temporal, a distribuição e as diferenças regionais dos preços por meio de
visualizações coordenadas.

> Este repositório faz parte do trabalho **Sistema de Análise Visual de Dados**
> da disciplina de **Visualização de Dados** da **Universidade Federal
> Fluminense (UFF)**.

A aplicação executa **inteiramente no navegador**: o carregamento, a consulta e a
transformação dos dados são feitos com **DuckDB-Wasm**, e as visualizações são
construídas com **D3.js**. Não há servidor de aplicação nem banco remoto — apenas
um servidor estático serve os arquivos.

---

## Propósito, público e perguntas

**Público:** analistas de preço e gestores de frota que precisam decidir em quais
estados abastecer, como orçar o gasto com combustível e quais regiões acompanhar.

| # | Pergunta | Tarefa abstrata | Vista |
|---|----------|-----------------|-------|
| P1 | Como o preço de cada combustível evoluiu entre 2023 e 2026? | identificar tendência | Linha |
| P2 | Quais UFs pagam mais caro e quão longe estão da média nacional? | comparar / ordenar | Barras |
| P3 | Os preços de uma UF são homogêneos ou dispersos, e diferem do Brasil? | ver distribuição / comparar | Histograma |
| P4 | As diferenças entre UFs são estáveis ao longo do tempo? | padrão UF × tempo, outliers | Heatmap |

## O que o sistema oferece

KPIs no topo (preço médio do recorte com contexto, variação no período, nº de
coletas) e cinco visualizações coordenadas (*linked views*):

- **Linha (P1)** — preço médio mensal, uma linha por produto do mesmo grupo de
  unidade (R$/litro; o GNV, em R$/m³, aparece sozinho). Rótulos diretos e tooltip.
- **Mapa (P2)** — coroplético das UFs (`d3-geo`, projeção cônica equivalente),
  colorido pelo desvio da média nacional no período, com a mesma escala do
  heatmap. Vista de navegação: clique no estado para selecionar a UF.
- **Barras (P2)** — ranking das UFs pelo preço médio no período (escala do zero),
  com linha de referência da média nacional e valores escritos nas barras.
- **Histograma (P3)** — % das coletas por faixa de R$ 0,10 (binning no DuckDB);
  Brasil em cinza e a UF selecionada sobreposta em laranja, com as medianas.
- **Heatmap (P4)** — UF × mês, agrupado por região. Dois modos: desvio da média
  nacional do mês (escala divergente) ou preço médio (sequencial). Escala de cor
  fixa por produto e legenda sempre visível.

Interações (cada uma gera novas consultas SQL e atualiza todas as vistas):

| Interação | Tarefa | Efeito visual |
|-----------|--------|---------------|
| Menu de produto / clique na legenda da linha | trocar o foco (P1–P4) | todas as vistas mostram o produto |
| Botões de ano / *brush* na linha do tempo | filtrar período (P2–P4) | mapa, barras, histograma, heatmap e KPIs recalculados; seleção visível na linha |
| Clique num estado do mapa, numa barra, nome de UF ou linha do heatmap | selecionar UF (P1, P3, P4) | UF em laranja em todas as vistas; linha e histograma da UF |
| Alternar "desvio / preço" no heatmap | mudar codificação (P4) | troca escala divergente ↔ sequencial |
| Hover em qualquer marca | detalhes sob demanda | tooltip com valor, nº de coletas e desvio |
| ✕ nos chips / "Limpar filtros" | desfazer filtros | volta ao overview |

---

## Requisitos

- **Node.js 20.19+ ou 22.12+** (exigência do Vite 8; testado com Node 26) e **npm**.
- Navegador moderno com suporte a WebAssembly (Chrome, Firefox, Edge).
- Não precisa de internet: o DuckDB-Wasm é servido localmente pelo Vite a partir
  de `node_modules`.

---

## Dados

Fonte oficial: **ANP — Série Histórica de Preços de Combustíveis** (licença CC-BY):
<https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis>

Usamos o arquivo **semestral de Combustíveis Automotivos** (gasolina, etanol,
diesel e GNV num mesmo arquivo), recorte **2023.1 a 2026.1** (7 arquivos `.csv`).

Os CSVs crus ficam em `data-raw/` (incluídos no repositório) e **não** são servidos
pelo navegador. A partir deles é gerado um único `public/data/precos.parquet`
(enxuto, só as colunas usadas, também já incluído), que é o arquivo efetivamente
carregado pela aplicação.

**Malha das UFs (mapa):** API de Malhas do IBGE, versão 3, qualidade mínima
(<https://servicodados.ibge.gov.br/api/docs/malhas?versao=3>). O arquivo já
processado está em `public/data/ufs.geojson` (~100 KB). Para regenerá-lo, baixe
o GeoJSON de
`https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo%2Bjson&qualidade=minima&intrarregiao=UF`
e rode `npm run prepara-mapa -- <arquivo-baixado>`.

**Cobertura:** 3.029.571 coletas, 27 UFs, 461 municípios, jan/2023 a jun/2026,
6 produtos (gasolina, gasolina aditivada, etanol, diesel, diesel S10, GNV).

**Limitações dos dados** (relevantes para a interpretação):
- A pesquisa é uma **amostra** de postos e municípios, não o universo de postos.
- A **média nacional** é a média das coletas, logo ponderada pelo nº de coletas
  de cada UF (SP tem ~75× mais coletas que AC).
- O **GNV é medido em R$/m³**; os demais produtos em R$/litro. Por isso o GNV não é
  comparado no mesmo eixo dos demais. Ele também só é coletado em 22 UFs.
- **2026 está incompleto** (até junho).
- A coluna de **preço de compra está vazia** em todo o recorte, por isso é descartada (não há
  análise de margem compra × venda).

---

## Como executar

### 1. Instalar as dependências

```bash
npm install
```

### 2. Rodar em modo de desenvolvimento

Os dados (os CSVs da ANP e o `precos.parquet` já processado) acompanham o
repositório, então basta iniciar a aplicação:

```bash
npm run dev
```

Acesse o endereço exibido no terminal (por padrão <http://localhost:5173>).

> **Regenerar os dados (opcional):** caso troque ou acrescente CSVs em `data-raw/`,
> rode `npm run prepara-dados` para gerar novamente o `public/data/precos.parquet`.

## Como usar

A primeira carga leva alguns segundos (o DuckDB-Wasm carrega os 3 milhões de
preços na memória do navegador). Depois disso:

1. **Escolha o produto** no menu do topo ou clicando na legenda do gráfico de
   linha. Todas as vistas passam a mostrar esse produto.
2. **Recorte o período** com os botões de ano ou **arrastando sobre o gráfico de
   linha**. Clicar fora da seleção desfaz o recorte.
3. **Selecione uma UF** clicando num estado do mapa, numa barra ou numa linha do
   heatmap. A UF fica laranja em todas as vistas, e a linha, o histograma e os
   indicadores passam a mostrar os dados dela. Clique de novo para desmarcar.
4. **No heatmap**, alterne entre "Desvio da média nacional" e "Preço médio".
5. **Passe o mouse** sobre linhas, estados, barras, faixas e células para ver os
   valores exatos e o número de coletas.
6. Os **filtros ativos** aparecem na barra fixa do topo, junto com o contador de
   coletas; o **✕** remove cada filtro e **Limpar filtros** volta à visão geral.

## Estrutura do projeto

```
analise-visual-dados/
  index.html                  # ponto de entrada
  package.json                # dependências e scripts
  vite.config.ts              # config do Vite (DuckDB-Wasm)
  scripts/prepara-dados.mjs   # CSV -> Parquet (seleção de colunas + tipos)
  scripts/prepara-mapa.mjs    # malha do IBGE -> GeoJSON com sigla, nome e região
  data-raw/                   # CSVs crus da ANP (fonte)
  public/data/precos.parquet  # dado processado que a aplicação carrega
  public/data/ufs.geojson     # malha das UFs usada pelo mapa
  src/
    main.ts                   # layout, estado e coordenação das vistas
    db.ts                     # init do DuckDB-Wasm (bundle local) + helper de consulta
    queries.ts                # estado de filtro + uma consulta SQL por vista
    colors.ts                 # paleta (produtos, neutro, acento, escalas do heatmap)
    scales.ts                 # margin convention, SVG responsivo, formatação pt-BR
    tooltip.ts                # tooltip compartilhado (detalhes sob demanda)
    style.css                 # estilos da interface
    views/
      lineChart.ts            # Vista A — linha
      mapChart.ts             # Vista E — mapa das UFs (d3-geo)
      barChart.ts             # Vista B — barras por UF
      histogram.ts            # Vista C — histograma
      heatmap.ts              # Vista D — UF × mês
```

---

## Tecnologias

- [D3.js](https://d3js.org/) — construção das visualizações.
- [DuckDB-Wasm](https://duckdb.org/docs/api/wasm/overview) — consulta e
  transformação dos dados no navegador.
- [Vite](https://vite.dev/) + TypeScript — ambiente de build e desenvolvimento.