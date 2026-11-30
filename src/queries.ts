// Consultas SQL no DuckDB. As vistas só recebem o resultado
import { query } from "./db";
import { PRODUTOS_LITRO } from "./colors";

// Estado de filtro compartilhado pelas vistas.
export interface Filtro {
  produto: string; // produto em foco
  uf: string | null; // UF selecionada (null = todas)
  ano: number | null; // ano selecionado (null = todos)
}

// Linhas de resultado
export interface PontoSerie { produto: string; mes: string; preco: number; }
export interface BarraUF { uf: string; preco: number; n: number; }
export interface BinHist { inicio: number; fim: number; freq: number; }
export interface CelulaHeatmap { uf: string; mes: string; preco: number; }

const esc = (s: string) => s.replace(/'/g, "''");

// Monta a cláusula WHERE a partir do filtro
function where(f: Filtro, opts: { produtosLitro?: boolean; comProduto?: boolean } = {}): string {
  const c: string[] = [];
  if (opts.produtosLitro) {
    c.push(`produto IN (${PRODUTOS_LITRO.map((p) => `'${esc(p)}'`).join(",")})`);
  } else if (opts.comProduto !== false) {
    c.push(`produto = '${esc(f.produto)}'`);
  }
  if (f.uf) c.push(`uf = '${esc(f.uf)}'`);
  if (f.ano) c.push(`year(data) = ${f.ano}`);
  return c.length ? `WHERE ${c.join(" AND ")}` : "";
}

// Metadados são carregados uma vez na inicialização
export const listaProdutos = () =>
  query<{ produto: string }>(`SELECT DISTINCT produto FROM precos ORDER BY produto`);

export const listaUFs = () =>
  query<{ uf: string }>(`SELECT DISTINCT uf FROM precos ORDER BY uf`);

export const listaAnos = () =>
  query<{ ano: number }>(`SELECT DISTINCT year(data)::INT AS ano FROM precos ORDER BY ano`);

export const intervaloDatas = () =>
  query<{ ini: string; fim: string }>(
    `SELECT min(data)::VARCHAR AS ini, max(data)::VARCHAR AS fim FROM precos`
  );

export async function unidadeDoProduto(produto: string): Promise<string> {
  const r = await query<{ unidade: string }>(
    `SELECT any_value(unidade) AS unidade FROM precos WHERE produto = '${esc(produto)}'`
  );
  return r[0]?.unidade ?? "R$ / litro";
}

// A — série mensal: preço médio por mês, uma linha por produto (R$/litro)
export const serieMensal = (f: Filtro) =>
  query<PontoSerie>(`
    SELECT produto,
           strftime(date_trunc('month', data), '%Y-%m-%d') AS mes,
           avg(valor_venda)::DOUBLE AS preco
    FROM precos
    ${where(f, { produtosLitro: true })}
    GROUP BY produto, mes
    ORDER BY mes`);

// B — ranking das UFs pelo preço médio do produto em foco.
export const rankingPorUF = (f: Filtro) =>
  query<BarraUF>(`
    SELECT uf,
           avg(valor_venda)::DOUBLE AS preco,
           count(*)::DOUBLE AS n
    FROM precos
    ${where({ ...f, uf: null }, { comProduto: true })}
    GROUP BY uf
    ORDER BY preco DESC`);

// C — histograma com binning no DuckDB
// Índice da faixa calculado com floor((v-lo)/passo), pq a build do
// DuckDB-Wasm não expõe width_bucket
export const distribuicao = (f: Filtro) =>
  query<BinHist>(`
    WITH base AS (SELECT valor_venda AS v FROM precos ${where(f)}),
         rng AS (SELECT min(v) AS lo, (max(v) - min(v)) / 30.0 AS passo FROM base),
         binned AS (
           SELECT least(floor((v - lo) / nullif(passo, 0)), 29) AS bk, lo, passo
           FROM base, rng
         )
    SELECT (lo + bk * passo)::DOUBLE AS inicio,
           (lo + (bk + 1) * passo)::DOUBLE AS fim,
           count(*)::DOUBLE AS freq
    FROM binned
    WHERE bk IS NOT NULL
    GROUP BY bk, lo, passo
    ORDER BY bk`);

// D — heatmap UF × mês com preço médio do produto em foco
export const heatmapUFMes = (f: Filtro) =>
  query<CelulaHeatmap>(`
    SELECT uf,
           strftime(date_trunc('month', data), '%Y-%m') AS mes,
           avg(valor_venda)::DOUBLE AS preco
    FROM precos
    ${where({ ...f, uf: null }, { comProduto: true })}
    GROUP BY uf, mes
    ORDER BY uf, mes`);