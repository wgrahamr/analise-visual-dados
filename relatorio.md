# Relatório — Preços de Combustíveis no Brasil (ANP)

**Disciplina:** Visualização de Dados — Universidade Federal Fluminense (UFF)
**Trabalho 02:** Sistema de *Visual Analytics*
**Integrantes:** *(preencher)*

![Visão geral do sistema](docs/img/visao-geral.jpg)

---

## 1. Introdução

### Propósito

O sistema mostra **onde e quando o combustível fica mais caro no Brasil**. Ele
compara a evolução dos preços, as diferenças regionais e a dispersão de
3.029.571 preços de revenda coletados pela ANP entre jan/2023 e jun/2026.

### Público pretendido

**Analistas de preço e gestores de frota.** São pessoas que precisam decidir em
quais estados abastecer, como orçar o gasto anual com combustível e quais
regiões acompanhar de perto. A decisão típica é: *"quanto devo reservar para
diesel no próximo semestre e em quais UFs a minha frota paga mais caro?"*

### Motivação

Combustível é um dos maiores custos de transporte e logística, e o preço varia
muito entre estados e ao longo do tempo. A ANP publica esses dados
abertamente. Mas cada semestre ocupa ~75 MB de CSV, com uma linha por coleta,
o que torna impossível explorar os dados em planilha. A pergunta "a minha UF é
cara?" exige agregar milhões de linhas, comparar com uma referência (a média
nacional) e olhar a evolução no tempo, tudo ao mesmo tempo. Um sistema com
vistas coordenadas resolve isso no navegador, sem servidor.

### Perguntas de análise

| # | Pergunta | Vista principal |
|---|----------|-----------------|
| **P1** | Como o preço de cada combustível evoluiu entre 2023 e 2026, e quando ocorreram as maiores variações? | Linha |
| **P2** | Quais UFs pagam mais caro e quão longe estão da média nacional? | Barras |
| **P3** | Os preços de uma UF são homogêneos ou dispersos, e diferem do Brasil? | Histograma |
| **P4** | As diferenças entre UFs são estáveis ao longo do tempo? | Matriz UF × mês |

As perguntas são referenciadas como P1–P4 no restante do texto e na própria
interface: cada vista traz a sua pergunta no subtítulo.

---

## 2. Dados e tarefas

### 2.1 Fonte

ANP — **Série Histórica de Preços de Combustíveis**, dados abertos sob licença
**CC-BY**. Usamos os arquivos semestrais de *Combustíveis Automotivos* de
2023.1 a 2026.1 (7 arquivos CSV, ~516 MB):
<https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis>

### 2.2 Abstração dos dados

**Tipo de conjunto:** tabela. Cada **item** é uma coleta: o preço de um produto
num posto, numa data. São **3.029.571 itens**, de 939 dias distintos, em 42
meses, 27 UFs e 461 municípios.

Esse volume está muito acima do que uma vista consegue mostrar (uma tela tem
de 4 mil a 10 milhões de pixels, e cada vista ocupa uma fração disso). Por
isso, **toda vista mostra dados agregados** (Pilar 2).

| Atributo | Coluna original | Tipo | Estrutura | Semântica | Cardinalidade | Uso |
|----------|-----------------|------|-----------|-----------|---------------|-----|
| `regiao` | Regiao - Sigla | categórico | sem ordem | espacial | 5 | agrupar as linhas do heatmap |
| `uf` | Estado - Sigla | categórico | sem ordem | espacial | 27 | barras, heatmap, filtro de UF |
| `municipio` | Municipio | categórico | sem ordem | espacial | 461 | só a contagem de cobertura |
| `produto` | Produto | categórico | sem ordem | — | 6 | produto em foco; cor das linhas |
| `data` | Data da Coleta | temporal | sequencial | temporal | 939 dias / 42 meses | eixo do tempo; filtro de período |
| `valor_venda` | Valor de Venda | quantitativo | sequencial | — | contínuo, R$ 2,39 a R$ 9,99 (em centavos) | **métrica principal** |
| `unidade` | Unidade de Medida | categórico | sem ordem | — | 2 (R$/litro, R$/m³) | separar o GNV dos demais |
| `bandeira` | Bandeira | categórico | sem ordem | — | 58 | mantido no Parquet; não usado |

**Colunas descartadas:**
- Revenda, CNPJ e endereço completo (rua, número, complemento, bairro, CEP):
  identificam o posto, e nenhuma pergunta é sobre postos individuais.
- Valor de Compra: está **vazio em 100%** das linhas do recorte.

**Atributos derivados (calculados por SQL no navegador):**

