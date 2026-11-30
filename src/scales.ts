// Utilitários compartilhados pelas vistas: convenção de margens e
// formatação de valores em reais

export interface Margem {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const MARGEM_PADRAO: Margem = { top: 20, right: 16, bottom: 40, left: 56 };

// R$ com 2 casas
export const formatBRL = (v: number): string =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Rótulo do eixo de preço conforme a unidade do produto.
export const rotuloPreco = (unidade: string): string =>
  unidade.includes("m³") ? "Preço médio (R$/m³)" : "Preço médio (R$/litro)";