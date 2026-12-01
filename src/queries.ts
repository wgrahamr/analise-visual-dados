// Consultas SQL no DuckDB-Wasm. Cada vista tem a sua função, parametrizada
// pelo estado de filtro compartilhado; toda interação gera novas consultas
// (ciclo consulta -> mapeamento -> inspeção -> interação, aula 02).
// As vistas só recebem o resultado já agregado: nada é filtrado em JS.
import { query } from "./db";
import { PRODUTOS_LITRO } from "./colors";

// Estado de filtro compartilhado por todas as vistas.
export interface Filtro {
  produto: string; // produto em foco (menu, legenda da linha)
  uf: string | null; // UF selecionada (clique em barra/heatmap); null = Brasil
  periodo: [string, string] | null; // [início inclusivo, fim exclusivo] 'AAAA-MM-DD'; null = tudo
}

// Linhas de resultado
export interface Produto { produto: string; unidade: string; n: number; }
export interface PontoSerie { produto: string; mes: string; preco: number; n: number; }
export interface BarraUF { uf: string; regiao: string; preco: number; n: number; }
export interface BinHist { inicio: number; fim: number; freq: number; pct: number; }
export interface ResumoDist { n: number; mediana: number | null; p10: number | null; p90: number | null; }
export interface CelulaHeatmap { uf: string; regiao: string; mes: string; preco: number; n: number; desvio: number; }
export interface Kpis { n: number; media: number | null; mes_ini: string | null; mes_fim: string | null; p_ini: number | null; p_fim: number | null; }

