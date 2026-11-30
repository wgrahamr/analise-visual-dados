// Inicialização do DuckDB-Wasm no navegador e helper de consulta.
// O Parquet (public/data/precos.parquet) é registrado como view "precos"
// toda transformação é feita por SQL aqui:
import * as duckdb from "@duckdb/duckdb-wasm";

let conn: duckdb.AsyncDuckDBConnection;

export async function initDB(): Promise<void> {
  const bundles = duckdb.getJsDelivrBundles();
  const bundle = await duckdb.selectBundle(bundles);

  const workerUrl = URL.createObjectURL(
    new Blob([`importScripts("${bundle.mainWorker}");`], { type: "text/javascript" })
  );
  const worker = new Worker(workerUrl);
  const db = new duckdb.AsyncDuckDB(new duckdb.ConsoleLogger(), worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  URL.revokeObjectURL(workerUrl);

  conn = await db.connect();

  const url = new URL("data/precos.parquet", window.location.href).href;
  await db.registerFileURL("precos.parquet", url, duckdb.DuckDBDataProtocol.HTTP, false);
  await conn.query(`CREATE VIEW precos AS SELECT * FROM parquet_scan('precos.parquet')`);
}

// executa SQL e devolve as linhas como objetos js
export async function query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  const table = await conn.query(sql);
  return table.toArray().map((row) => row.toJSON() as T);
}