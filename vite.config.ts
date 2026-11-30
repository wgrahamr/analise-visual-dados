import { defineConfig } from "vite";

// DuckDB-Wasm usa Web Workers e arquivos .wasm grandes; excluímos do pre-bundle
// do esbuild para que o Vite os sirva como assets corretamente.
export default defineConfig({
  optimizeDeps: {
    exclude: ["@duckdb/duckdb-wasm"],
  },
});
