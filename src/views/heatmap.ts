// Vista D — Matriz/Heatmap (P4: as diferenças entre UFs são estáveis no tempo?).
// Marca: célula (área) por UF × mês. Canais: posição y = UF (categórico,
// agrupado por região — proximidade induz agrupamento), posição x = mês
// (ordinal temporal) e cor = valor da célula.
// Dois modos (mudança de codificação, taxonomia de Bertini):
//  - "Desvio da média" (padrão): (preço UF / média nacional do mês − 1)·100,
//    escala DIVERGENTE com cinza no zero. Remove a tendência comum a todas as
//    UFs e mostra quem é sistematicamente mais caro/barato — é o que P4 pergunta.
//  - "Preço": preço médio, escala SEQUENCIAL (Viridis invertida, maior = mais escuro).
// O domínio de cor é FIXO por produto (todo o período), para que a mesma cor
// signifique o mesmo valor qualquer que seja o filtro. Heatmap serve a padrões
// globais, não a leitura precisa de valores: para isso há o tooltip.
// Interação: clique numa célula/rótulo seleciona a UF (coordena com as demais).
import * as d3 from "d3";
import { heatmapUFMes, dominioHeatmap, type Filtro, type CelulaHeatmap } from "../queries";
import { COR_ACENTO, COR_SEM_DADO, interpoladorDesvio, interpoladorPreco } from "../colors";
import { criaSvg, formatBRL, formatInt, formatMes, formatPct, unidadeCurta, type Margem } from "../scales";
import { mostraTooltip, escondeTooltip } from "../tooltip";

type Modo = "desvio" | "preco";
const NOME_REGIAO: Record<string, string> = { N: "Norte", NE: "Nordeste", CO: "Centro-Oeste", SE: "Sudeste", S: "Sul" };
const ORDEM_REGIAO = ["N", "NE", "CO", "SE", "S"];

interface Opts {
  onSelecionaUF: (uf: string | null) => void;
}

// Fora da função de criação: o modo escolhido e o domínio de cor por produto
// sobrevivem quando a vista é recriada (ex.: redimensionamento da janela).
let modo: Modo = "desvio";
const cacheDominio = new Map<string, { pmin: number; pmax: number; dmax: number }>();

