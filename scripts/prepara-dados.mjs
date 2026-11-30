// Preparação dos dados: lê os csvs crus da ANP (data-raw/) e gera um único
// parquet em public/data/. Só fazemos a seleção de colunas + cast de tipos.
// as filtragem/agregação/binning ficam nas consultas DuckDB no tempo de execução
import { DuckDBInstance } from "@duckdb/node-api";

const instance = await DuckDBInstance.create();
const conn = await instance.connect();

const sql = `
COPY (
  SELECT
    "Regiao - Sigla"                                   AS regiao,
    "Estado - Sigla"                                   AS uf,
    "Municipio"                                        AS municipio,
    "Produto"                                          AS produto,
    strptime("Data da Coleta", '%d/%m/%Y')::DATE       AS data,
    TRY_CAST(replace("Valor de Venda", ',', '.') AS DOUBLE) AS valor_venda,
    "Unidade de Medida"                                AS unidade,
    "Bandeira"                                         AS bandeira
  FROM read_csv('data-raw/*.csv',
                delim = ';',
                header = true,
                all_varchar = true,
                quote = '"')
  -- descarta linhas sem preço válido (vazios ou erros de parsing)
  WHERE TRY_CAST(replace("Valor de Venda", ',', '.') AS DOUBLE) IS NOT NULL
)
TO 'public/data/precos.parquet' (FORMAT PARQUET);
`;

await conn.run(sql);

// Relatorio do resultado gerado.
const reader = await conn.runAndReadAll(
  `SELECT count(*) AS linhas, min(data) AS de, max(data) AS ate,
          count(DISTINCT uf) AS ufs, count(DISTINCT produto) AS produtos
   FROM 'public/data/precos.parquet'`
);
console.log("Parquet gerado em public/data/precos.parquet");
console.table(reader.getRowObjects());