| Atributo derivado | Tipo | Estrutura | Como é obtido | Vista |
|-------------------|------|-----------|---------------|-------|
| mês | ordinal temporal | sequencial | `date_trunc('month', data)` | linha, heatmap |
| preço médio | quantitativo | sequencial | `avg(valor_venda)` por grupo | linha, barras, heatmap, KPIs |
| nº de coletas | quantitativo | sequencial | `count(*)` | tooltips, contador, KPIs |
| faixa de preço | ordinal | sequencial | faixas de R$ 0,10 (≈57 faixas para gasolina) | histograma |
| % das coletas | quantitativo | sequencial | contagem da faixa ÷ total do recorte | histograma |
| mediana, P10, P90 | quantitativo | sequencial | `median`, `quantile_cont` | histograma |
| desvio da média nacional | quantitativo | **divergente** (ponto médio 0) | (preço da UF ÷ média nacional do mês − 1) × 100 | heatmap |
| variação no período | quantitativo | divergente | (último mês ÷ primeiro mês − 1) × 100 | KPIs, título da linha |

### 2.3 Preparação e transformações

A preparação acontece uma única vez, antes de usar o sistema, com
`scripts/prepara-dados.mjs`, que roda o DuckDB no Node:

1. **Seleção** das 8 colunas acima.
2. Conversão do preço (vírgula decimal → ponto) e da data (`dd/mm/aaaa`).
3. **Filtragem** das linhas sem preço válido: 9.114 de 3.038.685 (0,3%).
4. Padronização da unidade do GNV, que aparecia de duas formas (`R$ / m3` e `R$ / m³`).
5. Gravação em **Parquet** (9 MB, contra 516 MB de CSV).

Todas as demais transformações acontecem **no navegador, por SQL**, a cada
interação (`src/queries.ts`):

| Transformação | Onde | Por quê |
|---------------|------|---------|
| **Filtragem** por produto, UF e período | `where(filtro)` em todas as consultas | recorte pedido pelo usuário |
| **Agregação** mensal (`GROUP BY produto, mes`) | linha | coletas semanais e irregulares; o mês suaviza o ruído e dá 42 pontos por série |
| **Agregação** por UF (`GROUP BY uf`) | barras | uma barra por UF (27 itens) |
| **Binning** em faixas de R$ 0,10 | histograma | distribuição; a faixa é calculada em centavos inteiros para evitar erro de ponto flutuante |
| **Normalização** relativa (% das coletas) | histograma | UF e Brasil têm amostras de tamanhos muito diferentes |
| **Derivação** do desvio da média nacional | heatmap | remove a tendência comum a todas as UFs e revela o padrão regional |
| Quantis (mediana, P10, P90) | histograma | resumo robusto da dispersão |

### 2.4 Limitações dos dados

- A pesquisa da ANP é uma **amostra** de postos e municípios (461), não o universo de postos.
- A **média nacional** é a média das coletas, portanto **ponderada pelo número
  de coletas de cada UF**. SP tem ~75× mais coletas de gasolina que AC (218.674
  contra 2.889). Não é uma média "por estado".
- **Amostras pequenas:** há células UF × mês com apenas **2 coletas de
  gasolina** (a mediana é 309). No GNV, 132 das 729 células têm menos de 10
  coletas.
- O **GNV** é medido em R$/m³ (os demais em R$/litro) e só é coletado em 22 UFs.
- **2026** está incompleto (vai até junho).
- **Não há preço de compra**, então não é possível analisar margem.
- Os dados mostram **associação** entre lugar, tempo e preço, não as **causas**
  (impostos, frete, política de preços da Petrobras etc.).

### 2.5 Tarefas

| Pergunta | Tarefa abstrata (Munzner) | Atributos | Vista | Interações de apoio |
|----------|---------------------------|-----------|-------|---------------------|
| P1 | identificar **tendência**; localizar **extremos** no tempo | mês, produto, preço médio | Linha | brush de período, legenda (foco), hover |
| P2 | **comparar** e **ordenar** (ranking) com referência | UF, preço médio, média nacional | Barras | seleção de UF, filtro de período |
| P3 | ver **distribuição**; **comparar** distribuições | faixa de preço, % das coletas, mediana | Histograma | seleção de UF (sobreposição) |
| P4 | encontrar **padrões** e **outliers** em categoria × tempo | UF, região, mês, desvio / preço | Heatmap | troca de codificação, seleção de UF |

---

## 3. Interface e decisões de design

### 3.1 Organização da interface

A página segue o **mantra de Shneiderman** (visão geral → zoom e filtro →
detalhes sob demanda) e uma hierarquia de cima para baixo:

1. **Cabeçalho mínimo:** título e uma frase de propósito. Perguntas completas e
   passo a passo de uso ficam neste relatório, para não poluir a tela. Cada
   vista traz só a sua pergunta e uma dica curta de interação.