export function createHeatmap(el: HTMLElement, opts: Opts) {
  const titulo = d3.select(el).append("div").attr("class", "titulo-vista");
  d3.select(el).append("div").attr("class", "subtitulo-vista").html(
    `<b>P4</b> · As diferenças entre UFs são estáveis no tempo? <span class="dica">Clique numa linha para selecionar a UF.</span>`
  );

  // Alternância de codificação + legenda de cor (sempre visível).
  const barra = d3.select(el).append("div").attr("class", "barra-heatmap");
  const toggle = barra.append("div").attr("class", "toggle");
  const svgLeg = barra.append("svg").attr("width", 330).attr("height", 44);
  const gLeg = svgLeg.append("g").attr("transform", "translate(10,16)");
  const defs = svgLeg.append("defs");
  const grad = defs.append("linearGradient").attr("id", "grad-heat");
  const LW = 220;
  gLeg.append("rect").attr("width", LW).attr("height", 10).attr("fill", "url(#grad-heat)");
  const gLegEixo = gLeg.append("g").attr("class", "eixo").attr("transform", "translate(0,10)");
  const tituloLeg = gLeg.append("text").attr("class", "titulo-eixo").attr("y", -5);
  gLeg.append("rect").attr("x", LW + 18).attr("width", 12).attr("height", 10).attr("fill", COR_SEM_DADO).attr("stroke", "#d1d5db");
  gLeg.append("text").attr("class", "rot-ref").attr("x", LW + 34).attr("y", 9).text("sem coleta");

  const m: Margem = { top: 8, right: 12, bottom: 44, left: 100 };
  const { g, w, h } = criaSvg(el, 27 * 15 + m.top + m.bottom, m);
  const gFundo = g.append("g");
  const gCel = g.append("g");
  const gRegioes = g.append("g");
  const gx = g.append("g").attr("class", "eixo").attr("transform", `translate(0,${h})`);
  const gy = g.append("g").attr("class", "eixo eixo-uf");
  const destaque = g.append("rect").attr("fill", "none").attr("stroke", COR_ACENTO).attr("stroke-width", 2.5).style("pointer-events", "none");

  const x = d3.scaleBand<string>().range([0, w]).padding(0.04);
  const y = d3.scaleBand<string>().range([0, h]).padding(0.1);

  let ultimoFiltro: Filtro | null = null;
  let ultimaUnidade = "";
  let ultimo = 0;

  toggle
    .selectAll("button")
    .data<[Modo, string]>([["desvio", "Desvio da média nacional"], ["preco", "Preço médio"]])
    .join("button")
    .attr("class", "tab-ano")
    .text((d) => d[1])
    .on("click", (_e, d) => {
      modo = d[0];
      if (ultimoFiltro) update(ultimoFiltro, ultimaUnidade);
    });

  async function update(f: Filtro, unidade: string) {
    const id = ++ultimo;
    ultimoFiltro = f;
    ultimaUnidade = unidade;
    if (!cacheDominio.has(f.produto)) cacheDominio.set(f.produto, await dominioHeatmap(f.produto));
    const dados = await heatmapUFMes(f);
    if (id !== ultimo) return;
    const dom = cacheDominio.get(f.produto)!;
    const un = unidadeCurta(unidade);
    toggle.selectAll<HTMLButtonElement, [Modo, string]>("button").classed("ativo", (d) => d[0] === modo);

    // Escala de cor conforme a ESTRUTURA do atributo: desvio é divergente
    // (ponto médio 0 = média nacional), preço é sequencial.
    const dmax = Math.ceil(dom.dmax);
    const cor =
      modo === "desvio"
        ? d3.scaleDiverging(interpoladorDesvio).domain([-dmax, 0, dmax])
        : d3.scaleSequential(interpoladorPreco).domain([dom.pmin, dom.pmax]);
    const valor = (d: CelulaHeatmap) => (modo === "desvio" ? d.desvio : d.preco);

    // Legenda: gradiente amostrado da própria escala + eixo com unidade.
    const amostras = d3.range(0, 1.0001, 0.1);
    const dLeg = cor.domain();
    const legX = d3.scaleLinear().domain([dLeg[0], dLeg[dLeg.length - 1]]).range([0, LW]);
    grad.selectAll("stop").data(amostras).join("stop")
      .attr("offset", (t) => `${t * 100}%`)
      .attr("stop-color", (t) => cor(legX.invert(t * LW)) as string);
    // No modo preço, a unidade já está no título da legenda: as marcas mostram
    // só o número ("4,00") e são no máximo 4, para não se sobreporem nos 220 px.
    // Se a faixa de preços for estreita (ex.: etanol), pede marcas mais finas
    // para que a legenda tenha pelo menos 3 valores de referência.
    let marcas = legX.ticks(modo === "desvio" ? 5 : 4);
    if (marcas.length < 3) marcas = legX.ticks(6);
    gLegEixo.call(
      d3.axisBottom(legX).tickValues(marcas).tickSize(4)
        .tickFormat((v) =>
          modo === "desvio"
            ? `${+v > 0 ? "+" : ""}${v}%`
            : (+v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        )
    );
    tituloLeg.text(
      modo === "desvio"
        ? "Desvio da média nacional do mês (verde = mais barato, roxo = mais caro)"
        : `Preço médio mensal (${un}) — mais escuro = mais caro`
    );

    // Linhas: UFs ordenadas por região e depois alfabeticamente.
    const ufs = Array.from(new Map(dados.map((d) => [d.uf, d.regiao])))
      .sort((a, b) => ORDEM_REGIAO.indexOf(a[1]) - ORDEM_REGIAO.indexOf(b[1]) || a[0].localeCompare(b[0]));
    const meses = Array.from(new Set(dados.map((d) => d.mes))).sort();
    x.domain(meses);
    y.domain(ufs.map((d) => d[0]));
    y.range([0, (h / 27) * ufs.length]);

    // Título-conclusão: UF mais vezes no topo (mais cara) e na base.
    if (dados.length) {
      const porMes = d3.group(dados, (d) => d.mes);
      const contaMax = d3.rollup([...porMes.values()].map((cs) => d3.greatest(cs, (c) => c.preco)!.uf), (v) => v.length, (d) => d);
      const contaMin = d3.rollup([...porMes.values()].map((cs) => d3.least(cs, (c) => c.preco)!.uf), (v) => v.length, (d) => d);
      const [ufMax, nMax] = d3.greatest([...contaMax], (d) => d[1])!;
      const [ufMin, nMin] = d3.greatest([...contaMin], (d) => d[1])!;
      const medDesvio = d3.rollup(dados, (v) => d3.mean(v, (d) => d.desvio)!, (d) => d.uf);
      titulo.text(
        `${ufMax} foi a UF mais cara em ${nMax} de ${meses.length} meses (${formatPct(medDesvio.get(ufMax)!, 0)} vs. média); ` +
          `${ufMin} a mais barata em ${nMin} (${formatPct(medDesvio.get(ufMin)!, 0)})`
      );
    } else titulo.text(`Preço de ${f.produto} por UF × mês`);

    // Eixos: ~1 rótulo a cada 3 meses (para não poluir), formatado "mar/24".
    const passo = meses.length > 18 ? 3 : 1;
    gx.call(d3.axisBottom(x).tickValues(meses.filter((_d, i) => i % passo === 0)).tickFormat((d) => formatMes(d)))
      .selectAll("text")
      .attr("transform", "rotate(-45)")
      .style("text-anchor", "end")
      .attr("dx", "-0.4em")
      .attr("dy", "0.5em");
    gy.call(d3.axisLeft(y).tickSize(0).tickPadding(4));
    gy.selectAll<SVGTextElement, string>(".tick text")
      .style("cursor", "pointer")
      .attr("fill", (d) => (d === f.uf ? COR_ACENTO : "currentColor"))
      .attr("font-weight", (d) => (d === f.uf ? 700 : 400))
      .on("click", (_e, d) => opts.onSelecionaUF(f.uf === d ? null : d));

    // Rótulos de região à esquerda (primeira UF de cada grupo) + separadores.
    const inicioRegiao = ufs.filter((d, i) => i === 0 || ufs[i - 1][1] !== d[1]);
    gRegioes.selectAll("text").data(inicioRegiao, (d: any) => d[1]).join("text")
      .attr("class", "rot-regiao").attr("x", -34).attr("y", (d) => y(d[0])! + y.bandwidth() / 2)
      .attr("dy", "0.35em").attr("text-anchor", "end").text((d) => NOME_REGIAO[d[1]] ?? d[1]);
    gRegioes.selectAll("line").data(inicioRegiao.slice(1), (d: any) => d[1]).join("line")
      .attr("x1", -98).attr("x2", w).attr("stroke", "#9ca3af").attr("stroke-width", 1)
      .attr("y1", (d) => y(d[0])! - (y.step() * y.paddingInner()) / 2)
      .attr("y2", (d) => y(d[0])! - (y.step() * y.paddingInner()) / 2);

    // Fundo: toda combinação UF × mês, em cinza claro = "sem coleta" (GNV não
    // é coletado em todas as UFs/meses; sem isso a ausência se confundiria
    // com o fundo da página).
    const combos = ufs.flatMap(([u]) => meses.map((mes) => ({ uf: u, mes })));
    gFundo.selectAll<SVGRectElement, { uf: string; mes: string }>("rect")
      .data(combos, (d) => `${d.uf}:${d.mes}`)
      .join("rect")
      .attr("fill", COR_SEM_DADO)
      .attr("x", (d) => x(d.mes)!)
      .attr("y", (d) => y(d.uf)!)
      .attr("width", x.bandwidth())
      .attr("height", y.bandwidth());

    gCel
      .selectAll<SVGRectElement, CelulaHeatmap>("rect.cel")
      .data(dados, (d) => `${d.uf}:${d.mes}`)
      .join("rect")
      .attr("class", "cel")
      .on("click", (_e, d) => opts.onSelecionaUF(f.uf === d.uf ? null : d.uf))
      .on("mousemove", (ev, d) =>
        mostraTooltip(
          ev,
          `<b>${d.uf}</b> (${NOME_REGIAO[d.regiao] ?? d.regiao}) · ${formatMes(d.mes)}<br>` +
            `Preço médio: <b>${formatBRL(d.preco)}</b> ${un}<br>` +
            `${formatPct(d.desvio)} vs. média nacional do mês<br>${formatInt(d.n)} coletas`
        )
      )
      .on("mouseleave", escondeTooltip)
      .attr("x", (d) => x(d.mes)!)
      .attr("y", (d) => y(d.uf)!)
      .attr("width", x.bandwidth())
      .attr("height", y.bandwidth())
      // Coordenação: com UF selecionada, as demais linhas ficam esmaecidas
      // e a linha da UF ganha contorno laranja (mesma cor de acento das barras).
      .attr("opacity", (d) => (!f.uf || d.uf === f.uf ? 1 : 0.3))
      .transition()
      .duration(300)
      .attr("fill", (d) => cor(valor(d)) as string);

    if (f.uf && y.domain().includes(f.uf)) {
      destaque.style("display", null)
        .attr("x", -2).attr("y", y(f.uf)! - 2).attr("width", w + 4).attr("height", y.bandwidth() + 4);
    } else destaque.style("display", "none");
  }

  return { update };
}
