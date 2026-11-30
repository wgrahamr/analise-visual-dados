// Vista C — Histograma (P3: os preços são homogêneos ou dispersos? a UF
// selecionada é mais cara/barata que o Brasil como um todo?).
// Marca: barra contígua por faixa de preço (binning feito no DuckDB, faixas
// de largura fixa R$ 0,10). Canais: posição x = faixa (quantitativo),
// comprimento/posição y = % das coletas na faixa.
// Comparação UF × Brasil: o Brasil fica em barras cinza (contexto) e a UF
// selecionada é sobreposta como contorno em degrau laranja (acento). Usamos %
// e não contagem porque as amostras têm tamanhos muito diferentes (ex.: SP ~
// 30% de todas as coletas): só a frequência relativa é comparável.
// Linhas verticais tracejadas marcam as medianas.
import * as d3 from "d3";
import {
  distribuicao, resumoDistribuicao, extensaoProduto, PASSO_HIST,
  type Filtro, type BinHist, type ResumoDist,
} from "../queries";
import { COR_ACENTO, COR_NEUTRA, COR_NEUTRA_ESCURA } from "../colors";
import { criaSvg, formatBRL, formatInt, MARGEM_PADRAO, unidadeCurta } from "../scales";
import { mostraTooltip, escondeTooltip } from "../tooltip";