2. **Barra fixa de controles** (fica visível ao rolar a página): produto,
   período, "Limpar filtros", **contador** ("Mostrando 60.534 de 3.029.571
   coletas") e **chips dos filtros ativos**, cada um com ✕.
3. **KPIs (overview numérico):** preço médio do recorte, comparado à média
   nacional; variação do primeiro ao último mês; nº de coletas. Nenhum número
   aparece sem contexto.
4. **Linha:** overview temporal em largura total; é onde se escolhe o período.
5. **Barras e histograma**, lado a lado: comparação entre UFs e distribuição.
6. **Heatmap** em largura total: o detalhamento UF × mês.
7. **Rodapé:** fonte, cobertura e ressalvas.

Todos os títulos de vista são **títulos-conclusão**, calculados a partir do
resultado da consulta. Por exemplo: *"AC tem o maior preço médio de GASOLINA
(R$ 7,09) e AP o menor (R$ 5,73): 24% mais caro"*. Assim, a visão estática já
responde a pergunta, e a interação aprofunda.

### 3.2 Fichas das vistas

#### Vista A — Linha (P1)

- **Tarefa:** identificar a tendência e os momentos de maior variação, por produto.
- **Marcador:** linha (um item = um produto).
- **Canais:**
  - posição x = mês (temporal);
  - posição y = preço médio mensal (quantitativo);
  - matiz = produto (categórico).
  - O produto em foco tem traço mais grosso e opacidade total; os demais ficam
    esmaecidos (*pop-out* único por vista).
- **Escalas D3:** `scaleUtc` no x; `scaleLinear` no y com `.nice()`.
- **Eixo y sem zero:** em linha, o valor é lido pela **posição**, não pelo
  comprimento. Começar do zero achataria as variações, que são justamente o
  que P1 pergunta.
- **Cor:** paleta categórica (Tableau 10), sem o laranja, reservado à seleção.
  Cada série também é **rotulada diretamente** no fim da linha, com nome e
  último valor. Isso é codificação redundante: ajuda daltônicos (há verde e
  vermelho na paleta) e dispensa ir até a legenda.
- **Unidades:** o GNV (R$/m³) nunca divide eixo com os demais (R$/litro).
  Misturar unidades violaria a expressividade.
- **Alternativas descartadas:**
  - *Barras agrupadas por mês:* 42 × 5 = 210 barras; o comprimento desperdiça o
    canal de posição numa tarefa de tendência.
  - *Áreas empilhadas:* a soma de preços de produtos diferentes não tem
    significado.
  - *Pequenos múltiplos (uma linha por produto):* perderiam a comparação direta
    no mesmo eixo, que é o ponto principal de P1.

#### Vista B — Barras horizontais (P2)

- **Tarefa:** comparar e ordenar as UFs e ver a distância até a média nacional.
- **Marcador:** barra (um item = uma UF).
- **Canais:**
  - comprimento = preço médio no período (quantitativo; o canal mais preciso
    disponível depois da posição);
  - posição y = UF (categórico), **ordenada por valor**, porque a tarefa é de
    ranking.
- **Escalas D3:** `scaleLinear` com domínio **[0, máx]**, já que o comprimento
  precisa ser proporcional ao valor; `scaleBand` no y.
- **Barras horizontais** porque são 27 rótulos.
- **Cor:** cinza neutro; a UF selecionada em **laranja de acento**.
- **Contexto:**
  - linha tracejada da **média nacional**;
  - **valor escrito na ponta** de cada barra, já que as diferenças entre UFs
    (R$ 5,73 a R$ 7,09) são pequenas perto do comprimento total.
- **Alternativas descartadas:**
  - *Mapa coroplético:* área e luminosidade ficam abaixo de comprimento no
    ranking de efetividade (Munzner; Cleveland & McGill), e estados grandes
    (AM, PA, MT) dominariam a leitura. O mapa seria uma vista de navegação, não
    de comparação.
  - *Gráfico de pontos (dot plot) com eixo sem zero:* ampliaria as diferenças.
    Mantivemos as barras pela honestidade do comprimento, compensando com os
    rótulos de valor.
  - *Ordem alfabética:* facilitaria achar uma UF, mas esconderia o ranking. A
    busca por nome fica coberta pelo heatmap, que é ordenado por região e nome.

#### Vista C — Histograma (P3)

- **Tarefa:** ver a distribuição dos preços e comparar a UF com o Brasil.
- **Marcador:** barra contígua por faixa (um item = uma faixa de preço).
- **Canais:** posição x = faixa de preço (quantitativo); comprimento y = % das
  coletas na faixa.
- **Escalas D3:**
  - `scaleLinear` no x, com **domínio fixo por produto** (do menor ao maior
    preço do conjunto), para que filtros não "mexam" no eixo;
  - `scaleLinear` no y, a partir do zero.
- **Faixas:** largura igual de **R$ 0,10**, alinhada em múltiplos de 10
  centavos. Como os preços são registrados em centavos, faixas de largura
  arbitrária (por exemplo, 30 faixas entre o mínimo e o máximo) teriam 9 ou 10
  valores possíveis cada e gerariam um "pente" artificial.
- **Comparação UF × Brasil:**
  - o Brasil aparece em barras cinza (contexto);
  - a UF selecionada é sobreposta como **contorno em degrau laranja**;
  - as medianas aparecem como linhas tracejadas.
  - Usamos **%** e não contagem, porque SP sozinha tem 28% das coletas de
    gasolina, e contagens absolutas não seriam comparáveis.
- **Alternativas descartadas:**
  - *Boxplot:* resumiria demais, e esconderia o pico de preços terminados em
    ,99 (ver Percurso 2).
  - *Curva de densidade (KDE):* suavizaria esse mesmo pico, que é real.
  - *Dois histogramas lado a lado:* obrigariam a comparar de memória; a
    sobreposição usa uma escala comum, alinhada.

#### Vista D — Matriz / heatmap UF × mês (P4)

- **Tarefa:** encontrar padrões (quem é sistematicamente caro ou barato) e
  outliers ao longo do tempo.
- **Marcador:** célula de área (um item = um par UF × mês).
- **Canais:**
  - posição y = UF, agrupada por região (proximidade induz agrupamento) e
    separada por linhas finas;
  - posição x = mês;
  - **cor = valor**.
- **Por que cor aqui:** com 27 UFs × 42 meses = 1.134 células, a posição já
  está ocupada por UF e mês. O heatmap serve a padrões globais, não à leitura
  precisa (Pilar 4). O valor exato está no tooltip.
- **Dois modos** (mudança de codificação):
  - **Desvio da média nacional do mês** (padrão): escala **divergente** PRGn
    (ColorBrewer), com cinza claro no 0. Roxo = mais caro, verde = mais barato.
    O domínio é simétrico, `[−máx, 0, +máx]`, via `scaleDiverging`. Esse modo
    remove a alta comum a todas as UFs, que no modo absoluto domina a cor, e
    responde diretamente a P4.
  - **Preço médio:** escala **sequencial** Viridis invertida (mais escuro = mais
    caro), via `scaleSequential`.
- **Domínio de cor fixo por produto** (todo o período): a mesma cor significa
  sempre o mesmo valor, qualquer que seja o filtro aplicado.
- **Sem coleta:** células sem dados aparecem em cinza claríssimo, com entrada na
  legenda. Sem isso, a ausência de dados se confundiria com o fundo.
- **Alternativas descartadas:**
  - *Uma linha por UF (27 séries):* viraria um "espaguete".
  - *Mapa animado mês a mês:* exigiria comparar de memória entre quadros.
  - *Escala vermelho–azul:* o vermelho colidiria com o diesel e com o acento
    laranja; o PRGn também evita o par vermelho–verde.
  - *Arco-íris:* proibido para dados quantitativos.

### 3.3 Cores

Cada cor tem **um único significado** em todo o painel (aula 11):

| Cor | Significado | Onde |
|-----|-------------|------|
| Azul, verde-água, verde, vermelho, roxo, marrom | produto (categórico, máx. 5 por gráfico) | linha, legenda |
| Cinza neutro | marca "comum", sem destaque | barras, histograma do Brasil |
| **Laranja** `#f28e2b` | **UF selecionada** | barras, rótulos de UF, contorno do heatmap, histograma, chip de filtro |
| Cinza-escuro tracejado | referência (média nacional, medianas) | barras, histograma |
| Viridis invertida | preço (sequencial) | heatmap, modo preço |
| Roxo ↔ cinza ↔ verde (PRGn) | desvio da média (divergente) | heatmap, modo desvio |
| Grafite | controle ativo (botão de período, modo do heatmap) | controles |

As escalas contínuas são interpoladas em espaço perceptualmente uniforme
(Viridis e ColorBrewer). **Ambiguidade residual:** roxo e verde aparecem no
heatmap (desvio) e na linha (diesel S10 e etanol). Aceitamos o *trade-off*
porque o heatmap tem legenda própria e não mostra produtos.

### 3.4 Interações (taxonomia de Bertini)

| Interação | Manipula | Método | Pergunta | Efeito visual |
|-----------|----------|--------|----------|---------------|
| Menu de produto / clique na legenda | Dados | Filtragem (produto em foco) | P1–P4 | todas as vistas trocam de produto; a linha destaca o produto |
| Botões de ano | Dados | Filtragem por período | P2–P4 | barras, histograma, heatmap e KPIs recalculados; o brush mostra o ano |
| **Brush** na linha do tempo | Visualização → Dados | Seleção por arraste que vira filtro (meses inteiros) | P2–P4 | idem, com qualquer intervalo de meses |
| Clique em barra, rótulo de UF ou célula do heatmap | Visualização → Dados | Seleção → filtragem por UF | P1, P3, P4 | UF em laranja em todas as vistas; linha e KPIs passam a mostrar a UF; histograma sobrepõe a UF |
| Botão "Desvio / Preço" no heatmap | Mapeamento | Mudança de codificação | P4 | escala divergente ↔ sequencial |
| Hover em linha, barra, faixa ou célula | Visualização | Seleção (passar o mouse → mais informação) | todas | tooltip com valor, desvio e nº de coletas |
| ✕ nos chips / "Limpar filtros" | Dados | Remoção de filtro | — | volta ao overview |

**Arranjo espacial** (não interativo, mas decisão de design): as barras são
ordenadas por valor, e as linhas do heatmap por região e nome.

Não há interação sem tarefa: descartamos zoom geométrico, que não ajuda em
barras e matriz, e animações decorativas.

### 3.5 Coordenação entre as vistas (Where–What–When)

Um único estado `{ produto, uf, periodo }` é lido por todas as vistas. Ele
cobre as três facetas do modelo Where–What–When (aula 12): **uf** é o *where*,
**produto** e **preço** são o *what*, e **período** é o *when*. Duas facetas
fixadas filtram a terceira:

- **What + When → Where:** produto + período → ranking das UFs (barras).
- **What + Where → When:** produto + UF → evolução da UF (linha).
- **Where + When → What:** UF + período → distribuição de preços (histograma) e KPIs.

Cada vista escolhe quais partes do estado a afetam:
- As barras e o heatmap **ignoram** a UF, porque são o próprio seletor de UF;
  eles a destacam em vez de filtrar.
- A linha **ignora** o período, porque é a vista de overview onde o período é
  escolhido.

### 3.6 Trade-offs de interface

- **Texto na tela × orientação:** removemos da interface as perguntas
  completas, o "como usar" e as limitações detalhadas, para reduzir a poluição.
  O custo é depender de dicas curtas por vista. Mitigamos com um sinal visível
  de interação em todas as marcas (cursor, contorno no hover) e com os chips de
  filtro.
- **Média nacional ponderada × média por UF:** usamos a média das coletas, que
  é consistente entre barras, KPIs e heatmap, e declaramos a ponderação. Uma
  média de médias por UF daria o mesmo peso a AC e SP. As duas são legítimas,
  mas respondem perguntas diferentes.

---

## 4. Implementação

### 4.1 Estrutura

```
analise-visual-dados/
  index.html                  # ponto de entrada (Vite)
  scripts/prepara-dados.mjs   # CSV -> Parquet (seleção, tipos, limpeza)
  data-raw/                   # CSVs originais da ANP
  public/data/precos.parquet  # dado servido ao navegador (9 MB)
  src/
    main.ts        # layout, estado compartilhado, KPIs, chips, coordenação
    db.ts          # inicialização do DuckDB-Wasm + função query()
    queries.ts     # tipo Filtro + uma função SQL por vista
    colors.ts      # paleta (produtos, neutro, acento, escalas do heatmap)
    scales.ts      # margin convention, SVG responsivo, formatação pt-BR
    tooltip.ts     # tooltip compartilhado
    style.css      # layout (CSS Grid/Flexbox) e estilos
    views/
      lineChart.ts  barChart.ts  histogram.ts  heatmap.ts
```

**Tecnologias:** Vite + TypeScript, D3.js v7 (visualizações) e DuckDB-Wasm
(consultas). Não há servidor de aplicação: o Vite só serve arquivos estáticos.
Os bundles do DuckDB-Wasm são servidos a partir de `node_modules`, então a
aplicação roda até sem internet.

> *(Ajustar: citar aqui quais arquivos dos códigos de aula serviram de base.)*

### 4.2 Fluxo de dados

```
precos.parquet ──(carregado 1 vez)──► DuckDB-Wasm: tabela "precos" em memória
                                            ▲
                                            │ SQL parametrizado pelo filtro
 usuário ──clique/brush/menu──► filtro {produto, uf, periodo}
                                            │
                     atualizar() ───────────┤
                                            ▼
             queries.ts: serieMensal | rankingPorUF | distribuicao | heatmapUFMes | kpis
                                            │ linhas agregadas (dezenas a ~1.100)
                                            ▼
             views/*.update(filtro): escalas → eixos → selection.join() → transition()
```

1. `initDB()` instancia o DuckDB-Wasm num Web Worker, registra o Parquet e cria
   uma tabela em memória com as 6 colunas usadas. Isso é feito uma vez, para
   não reler o arquivo a cada interação.
2. Cada interação altera o objeto `filtro` e chama `atualizar()`. Ela dispara,
   em paralelo, as consultas de cada vista e dos KPIs.
3. Cada vista recebe **só o resultado agregado** e o desenha. Nenhuma filtragem
   é feita em JavaScript.

### 4.3 Consultas parametrizadas

Todas as consultas usam o mesmo construtor de `WHERE`. Cada vista declara quais
partes do estado a afetam:

```ts
function where(f: Filtro, opts: { produtos?: string[]; semUF?: boolean; semPeriodo?: boolean } = {}) {
  const c: string[] = [];
  c.push(`produto IN (${(opts.produtos ?? [f.produto]).map((p) => `'${esc(p)}'`).join(",")})`);
  if (f.uf && !opts.semUF) c.push(`uf = '${esc(f.uf)}'`);
  if (f.periodo && !opts.semPeriodo)
    c.push(`data >= DATE '${f.periodo[0]}' AND data < DATE '${f.periodo[1]}'`);
  return `WHERE ${c.join(" AND ")}`;
}
```

Exemplo comentado, a consulta do heatmap com o desvio derivado:

```sql
WITH cel AS (            -- preço médio de cada UF em cada mês (agregação)
  SELECT uf, any_value(regiao) AS regiao, date_trunc('month', data) AS m,
         avg(valor_venda) AS preco, count(*) AS n
  FROM precos WHERE produto = 'GASOLINA' AND data >= DATE '2025-01-01' AND data < DATE '2026-01-01'
  GROUP BY uf, m),
nac AS (                 -- média nacional do mesmo mês (referência)
  SELECT date_trunc('month', data) AS m, avg(valor_venda) AS media
  FROM precos WHERE produto = 'GASOLINA' AND data >= DATE '2025-01-01' AND data < DATE '2026-01-01'
  GROUP BY m)
SELECT uf, regiao, strftime(cel.m, '%Y-%m') AS mes, preco, n,
       (preco / media - 1) * 100 AS desvio   -- derivação: % acima/abaixo da média
FROM cel JOIN nac USING (m)
ORDER BY regiao, uf, mes;
```

O histograma calcula as faixas em centavos inteiros:
`floor(round(v * 100) / 10)`. Em ponto flutuante, `6.00 / 0.1 = 59.999…`, e o
preço de R$ 6,00 cairia na faixa anterior.

### 4.4 Visualizações com D3

- **Margin convention:** `criaSvg()` mede a largura útil do painel (descontando
  o *padding*), cria o `<svg>` com `viewBox` e um grupo deslocado por
  `(margem.left, margem.top)`. O eixo y usa `range([h, 0])`.
- **Escalas:** todo mapeamento passa por uma escala D3: `scaleUtc`,
  `scaleLinear`, `scaleBand`, `scaleSequential` e `scaleDiverging`. A legenda
  do heatmap é gerada a partir da **mesma** escala de cor.
- **Data join:** `selection.data(dados, chave).join(...)` com chaves estáveis (UF,
  produto, início da faixa, `uf:mês`), para atualizar sem duplicar elementos.
  Transições de 300 ms tornam visível o efeito de cada filtro.
- **Brush:** `d3.brushX()`. Ao soltar, a seleção é encaixada em meses inteiros
  e vira `filtro.periodo`. Quando o período vem dos botões de ano, o brush é
  movido por programa (`brush.move`), e o evento é ignorado para não
  realimentar o estado.
- **Concorrência:** cada vista numera suas atualizações e descarta respostas de
  consultas antigas (cliques rápidos não desenham resultados fora de ordem).
- **Redimensionamento:** um `ResizeObserver` recria as vistas quando a largura
  do painel muda, mantendo o estado.

### 4.5 Execução

```bash
npm install
npm run dev               # http://localhost:5173
npm run prepara-dados     # opcional: regenera o Parquet a partir de data-raw/
```

---

## 5. Exemplos de uso

### Percurso 1 — Quando o diesel disparou? (P1)

1. **Overview** (imagem do topo deste relatório). Ao abrir, o título da linha
   já responde a primeira parte de P1: *"GASOLINA no Brasil: de R$ 5,04
   (jan/23) para R$ 6,66 (jun/26), +32,0%"*. Os rótulos diretos mostram que, em
   jun/26, o diesel S10 (R$ 7,12) já é mais caro que a gasolina, e que as
   linhas de diesel têm um salto no início de 2026.
2. **Clique em "DIESEL S10" na legenda:** o produto entra em foco em todas as
   vistas.
3. **Clique em "2026"** (ou arraste sobre 2026 na linha): o brush marca o
   período, e o KPI mostra **+15,6%** de jan/26 (R$ 6,16) a jun/26 (R$ 7,12).
4. **Passe o mouse em abr/26:** o tooltip mostra o pico, **diesel S10 a
   R$ 7,47** e diesel comum a R$ 7,34, enquanto a gasolina estava em R$ 6,76.

![Percurso 1 — diesel S10 em 2026](docs/img/p1-diesel-2026.jpg)

**Resposta a P1.**
- Entre jan/23 e jun/26, a gasolina subiu 32%.
- A maior alta mensal do diesel foi em **mar/26: +15% em um único mês**. É a
  maior alta mensal de qualquer produto na série; a da gasolina foi +8,1% em
  mar/23.
- O pico do diesel foi em abr/26, seguido de recuo parcial.
- **Insight para o gestor de frota:** o orçamento de diesel de 2026 precisa
  absorver uma alta de ~15% num só trimestre. A métrica a acompanhar
  mensalmente é o preço médio do diesel S10.

### Percurso 2 — Abastecer em SP é mais barato? (P2 e P3)

1. **Gasolina, período 2025.** O título das barras diz: *"AC tem o maior preço
   médio de GASOLINA (R$ 7,67) e PI o menor (R$ 5,93): 29% mais caro"*. A linha
   tracejada marca a média nacional (R$ 6,25).
2. **Clique na barra de SP:** ela fica laranja (**24ª de 27 UFs**). O chip
   "UF: SP" aparece, e o contador passa a mostrar 60.534 coletas.
3. **KPIs:** R$ 6,09, ou **−2,5% em relação à média nacional**, com variação
   de só +1,0% ao longo de 2025.
4. **Histograma:** o contorno laranja de SP fica deslocado para a esquerda do
   Brasil. A mediana de SP é **R$ 5,99, R$ 0,20 abaixo** da nacional (R$ 6,19),
   e 80% das coletas de SP ficam entre R$ 5,69 e R$ 6,47. O pico de ~19% de SP
   está exatamente na faixa R$ 5,90–6,00.

![Percurso 2 — SP comparado ao Brasil em 2025](docs/img/p2-sp-2025.jpg)

**Resposta a P2 e P3.**
- SP é uma das gasolinas mais baratas do país: 2,5% abaixo da média, e AC é
  26% mais caro que SP.
- A distribuição de SP é mais concentrada que a do Brasil.
- **Insight descritivo:** os picos do histograma nas faixas que terminam em
  ,90–,99 não são ruído. **61% dos preços de gasolina terminam em 9
  centavos** (preço psicológico). Isso só aparece porque as faixas têm R$ 0,10
  e estão alinhadas aos centavos.

### Percurso 3 — As diferenças regionais são estáveis? (P4)

1. **Gasolina, todo o período, modo "Desvio da média nacional".** O título diz:
   *"AC foi a UF mais cara em 33 de 42 meses (+19% vs. média); PI a mais barata
   em 17 (−3%)"*.
2. A matriz mostra uma **faixa roxa estável no Norte** (AC, AM, RO, RR) durante
   os 42 meses. Sudeste, Sul e Centro-Oeste ficam próximos de 0 ou verdes. RR
   escurece em 2026, ou seja, fica mais cara em relação ao país.

![Percurso 3a — desvio da média, gasolina](docs/img/p3-heatmap-gasolina.jpg)

3. **Troca para ETANOL** (menu): o padrão geográfico **muda**. O título passa a
   ser *"AP foi a UF mais cara em 25 de 42 meses (+26%); MT a mais barata em 29
   (−10%)"*. Os estados produtores do Centro-Oeste e do Sudeste ficam verdes:
   MT −10%, SP −9%, MS −6%, MG −4%, GO −3%.

![Percurso 3b — desvio da média, etanol](docs/img/p3-heatmap-etanol.jpg)

**Resposta a P4.**
- As diferenças regionais são **muito estáveis**. As UFs caras são caras em
  quase todos os meses, e o ranking muda pouco.
- A geografia, porém, **depende do produto**. Na gasolina, o Norte é caro; no
  etanol, a vantagem fica com os estados produtores.
- **Insight:** para frotas *flex*, a decisão entre etanol e gasolina depende da
  UF.

---

## 6. Discussão final

### 6.1 Como o sistema atende às tarefas

| Pergunta / tarefa | Atendida? | Motivo |
|-------------------|-----------|--------|
| P1 — tendência e extremos no tempo | **Totalmente** | Linha com overview, brush, tooltip e título-conclusão com a variação |
| P2 — comparar e ordenar UFs | **Totalmente** | Ranking ordenado, valores escritos, média nacional como referência e filtro de período |
| P3 — distribuição e comparação UF × Brasil | **Totalmente** | Histograma relativo com sobreposição e medianas; faixas fixas e comparáveis |
| P4 — padrão UF × tempo | **Parcialmente** | O padrão é claro. Mas células com poucas coletas (até 2) recebem a mesma cor plena que células com milhares, sem aviso visual |

### 6.2 Limitações

**Dos dados** (ver também a seção 2.4):
- amostra de postos;
- média nacional ponderada por coletas;
- GNV em outra unidade e com lacunas;
- 2026 incompleto;
- sem preço de compra;
- sem informação de causa.

**Do sistema:**
- Os eixos de **mês** e de **UF** não têm título; o significado vem só dos
  rótulos.
- Com uma UF selecionada, a **linha** mostra os dados da UF, mas não usa o
  laranja; a seleção aparece só no título.
- **Não há anotações** de eventos nos picos (por exemplo, mar/26). Atribuir
  causa exigiria cruzar com outra fonte.
- A razão **etanol ÷ gasolina**, decisiva para frotas *flex*, não está na
  interface. Calculando fora dela, com a mesma base, o etanol compensou (razão
  < 0,70) em **apenas 4 UFs em 2025: MS, MT, SP e PR**.
- Não há mapa. A faceta *where* é mostrada por barras e pela matriz, que são
  mais precisas, mas exigem conhecer as siglas.
- Não há navegação até o nível de município.

### 6.3 Melhorias possíveis

1. Hachura ou menor opacidade nas células do heatmap com menos de N coletas.
2. Títulos nos eixos de mês e de UF; contorno laranja na linha quando há UF
   selecionada.
3. Vista ou modo "etanol ÷ gasolina por UF", com escala divergente centrada em
   0,70.
4. Anotações calculadas a partir dos dados (maior alta e maior queda mensal)
   direto na linha.
5. Seleção de várias UFs para comparação direta, e detalhamento por município.

### 6.4 Recomendações de ação (camada de negócio)

| O que fazer | Quem | Métrica a acompanhar |
|-------------|------|----------------------|
| Orçar a operação no Norte com um adicional sobre a média nacional da gasolina: cerca de +18% em AC, +14% em AM e +8% a +10% em RO e RR (média 2023–2026) | gestor de frota / financeiro | desvio da média nacional por UF (heatmap) |
| Revisar o orçamento de diesel de 2026 para +15% (alta de mar/26, pico em abr/26) | gestor de frota | preço médio mensal do diesel S10 |
| Abastecer veículos *flex* com etanol só nas UFs onde ele compensa (MS, MT, SP, PR em 2025) | gestor de frota | razão etanol ÷ gasolina por UF |

### 6.5 Aprendizados

- **Os dados:**
  - A média "nacional" depende de como se pondera; deixar isso explícito
    mudou a forma de ler o ranking.
  - Os preços terminados em ,99 revelaram que a **largura da faixa do
    histograma não é detalhe técnico**: a primeira versão, com 30 faixas de
    largura arbitrária, criava um padrão falso.
- **A interação:**
  - O ganho veio da **coordenação**, não da quantidade de interações. Um único
    estado compartilhado e cada vista declarando o que ignora (a linha ignora
    o período; as barras ignoram a UF) tornaram o sistema previsível.
  - Tratar estados vazios (por exemplo, GNV em AC) é parte do design.
- **O design:**
  - Começar pela pergunta mudou escolhas concretas: desvio em vez de preço
    absoluto no heatmap, % em vez de contagem no histograma, eixo sem zero na
    linha e com zero nas barras.
  - Menos texto na tela, com títulos-conclusão, comunicou melhor que
    instruções longas.

### 6.6 Autoavaliação pelo checklist do padrão de qualidade

| Item do checklist | Situação |
|-------------------|----------|
| What, Why e How por escrito; a pergunta no título ou subtítulo | ✅ seções 1–3; P1–P4 nos subtítulos |
| Tabela de abstração com tipo, estrutura, semântica e cardinalidade | ✅ seção 2.2 |
| Transformações documentadas; agregações nomeadas nos rótulos | ✅ seção 2.3; "Preço médio mensal", "% das coletas" |
| Codificação descrita; métrica principal em posição ou comprimento | ✅ seção 3.2 (o heatmap usa cor por ser matriz, com justificativa) |
| Gráfico corresponde à tarefa e segue o catálogo | ✅ |
| Cor coerente com o tipo do atributo; sem arco-íris; até 6 cores; daltonismo | ✅ seção 3.3 (com uma ambiguidade residual declarada) |
| Margin convention; eixos com título e unidade; nada cortado | ⚠️ eixos de preço sim; eixos de mês e de UF sem título |
| Nenhum anti-padrão | ✅ |
| Gráfico explicado: título, legenda, fonte e frase de leitura | ✅ títulos-conclusão e legendas; a fonte fica no rodapé do painel |
