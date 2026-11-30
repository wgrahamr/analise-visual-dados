// Utilitários compartilhados pelas vistas: convenção de margens, criação do
// SVG responsivo e formatação de valores (padrão brasileiro).
import * as d3 from "d3";

export interface Margem {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const MARGEM_PADRAO: Margem = { top: 20, right: 16, bottom: 44, left: 64 };

// Margin convention (aula 08): o SVG tem largura×altura totais; o grupo <g>
// é deslocado por (left, top) e as vistas desenham numa área útil w×h.
// O SVG usa viewBox + width:100% para acompanhar o tamanho do painel sem
// barra de rolagem (a largura é medida descontando o padding do painel).
export function criaSvg(el: HTMLElement, altura: number, m: Margem) {
  const estilo = getComputedStyle(el);
  const padding = parseFloat(estilo.paddingLeft) + parseFloat(estilo.paddingRight);
  const largura = Math.max(320, (el.clientWidth || 560) - padding);
  const svg = d3
    .select(el)
    .append("svg")
    .attr("viewBox", `0 0 ${largura} ${altura}`)
    .attr("preserveAspectRatio", "xMinYMin meet")
    .style("width", "100%")
    .style("height", "auto");
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  return { svg, g, largura, w: largura - m.left - m.right, h: altura - m.top - m.bottom };
}

// R$ com 2 casas no padrão brasileiro (vírgula decimal).
export const formatBRL = (v: number): string =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Variação percentual com sinal: +3,1% / −2,4%.
export const formatPct = (v: number, casas = 1): string =>
  `${v >= 0 ? "+" : "−"}${Math.abs(v).toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })}%`;

export const formatInt = (v: number): string => Math.round(v).toLocaleString("pt-BR");

// "2024-03" -> "mar/24"
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const formatMes = (iso: string): string => {
  const [a, mm] = iso.split("-");
  return `${MESES[Number(mm) - 1]}/${a.slice(2)}`;
};
export const formatData = (d: Date): string =>
  `${MESES[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}`;

// Unidade curta a partir da unidade da ANP ("R$ / litro" -> "R$/litro").
export const unidadeCurta = (unidade: string): string =>
  unidade.includes("m³") ? "R$/m³" : "R$/litro";

// Rótulo do eixo de preço declarando a agregação e a unidade (Pilar 2).
export const rotuloPreco = (unidade: string, agregacao = "Preço médio"): string =>
  `${agregacao} (${unidadeCurta(unidade)})`;
