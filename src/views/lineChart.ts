// Vista A — Linha (P1: como o preço de cada combustível evoluiu?).
// Marca: linha (uma por produto). Canais: posição x = mês (temporal, scaleUtc),
// posição y = preço médio mensal (quantitativo), matiz = produto (categórico).
// É a vista de OVERVIEW temporal: mostra sempre o período inteiro e é nela que
// o usuário recorta o período com um brush (filtra as outras três vistas).
// O produto em foco fica destacado (traço grosso); os demais ficam esmaecidos
// como contexto. Linhas de produtos com unidades diferentes nunca dividem eixo.
import * as d3 from "d3";
import { serieMensal, grupoDeUnidade, type Filtro, type PontoSerie } from "../queries";
import { corDoProduto } from "../colors";
import { criaSvg, formatBRL, formatData, formatPct, rotuloPreco, type Margem } from "../scales";
import { mostraTooltip, escondeTooltip } from "../tooltip";

const parseMes = d3.utcParse("%Y-%m-%d");
const fmtISO = d3.utcFormat("%Y-%m-%d");

interface Opts {
  onPeriodo: (p: [string, string] | null) => void; // brush -> período
  onProduto: (p: string) => void; // clique na legenda -> produto em foco
}

export function createLineChart(el: HTMLElement, opts: Opts) {
  const titulo = d3.select(el).append("div").attr("class", "titulo-vista");
  const subtitulo = d3.select(el).append("div").attr("class", "subtitulo-vista");
  // Legenda em HTML: cada chip é clicável e troca o produto em foco.
  const legenda = d3.select(el).append("div").attr("class", "legenda");

  // Margem direita larga para os rótulos diretos no fim de cada linha.
  const m: Margem = { top: 14, right: 168, bottom: 40, left: 64 };
  const { g, w, h } = criaSvg(el, 280, m);
  const gGrade = g.append("g").attr("class", "grade");
  const gLinhas = g.append("g");
  const gRotulos = g.append("g");
  const gx = g.append("g").attr("class", "eixo").attr("transform", `translate(0,${h})`);
  const gy = g.append("g").attr("class", "eixo");
  const tituloY = g.append("text").attr("class", "titulo-eixo").attr("transform", "rotate(-90)")
    .attr("x", -h / 2).attr("y", -50).attr("text-anchor", "middle");
  const regua = g.append("line").attr("class", "regua").attr("y1", 0).attr("y2", h).style("opacity", 0);
  const vazio = g.append("text").attr("class", "vazio").attr("x", w / 2).attr("y", h / 2).attr("text-anchor", "middle");
  const gBrush = g.append("g").attr("class", "brush");

  const x = d3.scaleUtc().range([0, w]);
  const y = d3.scaleLinear().range([h, 0]);
  const linha = d3.line<PontoSerie>().x((d) => x(parseMes(d.mes)!)).y((d) => y(d.preco));

  let dadosAtuais: PontoSerie[] = [];
  let filtroAtual: Filtro;

  // ----- Brush: seleciona um intervalo de meses (filtragem por período). -----
  // Ao soltar, a seleção é "encaixada" em meses inteiros: [1º mês, mês final + 1)
  // e vira o período do estado compartilhado. Clique sem arrastar limpa o período.
  const brush = d3.brushX().extent([[0, 0], [w, h]]).on("end", (ev: d3.D3BrushEvent<unknown>) => {
    if (!ev.sourceEvent) return; // movimentos programáticos não realimentam o estado
    if (!ev.selection) { opts.onPeriodo(null); return; }
    const [x0, x1] = ev.selection as [number, number];
    const ini = d3.utcMonth.round(x.invert(x0));
    let fimIncl = d3.utcMonth.round(x.invert(x1));
    if (fimIncl < ini) fimIncl = ini;
    opts.onPeriodo([fmtISO(ini), fmtISO(d3.utcMonth.offset(fimIncl, 1))]);
  });
  gBrush.call(brush);

  // Hover (detalhes sob demanda): régua vertical + valores de todos os produtos
  // no mês mais próximo do cursor. Escutamos no grupo do brush, que recebe os
  // eventos do mouse por cima das linhas.
  gBrush
    .on("mousemove.tip", (ev: MouseEvent) => {
      if (!dadosAtuais.length) return;
      const [px] = d3.pointer(ev, g.node());
      const mes = d3.utcMonth.round(x.invert(px));
      const iso = fmtISO(mes);
      const doMes = dadosAtuais.filter((d) => d.mes === iso).sort((a, b) => b.preco - a.preco);
      if (!doMes.length) return;
      regua.attr("x1", x(mes)).attr("x2", x(mes)).style("opacity", 1);
      const linhas = doMes
        .map((d) => `<div style="font-weight:${d.produto === filtroAtual.produto ? 700 : 400}">
           <i class="sw" style="background:${corDoProduto(d.produto)}"></i>${d.produto}: ${formatBRL(d.preco)}</div>`)
        .join("");
      mostraTooltip(ev, `<b>${formatData(mes)}${filtroAtual.uf ? " · " + filtroAtual.uf : " · Brasil"}</b>${linhas}`);
    })
    .on("mouseleave.tip", () => { regua.style("opacity", 0); escondeTooltip(); });

  let ultimo = 0; // descarta respostas de consultas antigas (cliques rápidos)

  async function update(f: Filtro, unidade: string) {
    const id = ++ultimo;
    const dados = await serieMensal(f);
    if (id !== ultimo) return;
    dadosAtuais = dados;
    filtroAtual = f;

    const local = f.uf ? ` em ${f.uf}` : " no Brasil";
    const grupo = grupoDeUnidade(f.produto);
    subtitulo.html(
      `<b>P1</b> · Como o preço evoluiu${local}? ` +
        `<span class="dica">Arraste para recortar o período.</span>` +
        (grupo.length === 1 ? ` <span class="dica">GNV (R$/m³) é exibido à parte.</span>` : "")
    );

    // Legenda clicável (mudança de foco). O produto em foco fica em negrito.
    legenda
      .selectAll<HTMLButtonElement, string>("button.chip")
      .data(grupo, (d) => d)
      .join((enter) => enter.append("button").attr("class", "chip"))
      .attr("title", (d) => `Colocar ${d} em foco`)
      .classed("foco", (d) => d === f.produto)
      .html((d) => `<i style="background:${corDoProduto(d)}"></i>${d}`)
      .on("click", (_e, d) => opts.onProduto(d));

    const porProduto = d3.group(dados, (d) => d.produto);
    const foco = porProduto.get(f.produto) ?? [];

    // Estado vazio: a UF não tem coletas deste produto.
    vazio.text(dados.length ? "" : `Sem coletas de ${f.produto}${local}.`);
    if (!foco.length) titulo.text(`Evolução do preço de ${f.produto}${local}`);
    else {
      // Título-conclusão: variação do produto em foco do 1º ao último mês.
      const a = foco[0], b = foco[foco.length - 1];
      titulo.text(
        `${f.produto}${local}: de ${formatBRL(a.preco)} (${formatData(parseMes(a.mes)!)}) para ` +
          `${formatBRL(b.preco)} (${formatData(parseMes(b.mes)!)}), ${formatPct((b.preco / a.preco - 1) * 100)}`
      );
    }

    if (!dados.length) {
      gLinhas.selectAll("path").remove();
      gRotulos.selectAll("text").remove();
      return;
    }

    // Escalas. Em gráfico de LINHA o eixo y não precisa começar no zero (a
    // tarefa é ler variação/tendência, codificada por posição, não comprimento).
    x.domain(d3.extent(dados, (d) => parseMes(d.mes)!) as [Date, Date]);
    y.domain([d3.min(dados, (d) => d.preco)! * 0.97, d3.max(dados, (d) => d.preco)! * 1.03]).nice();

    gx.call(d3.axisBottom(x).ticks(d3.utcMonth.every(6)).tickFormat((d) => formatData(d as Date)));
    gy.transition().duration(300).call(d3.axisLeft(y).ticks(5).tickFormat((v) => formatBRL(+v)));
    gGrade.transition().duration(300).call(d3.axisLeft(y).ticks(5).tickSize(-w).tickFormat(() => ""));
    tituloY.text(rotuloPreco(unidade, "Preço médio mensal"));

    // Uma path por produto (data join com chave = produto).
    // Ordena para desenhar o produto em foco por último (fica por cima).
    const series = [...porProduto].sort(
      (a, b) => Number(a[0] === f.produto) - Number(b[0] === f.produto)
    );
    gLinhas
      .selectAll<SVGPathElement, [string, PontoSerie[]]>("path")
      .data(series, (d) => d[0])
      .join("path")
      .attr("fill", "none")
      .attr("stroke", (d) => corDoProduto(d[0]))
      .attr("stroke-linejoin", "round")
      .order()
      .transition()
      .duration(300)
      .attr("stroke-width", (d) => (d[0] === f.produto ? 3 : 1.5))
      .attr("opacity", (d) => (d[0] === f.produto ? 1 : 0.35))
      .attr("d", (d) => linha(d[1]));

    // Rótulos diretos no fim de cada linha (dispensam ir até a legenda e
    // reforçam a cor com texto). Um "relaxamento" simples evita sobreposição:
    // cada rótulo fica pelo menos uma linha de texto (15 px, maior que a altura
    // da fonte de 11 px) abaixo do anterior.
    const ESPACO_ROTULO = 15;
    const rot = series.map(([p, pts]) => ({ p, v: pts[pts.length - 1].preco, y: y(pts[pts.length - 1].preco) }));
    rot.sort((a, b) => a.y - b.y);
    for (let i = 1; i < rot.length; i++) {
      if (rot[i].y - rot[i - 1].y < ESPACO_ROTULO) rot[i].y = rot[i - 1].y + ESPACO_ROTULO;
    }
    gRotulos
      .selectAll<SVGTextElement, (typeof rot)[number]>("text")
      .data(rot, (d) => d.p)
      .join("text")
      .attr("class", "rot-linha")
      .attr("x", w + 6)
      .attr("dy", "0.32em")
      .attr("fill", (d) => corDoProduto(d.p))
      .attr("font-weight", (d) => (d.p === f.produto ? 700 : 400))
      .attr("opacity", (d) => (d.p === f.produto ? 1 : 0.75))
      .text((d) => `${d.p.replace("GASOLINA ADITIVADA", "G. ADITIVADA")} ${formatBRL(d.v)}`)
      .transition()
      .duration(300)
      .attr("y", (d) => d.y);

    // Reflete o período do estado no brush (ex.: quando vem dos botões de ano).
    if (f.periodo) {
      const ini = parseMes(f.periodo[0])!;
      const fimIncl = d3.utcMonth.offset(parseMes(f.periodo[1])!, -1);
      let x0 = Math.max(0, x(ini)), x1 = Math.min(w, x(fimIncl));
      if (x1 - x0 < 6) { x0 -= 3; x1 += 3; } // um único mês: faixa visível
      gBrush.call(brush.move, [x0, x1]);
    } else {
      gBrush.call(brush.move, null);
    }
  }

  return { update };
}
