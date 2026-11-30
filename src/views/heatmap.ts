// Vista D — Matriz/Heatmap: preço médio do produto em foco por UF (linhas) e
// mês (colunas). Marca: célula. canais: posição (UF×mês) + cor sequencial
// (preço). Escala Viridis
import * as d3 from "d3";
import { heatmapUFMes, type Filtro, type CelulaHeatmap } from "../queries";

export function createHeatmap(el: HTMLElement) {
  const titulo = d3.select(el).append("div").attr("class", "titulo-vista");

  const m = { top: 12, right: 12, bottom: 50, left: 40 };
  const largura = el.clientWidth || 720;
  const altura = 27 * 14 + m.top + m.bottom;
  const w = largura - m.left - m.right;
  const h = altura - m.top - m.bottom;

  const svg = d3.select(el).append("svg").attr("width", largura).attr("height", altura);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  const gx = g.append("g").attr("transform", `translate(0,${h})`);
  const gy = g.append("g");

  const x = d3.scaleBand<string>().range([0, w]).padding(0.03);
  const y = d3.scaleBand<string>().range([0, h]).padding(0.08);
  const cor = d3.scaleSequential(d3.interpolateViridis);

  async function update(f: Filtro) {
    const dados = await heatmapUFMes(f);
    titulo.text(`Preço médio por UF × mês — ${f.produto}`);

    const meses = Array.from(new Set(dados.map((d) => d.mes))).sort();
    const ufs = Array.from(new Set(dados.map((d) => d.uf))).sort();
    x.domain(meses);
    y.domain(ufs);
    cor.domain(d3.extent(dados, (d) => d.preco) as [number, number]);

    // Mostra ~1 rótulo de mês a cada 3 para não poluir o eixo
    gx.call(d3.axisBottom(x).tickValues(meses.filter((_d, i) => i % 3 === 0)))
      .selectAll("text")
      .attr("transform", "rotate(-60)")
      .style("text-anchor", "end")
      .attr("font-size", 9);
    gy.call(d3.axisLeft(y).tickSize(0)).selectAll("text").attr("font-size", 8);

    g.selectAll<SVGRectElement, CelulaHeatmap>("rect.cel")
      .data(dados, (d) => `${d.uf}:${d.mes}`)
      .join((enter) => {
        const r = enter.append("rect").attr("class", "cel");
        r.append("title");
        return r;
      })
      .attr("x", (d) => x(d.mes)!)
      .attr("y", (d) => y(d.uf)!)
      .attr("width", x.bandwidth())
      .attr("height", y.bandwidth())
      .attr("fill", (d) => cor(d.preco))
      // Coordenação: realça a linha da UF selecionada, esmaece as demais.
      .attr("opacity", (d) => (!f.uf || d.uf === f.uf ? 1 : 0.2))
      .select("title")
      .text((d) => `${d.uf} ${d.mes}: R$ ${d.preco.toFixed(2)}`);
  }

  return { update };
}