const esc = (s: string) => s.replace(/'/g, "''");

// Monta a cláusula WHERE a partir do filtro. Cada vista escolhe quais partes
// do estado a afetam (ex.: o ranking de UFs ignora a UF selecionada, senão
// teria uma barra só; a linha do tempo ignora o período, pois é a vista de
// overview onde o período é escolhido com o brush).
function where(
  f: Filtro,
  opts: { produtos?: string[]; semUF?: boolean; semPeriodo?: boolean } = {}
): string {
  const c: string[] = [];
  const produtos = opts.produtos ?? [f.produto];
  c.push(`produto IN (${produtos.map((p) => `'${esc(p)}'`).join(",")})`);
  if (f.uf && !opts.semUF) c.push(`uf = '${esc(f.uf)}'`);
  if (f.periodo && !opts.semPeriodo) {
    c.push(`data >= DATE '${f.periodo[0]}' AND data < DATE '${f.periodo[1]}'`);
  }
  return `WHERE ${c.join(" AND ")}`;
}

// Grupo de produtos comparáveis no mesmo eixo: os em R$/litro juntos; o GNV
// (R$/m³) sozinho. Evita misturar unidades num mesmo eixo (expressividade).
export const grupoDeUnidade = (produto: string): string[] =>
  PRODUTOS_LITRO.includes(produto) ? PRODUTOS_LITRO : [produto];

// ---------------------------------------------------------------------------
// Metadados — carregados uma vez na inicialização.
// ---------------------------------------------------------------------------
export const listaProdutos = () =>
  query<Produto>(`
    SELECT produto, any_value(unidade) AS unidade, count(*)::DOUBLE AS n
    FROM precos GROUP BY produto ORDER BY n DESC`);

export const listaAnos = () =>
  query<{ ano: number }>(`SELECT DISTINCT year(data)::INT AS ano FROM precos ORDER BY ano`);

// Resumo do conjunto (painel "Sobre os dados"). Municípios vêm direto do
// Parquet porque a coluna não é carregada na tabela em memória.
export const resumoGeral = async () => {
  const [r] = await query<{ n: number; ini: string; fim: string; ufs: number }>(`
    SELECT count(*)::DOUBLE AS n, min(data)::VARCHAR AS ini, max(data)::VARCHAR AS fim,
           count(DISTINCT uf)::INT AS ufs
    FROM precos`);
  const [m] = await query<{ municipios: number }>(
    `SELECT count(DISTINCT municipio)::INT AS municipios FROM parquet_scan('precos.parquet')`
  );
  return { ...r, ...m };
};

// ---------------------------------------------------------------------------
// KPIs do topo (overview): preço médio no recorte, nº de coletas e variação
// entre o primeiro e o último mês do recorte (contexto temporal do número).
// ---------------------------------------------------------------------------
export async function kpis(f: Filtro): Promise<Kpis> {
  const [r] = await query<Kpis>(`
    WITH base AS (SELECT data, valor_venda AS v FROM precos ${where(f)}),
         mens AS (SELECT date_trunc('month', data) AS m, avg(v) AS p FROM base GROUP BY m)
    SELECT (SELECT count(*) FROM base)::DOUBLE            AS n,
           (SELECT avg(v) FROM base)::DOUBLE              AS media,
           (SELECT strftime(min(m), '%Y-%m') FROM mens)   AS mes_ini,
           (SELECT strftime(max(m), '%Y-%m') FROM mens)   AS mes_fim,
           (SELECT p FROM mens ORDER BY m ASC  LIMIT 1)::DOUBLE AS p_ini,
           (SELECT p FROM mens ORDER BY m DESC LIMIT 1)::DOUBLE AS p_fim`);
  return r;
}

// Média nacional do produto no período (referência para barras e KPIs).
// Atenção: é a média das COLETAS, logo ponderada pelo nº de coletas de cada UF
// (SP tem ~75× mais coletas que AC) — declarado na interface e no relatório.
export async function mediaNacional(f: Filtro): Promise<number | null> {
  const [r] = await query<{ media: number | null }>(
    `SELECT avg(valor_venda)::DOUBLE AS media FROM precos ${where(f, { semUF: true })}`
  );
  return r?.media ?? null;
}

// ---------------------------------------------------------------------------
// A — série mensal (P1): preço médio por mês, uma linha por produto do mesmo
// grupo de unidade. Agregação mensal: a coleta é semanal e irregular por UF;
// o mês suaviza o ruído e mantém 42 pontos por série (cabe na largura).
// ---------------------------------------------------------------------------
export const serieMensal = (f: Filtro) =>
  query<PontoSerie>(`
    SELECT produto,
           strftime(date_trunc('month', data), '%Y-%m-%d') AS mes,
           avg(valor_venda)::DOUBLE AS preco,
           count(*)::DOUBLE AS n
    FROM precos
    ${where(f, { produtos: grupoDeUnidade(f.produto), semPeriodo: true })}
    GROUP BY produto, mes
    ORDER BY produto, mes`);

// ---------------------------------------------------------------------------
// B — ranking das UFs (P2) pelo preço médio do produto no período.
// Ignora a UF selecionada: a vista é o próprio seletor de UF.
// ---------------------------------------------------------------------------
export const rankingPorUF = (f: Filtro) =>
  query<BarraUF>(`
    SELECT uf, any_value(regiao) AS regiao,
           avg(valor_venda)::DOUBLE AS preco,
           count(*)::DOUBLE AS n
    FROM precos
    ${where(f, { semUF: true })}
    GROUP BY uf
    ORDER BY preco DESC`);

// ---------------------------------------------------------------------------
// C — histograma (P3) com binning no DuckDB.
// Faixas de LARGURA FIXA (R$ 0,10) alinhadas em múltiplos de 10 centavos:
// os preços são registrados em centavos, então faixas de largura arbitrária
// geravam um padrão "pente" (faixas com 9 ou 10 valores possíveis). Largura
// fixa também mantém as faixas iguais entre filtros, permitindo comparar.
// Frequência relativa (% das coletas) para comparar UF × Brasil, que têm
// tamanhos de amostra muito diferentes.
// ---------------------------------------------------------------------------
export const PASSO_HIST = 0.1;

export const distribuicao = (f: Filtro, comUF: boolean) =>
  query<BinHist>(`
    WITH base AS (SELECT valor_venda AS v FROM precos ${where(f, { semUF: !comUF })}),
         -- índice da faixa calculado em CENTAVOS inteiros: 6.00/0.1 em ponto
         -- flutuante dá 59.999…, o que jogaria R$ 6,00 na faixa anterior.
         binned AS (SELECT floor(round(v * 100) / ${Math.round(PASSO_HIST * 100)})::INT AS bk FROM base)
    SELECT (bk * ${PASSO_HIST})::DOUBLE       AS inicio,
           ((bk + 1) * ${PASSO_HIST})::DOUBLE AS fim,
           count(*)::DOUBLE                   AS freq,
           (100.0 * count(*) / sum(count(*)) OVER ())::DOUBLE AS pct
    FROM binned
    GROUP BY bk
    ORDER BY bk`);

// Mediana e percentis 10/90 (dispersão) do recorte.
export async function resumoDistribuicao(f: Filtro, comUF: boolean): Promise<ResumoDist> {
  const [r] = await query<ResumoDist>(`
    SELECT count(*)::DOUBLE AS n,
           median(valor_venda)::DOUBLE AS mediana,
           quantile_cont(valor_venda, 0.1)::DOUBLE AS p10,
           quantile_cont(valor_venda, 0.9)::DOUBLE AS p90
    FROM precos ${where(f, { semUF: !comUF })}`);
  return r;
}

// Extensão de preços do produto em todo o conjunto: domínio FIXO do eixo x do
// histograma (não muda com UF/período, para que posições sejam comparáveis).
export async function extensaoProduto(produto: string): Promise<[number, number]> {
  const [r] = await query<{ lo: number; hi: number }>(`
    SELECT (floor(min(valor_venda) / ${PASSO_HIST}) * ${PASSO_HIST})::DOUBLE AS lo,
           (ceil(max(valor_venda) / ${PASSO_HIST}) * ${PASSO_HIST})::DOUBLE AS hi
    FROM precos WHERE produto = '${esc(produto)}'`);
  return [r.lo, r.hi];
}

// ---------------------------------------------------------------------------
// D — heatmap UF × mês (P4). Além do preço médio, deriva o DESVIO percentual
// em relação à média nacional do mesmo mês: (preço_UF / média_mês − 1)·100.
// Isso remove a tendência temporal comum a todas as UFs (que domina a cor no
// modo absoluto) e evidencia quais UFs ficaram mais caras/baratas que o país.
// ---------------------------------------------------------------------------
const sqlHeatmap = (w: string) => `
    WITH cel AS (
      SELECT uf, any_value(regiao) AS regiao, date_trunc('month', data) AS m,
             avg(valor_venda) AS preco, count(*) AS n
      FROM precos ${w} GROUP BY uf, m),
    nac AS (
      SELECT date_trunc('month', data) AS m, avg(valor_venda) AS media
      FROM precos ${w} GROUP BY m)
    SELECT uf, regiao, strftime(cel.m, '%Y-%m') AS mes,
           preco::DOUBLE AS preco, n::DOUBLE AS n,
           ((preco / media - 1) * 100)::DOUBLE AS desvio
    FROM cel JOIN nac USING (m)`;

export const heatmapUFMes = (f: Filtro) =>
  query<CelulaHeatmap>(`${sqlHeatmap(where(f, { semUF: true }))} ORDER BY regiao, uf, mes`);

// Domínio de cor FIXO por produto (todo o período, todas as UFs), para que a
// mesma cor signifique o mesmo preço independentemente do filtro aplicado.
export async function dominioHeatmap(produto: string) {
  const [r] = await query<{ pmin: number; pmax: number; dmax: number }>(`
    WITH t AS (${sqlHeatmap(`WHERE produto = '${esc(produto)}'`)})
    SELECT min(preco)::DOUBLE AS pmin, max(preco)::DOUBLE AS pmax,
           max(abs(desvio))::DOUBLE AS dmax FROM t`);
  return r;
}
