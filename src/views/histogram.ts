// Vista C — Histograma: distribuição dos preços de revenda do produto em foco.
// O binning (30 faixas) é feito no DuckDB. aqui só desenhamos as barras.
// Marca: barra. canais: x=faixa de preço, y=frequência
import * as d3 from "d3";
import { distribuicao, type Filtro, type BinHist } from "../queries";
import { MARGEM_PADRAO as m } from "../scales";

export function createHistogram(el: HTMLElement) {
  const titulo = d3.select(el).append("div").attr("class", "titulo-vista");

  const altura = 240;
  const largura = el.clientWidth || 360;
  const w = largura - m.left - m.right;
  const h = altura - m.top - m.bottom;

  const svg = d3.select(el).append("svg").attr("width", largura).attr("height", altura);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  const gx = g.append("g").attr("transform", `translate(0,${h})`);
  const gy = g.append("g");

  const x = d3.scaleLinear().range([0, w]);
  const y = d3.scaleLinear().range([h, 0]);

  async function update(f: Filtro) {
    const dados = await distribuicao(f);
    titulo.text(`Distribuição de preços — ${f.produto}${f.uf ? " / " + f.uf : ""}`);

    x.domain([d3.min(dados, (d) => d.inicio)!, d3.max(dados, (d) => d.fim)!]).nice();
    y.domain([0, d3.max(dados, (d) => d.freq)!]).nice();

    gx.call(d3.axisBottom(x).ticks(6).tickFormat((v) => `R$ ${(+v).toFixed(2)}`));
    gy.call(d3.axisLeft(y).ticks(5).tickFormat(d3.format("~s")));

    g.selectAll<SVGRectElement, BinHist>("rect.bin")
      .data(dados)
      .join((enter) => {
        const r = enter.append("rect").attr("class", "bin").attr("fill", "#4e79a7");
        r.append("title");
        return r;
      })
      .attr("x", (d) => x(d.inicio) + 1)
      .attr("width", (d) => Math.max(0, x(d.fim) - x(d.inicio) - 1))
      .attr("y", (d) => y(d.freq))
      .attr("height", (d) => h - y(d.freq))
      .select("title")
      .text((d) => `R$ ${d.inicio.toFixed(2)}–${d.fim.toFixed(2)}: ${d.freq.toLocaleString("pt-BR")}`);
  }

  return { update };
}