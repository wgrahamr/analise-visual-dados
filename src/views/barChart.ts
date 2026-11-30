// Vista B — Barras (P2: quais UFs pagam mais caro e quão longe da média?).
// Marca: barra horizontal (uma por UF). Canais: comprimento = preço médio no
// período (quantitativo, 3º canal mais preciso e o melhor livre aqui) e
// posição y = UF (categórico), ordenada por valor para a tarefa de ranking.
// Barras horizontais porque são 27 rótulos; escala do zero (comprimento honesto).
// Cor: cinza neutro; a UF selecionada em laranja de acento (pop-out), a mesma
// cor que a marca em todas as outras vistas. Linha tracejada = média nacional
// (contexto para cada barra: acima/abaixo da média).
// Interação: clique numa barra (ou no rótulo da UF) seleciona/retira a UF.
import * as d3 from "d3";
import { rankingPorUF, mediaNacional, type Filtro, type BarraUF } from "../queries";
import { COR_ACENTO, COR_NEUTRA, COR_NEUTRA_ESCURA } from "../colors";
import { criaSvg, formatBRL, formatInt, formatPct, rotuloPreco, type Margem } from "../scales";
import { mostraTooltip, escondeTooltip } from "../tooltip";

interface Opts {
  onSelecionaUF: (uf: string | null) => void;
}

export function createBarChart(el: HTMLElement, opts: Opts) {
  const titulo = d3.select(el).append("div").attr("class", "titulo-vista");
  // Pergunta + dica fixa: torna a interação de clique descobrível.
  d3.select(el).append("div").attr("class", "subtitulo-vista").html(
    `<b>P2</b> · Quais UFs pagam mais caro e quão longe estão da média nacional? ` +
      `<span class="dica">Clique numa barra para filtrar por UF (clique de novo para limpar).</span>`
  );

  const m: Margem = { top: 40, right: 64, bottom: 22, left: 40 };
  const { g, w, h } = criaSvg(el, 27 * 17 + m.top + m.bottom, m); // uma faixa por UF
  const gx = g.append("g").attr("class", "eixo");
  const gy = g.append("g").attr("class", "eixo eixo-uf");
  const tituloX = g.append("text").attr("class", "titulo-eixo").attr("x", w / 2).attr("y", -28).attr("text-anchor", "middle");
  const gBarras = g.append("g");
  const gValores = g.append("g");
  const gMedia = g.append("g").attr("class", "ref-media");
  gMedia.append("line").attr("y1", -4).attr("y2", h + 4).attr("stroke", COR_NEUTRA_ESCURA).attr("stroke-dasharray", "4 3");
  const rotMedia = gMedia.append("text").attr("y", h + 16).attr("text-anchor", "middle").attr("class", "rot-ref");

  const x = d3.scaleLinear().range([0, w]);
  const y = d3.scaleBand<string>().range([0, h]).padding(0.15);

  let ultimo = 0;

  async function update(f: Filtro, unidade: string) {
    const id = ++ultimo;
    const [dados, media] = await Promise.all([rankingPorUF(f), mediaNacional(f)]);
    if (id !== ultimo) return;

    // Título-conclusão (camada de negócio): extremos e amplitude do ranking.
    if (dados.length) {
      const maior = dados[0], menor = dados[dados.length - 1];
      titulo.text(
        `${maior.uf} tem o maior preço médio de ${f.produto} (${formatBRL(maior.preco)}) e ${menor.uf} o menor ` +
          `(${formatBRL(menor.preco)}): ${formatPct((maior.preco / menor.preco - 1) * 100, 0).replace("+", "")} mais caro`
      );
    } else titulo.text(`Preço médio de ${f.produto} por UF`);

    // Escala do zero: o comprimento da barra precisa ser proporcional ao valor.
    x.domain([0, d3.max(dados, (d) => d.preco)! * 1.02]);
    y.domain(dados.map((d) => d.uf));
    y.range([0, (h / 27) * dados.length]); // GNV tem 22 UFs: mantém a altura da faixa

    gx.transition().duration(300).call(d3.axisTop(x).ticks(4).tickFormat((v) => formatBRL(+v)));
    tituloX.text(rotuloPreco(unidade, "Preço médio no período"));
    gy.call(d3.axisLeft(y).tickSize(0).tickPadding(6));
    // Rótulo da UF também é clicável (alvo maior) e fica laranja quando selecionado.
    gy.selectAll<SVGTextElement, string>(".tick text")
      .style("cursor", "pointer")
      .attr("fill", (d) => (d === f.uf ? COR_ACENTO : "currentColor"))
      .attr("font-weight", (d) => (d === f.uf ? 700 : 400))
      .on("click", (_e, d) => opts.onSelecionaUF(f.uf === d ? null : d));

    const tooltip = (ev: MouseEvent, d: BarraUF) =>
      mostraTooltip(
        ev,
        `<b>${d.uf}</b> (região ${d.regiao})<br>${f.produto}: <b>${formatBRL(d.preco)}</b>` +
          (media ? `<br>${formatPct((d.preco / media - 1) * 100)} vs. média nacional` : "") +
          `<br>${formatInt(d.n)} coletas`
      );

    gBarras
      .selectAll<SVGRectElement, BarraUF>("rect.barra")
      .data(dados, (d) => d.uf)
      .join((enter) => enter.append("rect").attr("class", "barra").attr("x", 0).attr("width", 0).attr("y", (d) => y(d.uf)!))
      .on("click", (_e, d) => opts.onSelecionaUF(f.uf === d.uf ? null : d.uf)) // toggle
      .on("mousemove", tooltip)
      .on("mouseleave", escondeTooltip)
      .attr("fill", (d) => (f.uf === d.uf ? COR_ACENTO : COR_NEUTRA))
      .transition()
      .duration(300)
      .attr("y", (d) => y(d.uf)!)
      .attr("height", y.bandwidth())
      .attr("width", (d) => x(d.preco));

    // Valores escritos na ponta (rótulo direto: dispensa estimar no eixo).
    gValores
      .selectAll<SVGTextElement, BarraUF>("text")
      .data(dados, (d) => d.uf)
      .join("text")
      .attr("class", "valor")
      .attr("dy", "0.35em")
      .attr("font-weight", (d) => (d.uf === f.uf ? 700 : 400))
      .attr("fill", (d) => (d.uf === f.uf ? COR_ACENTO : "#374151"))
      .text((d) => formatBRL(d.preco))
      .transition()
      .duration(300)
      .attr("x", (d) => x(d.preco) + 4)
      .attr("y", (d) => y(d.uf)! + y.bandwidth() / 2);

    // Linha de referência: média nacional das coletas no período.
    if (media) {
      const fundo = y.range()[1];
      gMedia.select("line").attr("y2", fundo + 4);
      gMedia.style("display", null).transition().duration(300).attr("transform", `translate(${x(media)},0)`);
      rotMedia.attr("y", fundo + 16).text(`média nacional ${formatBRL(media)}`);
    } else gMedia.style("display", "none");
  }

  return { update };
}