export function createHistogram(el: HTMLElement) {
  const titulo = d3.select(el).append("div").attr("class", "titulo-vista");
  const subtitulo = d3.select(el).append("div").attr("class", "subtitulo-vista");
  const legenda = d3.select(el).append("div").attr("class", "legenda legenda-estatica");

  const m = { ...MARGEM_PADRAO, top: 16, bottom: 46 };
  const { g, w, h } = criaSvg(el, 300, m);
  const gGrade = g.append("g").attr("class", "grade");
  const gBins = g.append("g");
  const pathUF = g.append("path").attr("fill", "none").attr("stroke", COR_ACENTO).attr("stroke-width", 2.2).style("pointer-events", "none");
  const gMedianas = g.append("g");
  const gx = g.append("g").attr("class", "eixo").attr("transform", `translate(0,${h})`);
  const gy = g.append("g").attr("class", "eixo");
  const tituloX = g.append("text").attr("class", "titulo-eixo").attr("x", w / 2).attr("y", h + 38).attr("text-anchor", "middle");
  g.append("text").attr("class", "titulo-eixo").attr("transform", "rotate(-90)")
    .attr("x", -h / 2).attr("y", -48).attr("text-anchor", "middle").text("% das coletas na faixa");
  const vazio = g.append("text").attr("class", "vazio").attr("x", w / 2).attr("y", 24).attr("text-anchor", "middle");

  const x = d3.scaleLinear().range([0, w]);
  const y = d3.scaleLinear().range([h, 0]);

  // O domínio x é fixo por produto (extensão total dos preços): consultado uma
  // vez por produto e guardado, para que filtros não "mexam" no eixo.
  const cacheDominio = new Map<string, [number, number]>();
  let ultimo = 0;

  async function update(f: Filtro, unidade: string) {
    const id = ++ultimo;
    if (!cacheDominio.has(f.produto)) cacheDominio.set(f.produto, await extensaoProduto(f.produto));
    const [br, brRes, uf, ufRes] = await Promise.all([
      distribuicao(f, false),
      resumoDistribuicao(f, false),
      f.uf ? distribuicao(f, true) : Promise.resolve([] as BinHist[]),
      f.uf ? resumoDistribuicao(f, true) : Promise.resolve(null as ResumoDist | null),
    ]);
    if (id !== ultimo) return;
    const un = unidadeCurta(unidade);

    subtitulo.html(
      `<b>P3</b> · ${f.uf ? `${f.uf} difere do Brasil?` : "Os preços são homogêneos ou dispersos?"} ` +
        (f.uf ? "" : `<span class="dica">Selecione uma UF para comparar.</span>`)
    );
    legenda.html(
      `<span class="chip-est"><i style="background:${COR_NEUTRA}"></i>Brasil (${formatInt(brRes.n)} coletas)</span>` +
        (f.uf ? `<span class="chip-est"><i class="linha" style="border-color:${COR_ACENTO}"></i>${f.uf} (${formatInt(ufRes?.n ?? 0)} coletas)</span>` : "") +
        `<span class="chip-est"><i class="tracejado"></i>mediana</span>`
    );

    // Título-conclusão: mediana e faixa central (P10–P90) do recorte.
    if (f.uf && ufRes && ufRes.n > 0 && brRes.mediana != null) {
      const dif = ufRes.mediana! - brRes.mediana;
      titulo.text(
        `Mediana em ${f.uf}: ${formatBRL(ufRes.mediana!)}, ${formatBRL(Math.abs(dif))} ${dif >= 0 ? "acima" : "abaixo"} ` +
          `do Brasil (${formatBRL(brRes.mediana)}); 80% das coletas de ${f.uf} entre ${formatBRL(ufRes.p10!)} e ${formatBRL(ufRes.p90!)}`
      );
    } else if (brRes.mediana != null) {
      titulo.text(
        `Mediana nacional de ${f.produto}: ${formatBRL(brRes.mediana)}; 80% das coletas entre ` +
          `${formatBRL(brRes.p10!)} e ${formatBRL(brRes.p90!)}`
      );
    } else titulo.text(`Distribuição de preços — ${f.produto}`);

    // Estado vazio explícito quando a UF não tem coletas do produto.
    vazio.text(f.uf && (!ufRes || ufRes.n === 0) ? `Sem coletas de ${f.produto} em ${f.uf} no período.` : "");

    x.domain(cacheDominio.get(f.produto)!);
    y.domain([0, d3.max([...br, ...uf], (d) => d.pct) ?? 1]).nice();

    // Nº de marcas proporcional à largura (~1 a cada 70 px), para os rótulos
    // "R$ 0,00" não se sobreporem quando o painel é estreito.
    gx.call(d3.axisBottom(x).ticks(Math.max(3, Math.floor(w / 70))).tickFormat((v) => formatBRL(+v)));
    gy.transition().duration(300).call(d3.axisLeft(y).ticks(5).tickFormat((v) => `${v}%`));
    gGrade.transition().duration(300).call(d3.axisLeft(y).ticks(5).tickSize(-w).tickFormat(() => ""));
    tituloX.text(`Preço de revenda (${un}) — faixas de ${formatBRL(PASSO_HIST)}`);

    // Barras do Brasil (contexto). Chave = início da faixa (estável entre filtros).
    const pctUF = new Map(uf.map((d) => [d.inicio.toFixed(2), d.pct]));
    gBins
      .selectAll<SVGRectElement, BinHist>("rect.bin")
      .data(br, (d) => d.inicio.toFixed(2))
      .join((enter) => enter.append("rect").attr("class", "bin").attr("y", h).attr("height", 0))
      .attr("fill", COR_NEUTRA)
      .attr("x", (d) => x(d.inicio))
      .attr("width", (d) => Math.max(0, x(d.fim) - x(d.inicio) - 0.5))
      .on("mousemove", (ev, d) =>
        mostraTooltip(
          ev,
          `<b>${formatBRL(d.inicio)} – ${formatBRL(d.fim)}</b><br>Brasil: ${d.pct.toFixed(1).replace(".", ",")}% (${formatInt(d.freq)} coletas)` +
            (f.uf ? `<br>${f.uf}: ${(pctUF.get(d.inicio.toFixed(2)) ?? 0).toFixed(1).replace(".", ",")}%` : "")
        )
      )
      .on("mouseleave", escondeTooltip)
      .transition()
      .duration(300)
      .attr("y", (d) => y(d.pct))
      .attr("height", (d) => h - y(d.pct));

    // Contorno em degrau da UF: completa faixas vazias com 0 para o degrau
    // descer até a base (senão a linha "pularia" sobre faixas sem coletas).
    if (uf.length) {
      const lo = d3.min(uf, (d) => d.inicio)!, hi = d3.max(uf, (d) => d.inicio)!;
      const pts: [number, number][] = [[lo, 0]];
      for (let v = lo; v <= hi + 1e-9; v += PASSO_HIST) {
        const p = pctUF.get(v.toFixed(2)) ?? 0;
        pts.push([v, p], [v + PASSO_HIST, p]);
      }
      pts.push([hi + PASSO_HIST, 0]);
      pathUF.attr("d", d3.line<[number, number]>().x((d) => x(d[0])).y((d) => y(d[1]))(pts)).style("display", null);
    } else pathUF.style("display", "none");

    // Medianas (Brasil em cinza escuro; UF em laranja).
    const medianas = [
      { k: "BR", v: brRes.mediana, cor: COR_NEUTRA_ESCURA },
      ...(f.uf && ufRes?.mediana != null ? [{ k: f.uf, v: ufRes.mediana, cor: COR_ACENTO }] : []),
    ].filter((d) => d.v != null) as { k: string; v: number; cor: string }[];
    gMedianas
      .selectAll<SVGLineElement, (typeof medianas)[number]>("line")
      .data(medianas, (d) => d.k)
      .join("line")
      .attr("y1", 0)
      .attr("y2", h)
      .attr("stroke", (d) => d.cor)
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "4 3")
      .transition()
      .duration(300)
      .attr("x1", (d) => x(d.v))
      .attr("x2", (d) => x(d.v));
  }

  return { update };
}
