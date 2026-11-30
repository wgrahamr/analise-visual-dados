// Vista B — Barras: ranking das UFs pelo preço médio do produto em foco
// Marca: barra, canais: posição+comprimento
// Interação: clique numa barra seleciona/retira a UF (coordena as outras vistas).
import * as d3 from "d3";
import { rankingPorUF, type Filtro, type BarraUF } from "../queries";
import { MARGEM_PADRAO } from "../scales";

interface Opts {
  onSelecionaUF: (uf: string | null) => void;
}

export function createBarChart(el: HTMLElement, opts: Opts) {
  const titulo = d3.select(el).append("div").attr("class", "titulo-vista");
  // Dica fixa: torna a interação de clique descobrível.
  d3.select(el).append("div").attr("class", "dica-vista").text("👆 Clique numa barra para filtrar por UF (clique de novo para limpar)");

  const m = { ...MARGEM_PADRAO, left: 40 };
  const largura = el.clientWidth || 360;
  const altura = 27 * 16 + m.top + m.bottom; // uma faixa por UF
  const w = largura - m.left - m.right;
  const h = altura - m.top - m.bottom;

  const svg = d3.select(el).append("svg").attr("width", largura).attr("height", altura);
  const g = svg.append("g").attr("transform", `translate(${m.left},${m.top})`);
  const gx = g.append("g");
  const gy = g.append("g");

  const x = d3.scaleLinear().range([0, w]);
  const y = d3.scaleBand<string>().range([0, h]).padding(0.15);

  async function update(f: Filtro) {
    const dados = await rankingPorUF(f);
    titulo.text(`Preço médio por UF — ${f.produto}`);

    x.domain([0, d3.max(dados, (d) => d.preco)! * 1.02]); // escala do zero
    y.domain(dados.map((d) => d.uf));

    gx.call(d3.axisTop(x).ticks(4).tickFormat((v) => `R$ ${(+v).toFixed(2)}`));
    gy.call(d3.axisLeft(y).tickSize(0));

    // Barras: destaque na UF selecionada, as demais ficam neutras
    const barras = g
      .selectAll<SVGRectElement, BarraUF>("rect.barra")
      .data(dados, (d) => d.uf)
      .join((enter) => {
        const r = enter.append("rect").attr("class", "barra").style("cursor", "pointer").attr("x", 0);
        r.append("title"); // tooltip nativo
        return r;
      })
      .attr("y", (d) => y(d.uf)!)
      .attr("height", y.bandwidth())
      .attr("width", (d) => x(d.preco))
      .attr("fill", (d) => (f.uf === d.uf ? "#e15759" : "#4e79a7"))
      .attr("opacity", (d) => (!f.uf || f.uf === d.uf ? 1 : 0.45))
      .on("click", (_e, d) => opts.onSelecionaUF(f.uf === d.uf ? null : d.uf)); // toggle

    barras.select("title").text((d) => `${d.uf}: R$ ${d.preco.toFixed(2)} (${d.n.toLocaleString("pt-BR")} coletas)`);
  }

  return { update };
}