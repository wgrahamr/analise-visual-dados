// Paleta de cores
export const CORES_PRODUTO: Record<string, string> = {
  GASOLINA: "#4e79a7",
  "GASOLINA ADITIVADA": "#59a14f",
  ETANOL: "#edc948",
  DIESEL: "#e15759",
  "DIESEL S10": "#b07aa1",
  GNV: "#76b7b2",
};

// Produtos em R$/litro. GNV é R$/m³.
export const PRODUTOS_LITRO = [
  "GASOLINA",
  "GASOLINA ADITIVADA",
  "ETANOL",
  "DIESEL",
  "DIESEL S10",
];

export const corDoProduto = (p: string): string => CORES_PRODUTO[p] ?? "#999999";

// Escala sequencial para o heatmap (interpolando no d3 em tempo de uso)
export const INTERPOLADOR_SEQUENCIAL = "Viridis";