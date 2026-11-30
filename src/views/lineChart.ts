// Vista A — Linha: evolução do preço médio mensal, uma linha por produto
// (R$/litro). Marca: linha. canais: x=tempo, y=preço, cor=produto.
// O produto em foco (menu) fica destacado; as demais linhas ficam esmaecidas.
import * as d3 from "d3";
import { serieMensal, type Filtro, type PontoSerie } from "../queries";
import { PRODUTOS_LITRO, corDoProduto } from "../colors";
import { MARGEM_PADRAO as m } from "../scales";

const parseMes = d3.utcParse("%Y-%m-%d");

export function createLineChart(el: HTMLElement) {
  // Legenda em HTML, separada do SVG
  const legenda = d3.select(el).append("div").attr("class", "legenda");

  const altura = 240;
  const largura = el.clientWidth || 560;
  const w = largura - m.left - m.right;
  const h = altura - m.top - m.bottom;

  const svg = d3.select(el).append("svg").attr("width", largura).attr("height", altura);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  const gLinhas = g.append("g");
  const gx = g.append("g").attr("transform", `translate(0,${h})`);
  const gy = g.append("g");

  const x = d3.scaleUtc().range([0, w]);
  const y = d3.scaleLinear().range([h, 0]);

  const linha = d3
    .line<PontoSerie>()
    .x((d) => x(parseMes(d.mes)!))
    .y((d) => y(d.preco));

  async function update(f: Filtro) {
    const dados = await serieMensal(f);
    const porProduto = d3.group(dados, (d) => d.produto);

    x.domain(d3.extent(dados, (d) => parseMes(d.mes)!) as [Date, Date]);
    y.domain([d3.min(dados, (d) => d.preco)! * 0.97, d3.max(dados, (d) => d.preco)! * 1.03]).nice();

    gx.call(d3.axisBottom(x).ticks(6));
    gy.call(d3.axisLeft(y).ticks(5).tickFormat((v) => `R$ ${(+v).toFixed(2)}`));

    // Uma path por produto; o produto em foco fica opaco, os demais esmaecidos.
    const focoValido = PRODUTOS_LITRO.includes(f.produto);
    gLinhas
      .selectAll<SVGPathElement, [string, PontoSerie[]]>("path")
      .data([...porProduto], (d) => d[0])
      .join("path")
      .attr("fill", "none")
      .attr("stroke", (d) => corDoProduto(d[0]))
      .attr("stroke-width", (d) => (d[0] === f.produto ? 2.5 : 1.5))
      .attr("opacity", (d) => (!focoValido || d[0] === f.produto ? 1 : 0.25))
      .attr("d", (d) => linha(d[1]));

    // Legenda (só exibição): destaque no produto em foco.
    legenda
      .selectAll<HTMLSpanElement, string>("span.chip")
      .data(PRODUTOS_LITRO)
      .join((enter) => enter.append("span").attr("class", "chip"))
      .style("border-color", (d) => corDoProduto(d))
      .style("font-weight", (d) => (d === f.produto ? "700" : "400"))
      .style("opacity", (d) => (!focoValido || d === f.produto ? 1 : 0.5))
      .html((d) => `<i style="background:${corDoProduto(d)}"></i>${d}`);
  }

  return { update };
}
