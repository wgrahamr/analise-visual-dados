// Inicialização do DuckDB-Wasm no navegador e helper de consulta.
// O Parquet (public/data/precos.parquet) é carregado uma única vez numa tabela
// em memória "precos"; daí em diante toda filtragem, agregação e binning é
// feita por SQL (ver queries.ts), disparada pelas interações do usuário.
import * as duckdb from "@duckdb/duckdb-wasm";
// Os bundles (.wasm + worker) são servidos pelo próprio Vite a partir do
// node_modules — assim a aplicação não depende de CDN e roda offline.
import duckdb_wasm from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import mvp_worker from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import duckdb_wasm_eh from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import eh_worker from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";

let conn: duckdb.AsyncDuckDBConnection;

export async function initDB(): Promise<void> {
  const bundles: duckdb.DuckDBBundles = {
    mvp: { mainModule: duckdb_wasm, mainWorker: mvp_worker },
    eh: { mainModule: duckdb_wasm_eh, mainWorker: eh_worker },
  };
  // Escolhe o bundle compatível com o navegador (com ou sem exceptions wasm).
  const bundle = await duckdb.selectBundle(bundles);

  const worker = new Worker(bundle.mainWorker!);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);

  conn = await db.connect();

  const url = new URL("data/precos.parquet", window.location.href).href;
  await db.registerFileURL("precos.parquet", url, duckdb.DuckDBDataProtocol.HTTP, false);
  // Materializa só as colunas usadas pelas vistas numa tabela em memória.
  // Com ~3 milhões de linhas, isso evita reler o Parquet via HTTP a cada
  // interação e deixa as consultas coordenadas rápidas o bastante.
  await conn.query(`
    CREATE TABLE precos AS
    SELECT regiao, uf, produto, data, valor_venda, unidade
    FROM parquet_scan('precos.parquet')`);
}

// Executa SQL e devolve as linhas como objetos JS.
export async function query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  const table = await conn.query(sql);
  return table.toArray().map((row) => row.toJSON() as T);
}
