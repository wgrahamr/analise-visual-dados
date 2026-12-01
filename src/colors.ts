// Paleta do painel. Regra (aula 11): cada cor significa UMA coisa só.
//  - Matizes categóricos -> identificam o PRODUTO (vista de linha e legenda).
//  - Cinza neutro        -> marcas "comuns" (barras de UF, histograma do Brasil).
//  - Laranja de acento   -> a UF SELECIONADA, em todas as vistas (pop-out).
//  - Escala sequencial   -> preço no heatmap; divergente -> desvio da média.
import { interpolatePRGn, interpolateViridis } from "d3";

// Paleta categórica (Tableau 10): matizes com nomes distintos e luminosidade
// parecida. O laranja (#f28e2b) ficou de fora de propósito: é a cor de acento.
// Como verde (etanol) e vermelho (diesel) coexistem, a vista de linha também
// rotula cada série diretamente (codificação redundante para daltônicos).
export const CORES_PRODUTO: Record<string, string> = {
  GASOLINA: "#4e79a7", // azul
  "GASOLINA ADITIVADA": "#76b7b2", // verde-água
  ETANOL: "#59a14f", // verde
  DIESEL: "#e15759", // vermelho
  "DIESEL S10": "#b07aa1", // roxo
  GNV: "#9c755f", // marrom
};

// Produtos em R$/litro (comparáveis num mesmo eixo). O GNV é R$/m³.
export const PRODUTOS_LITRO = [
  "GASOLINA",
  "GASOLINA ADITIVADA",
  "ETANOL",
  "DIESEL",
  "DIESEL S10",
];

export const corDoProduto = (p: string): string => CORES_PRODUTO[p] ?? "#999999";

export const COR_NEUTRA = "#b4bcc6"; // barras/faixas sem destaque
export const COR_NEUTRA_ESCURA = "#4b5563"; // linhas de referência (média nacional)
export const COR_ACENTO = "#f28e2b"; // UF selecionada (mesma cor em todas as vistas)
export const COR_SEM_DADO = "#f3f4f6"; // célula sem coleta no heatmap

// Heatmap, modo "preço": Viridis invertido, para que preço MAIOR = cor MAIS
// ESCURA (convenção das escalas sequenciais). Viridis é construída em espaço
// perceptualmente uniforme e continua ordenada para daltônicos (não é arco-íris).
// O extremo amarelo muito claro é cortado para manter contraste com o fundo.
export const interpoladorPreco = (t: number): string => interpolateViridis(0.92 - t * 0.92);

// Heatmap, modo "desvio": divergente roxo–verde (ColorBrewer PRGn) com cinza
// claro no zero (= igual à média nacional do mês). Evita o par vermelho–verde.
// Invertido para: roxo = mais caro que a média, verde = mais barato.
export const interpoladorDesvio = (t: number): string => interpolatePRGn(1 - t);
