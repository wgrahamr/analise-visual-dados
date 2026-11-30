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

## O que o sistema oferece

Quatro visualizações coordenadas (*linked views*):

- **Linha** — evolução do preço médio mensal, uma linha por produto (R$/litro).
- **Barras** — ranking das UFs pelo preço médio do produto em foco (escala do zero).
- **Histograma** — distribuição dos preços de revenda (binning feito no DuckDB).
- **Heatmap** — preço médio por UF × mês (escala de cor sequencial, *colorblind-safe*).

Interações: seletor de produto, clique numa UF para filtrar as demais vistas,
*brush* na linha do tempo para recortar o período, e botão para limpar os filtros.

---

## Requisitos

- **Node.js 18+** (desenvolvido com Node 22) e **npm**.
- Navegador moderno com suporte a WebAssembly (Chrome, Firefox, Edge).
- Acesso à internet na primeira execução (o DuckDB-Wasm é carregado via CDN).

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

**Limitações dos dados** (relevantes para a interpretação):
- O **GNV é medido em R$/m³**; os demais produtos em R$/litro. Por isso o GNV não é
  comparado no mesmo eixo dos demais.
- A coluna de **preço de compra é ~99% vazia**, por isso é descartada (não há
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

## Estrutura do projeto

```
analise-visual-dados/
  index.html                  # ponto de entrada
  package.json                # dependências e scripts
  vite.config.ts              # config do Vite (DuckDB-Wasm)
  scripts/prepara-dados.mjs   # CSV -> Parquet (seleção de colunas + tipos)
  data-raw/                   # CSVs crus da ANP (fonte)
  public/data/precos.parquet  # dado processado que a aplicação carrega
  src/
    main.ts                   # layout, estado e coordenação das vistas
    db.ts                     # init do DuckDB-Wasm + helper de consulta
    queries.ts                # consultas SQL (agregação, ranking, binning)
    colors.ts                 # paleta dos produtos
    scales.ts                 # utilitários (margens, formatação)
    style.css                 # estilos da interface
    views/
      lineChart.ts            # Vista A — linha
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