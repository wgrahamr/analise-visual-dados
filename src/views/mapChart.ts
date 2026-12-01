// Vista E — Mapa coroplético (P2, faceta "onde"): vista de NAVEGAÇÃO geográfica.
// Complementa as barras: as barras comparam com precisão (comprimento), o mapa
// mostra a vizinhança entre estados (blocos regionais) e permite selecionar a UF
// clicando no território.
// Marca: área (polígono da UF). Canal: cor = desvio do preço médio da UF em
// relação à média nacional no período, em %. É a MESMA escala divergente do
// heatmap (roxo = mais caro, verde = mais barato, cinza = na média), com o
// mesmo domínio por produto — a cor significa a mesma coisa nas duas vistas.
// Projeção cônica equivalente de Albers (paralelos −2° e −22°, meridiano −54°),
// parâmetros usuais para o Brasil: preserva as áreas, evitando inflar o Sul
// como faria a Mercator.
import * as d3 from "d3";
import { rankingPorUF, mediaNacional, dominioHeatmap, type Filtro, type BarraUF } from "../queries";
import { COR_ACENTO, COR_SEM_DADO, interpoladorDesvio } from "../colors";
import { formatBRL, formatInt, formatPct } from "../scales";
import { mostraTooltip, escondeTooltip } from "../tooltip";

interface PropsUF { sigla: string; nome: string; regiao: string; }
interface FeicaoUF { type: "Feature"; properties: PropsUF; geometry: d3.GeoGeometryObjects; }
interface MalhaUF { type: "FeatureCollection"; features: FeicaoUF[]; }

const NOME_REGIAO: Record<string, string> = { N: "Norte", NE: "Nordeste", CO: "Centro-Oeste", SE: "Sudeste", S: "Sul" };

// Malha das UFs (IBGE), servida como arquivo estático e carregada uma vez.
let malha: Promise<MalhaUF> | null = null;
const carregaMalha = (): Promise<MalhaUF> =>
  (malha ??= fetch(new URL("data/ufs.geojson", window.location.href)).then((r) => r.json() as Promise<MalhaUF>));

// Domínio de cor por produto, compartilhado com o heatmap (mesma consulta).
const cacheDominio = new Map<string, number>();

interface Opts {
  onSelecionaUF: (uf: string | null) => void;
}

// O mapa fica à esquerda das barras no mesmo painel da P2: título e pergunta
// são do painel; aqui ficam a legenda, o mapa e uma nota com a leitura regional.
export function createMapChart(el: HTMLElement, opts: Opts) {
  // Legenda: gradiente amostrado da própria escala + entrada "sem coleta".
  const LW = 160;
  const svgLeg = d3.select(el).append("svg").attr("class", "legenda-mapa").attr("width", LW + 110).attr("height", 34);
  const grad = svgLeg.append("defs").append("linearGradient").attr("id", "grad-mapa");
  const gLeg = svgLeg.append("g").attr("transform", "translate(8,4)");
  gLeg.append("rect").attr("width", LW).attr("height", 9).attr("fill", "url(#grad-mapa)");
  const gLegEixo = gLeg.append("g").attr("class", "eixo").attr("transform", "translate(0,9)");
  gLeg.append("rect").attr("x", LW + 14).attr("width", 11).attr("height", 9).attr("fill", COR_SEM_DADO).attr("stroke", "#d1d5db");
  gLeg.append("text").attr("class", "rot-ref").attr("x", LW + 29).attr("y", 8).text("sem coleta");

  // Área de desenho: quadrada, ocupando a largura útil do painel.
  const estilo = getComputedStyle(el);
  const largura = Math.max(260, el.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight));
  const altura = Math.round(largura * 0.95);
  const svg = d3.select(el).append("svg")
    .attr("viewBox", `0 0 ${largura} ${altura}`)
    .style("width", "100%").style("height", "auto");
  const gUFs = svg.append("g");
  const gRotulos = svg.append("g").style("pointer-events", "none");
  const contorno = svg.append("path").attr("fill", "none").attr("stroke", COR_ACENTO)
    .attr("stroke-width", 2.5).style("pointer-events", "none");
  // Nota abaixo do mapa: leitura por região (conclusão da faceta "onde").
  const nota = d3.select(el).append("div").attr("class", "nota-mapa");

  const projecao = d3.geoConicEqualArea().parallels([-2, -22]).rotate([54, 0]);
  const caminho = d3.geoPath(projecao);
  let ultimo = 0;

  async function update(f: Filtro) {
    const id = ++ultimo;
    const geo = await carregaMalha();
    if (!cacheDominio.has(f.produto)) cacheDominio.set(f.produto, Math.ceil((await dominioHeatmap(f.produto)).dmax));
    const [ufs, media] = await Promise.all([rankingPorUF(f), mediaNacional(f)]);
    if (id !== ultimo) return;

    projecao.fitExtent([[4, 4], [largura - 4, altura - 4]], geo as d3.ExtendedFeatureCollection);
    const dmax = cacheDominio.get(f.produto)!;
    const cor = d3.scaleDiverging(interpoladorDesvio).domain([-dmax, 0, dmax]);

    // Desvio derivado do resultado das consultas: (preço da UF / média nacional − 1) · 100.
    const porUF = new Map<string, BarraUF & { desvio: number }>(
      ufs.map((d) => [d.uf, { ...d, desvio: media ? (d.preco / media - 1) * 100 : 0 }])
    );

    // Título-conclusão: região com maior e menor desvio médio (média simples das UFs).
    const porRegiao = d3.rollups([...porUF.values()], (v) => d3.mean(v, (d) => d.desvio)!, (d) => d.regiao)
      .sort((a, b) => b[1] - a[1]);
    if (porRegiao.length > 1) {
      const [rMax, vMax] = porRegiao[0];
      const [rMin, vMin] = porRegiao[porRegiao.length - 1];
      // Uma casa decimal quando o valor é menor que 1%, para não exibir "+0%".
      const pct = (v: number) => formatPct(v, Math.abs(v) < 1 ? 1 : 0);
      nota.text(
        `${NOME_REGIAO[rMax] ?? rMax} é a região mais cara (${pct(vMax)} vs. média nacional); ` +
          `${NOME_REGIAO[rMin] ?? rMin} a mais barata (${pct(vMin)})`
      );
    } else nota.text("");

    // Legenda com o mesmo domínio da escala.
    const legX = d3.scaleLinear().domain([-dmax, dmax]).range([0, LW]);
    grad.selectAll("stop").data(d3.range(0, 1.0001, 0.1)).join("stop")
      .attr("offset", (t) => `${t * 100}%`)
      .attr("stop-color", (t) => cor(legX.invert(t * LW)));
    gLegEixo.call(d3.axisBottom(legX).ticks(4).tickSize(3).tickFormat((v) => `${+v > 0 ? "+" : ""}${v}%`));

    // Um polígono por UF (data join com chave = sigla). UFs sem coleta do
    // produto ficam em cinza claro; a selecionada recebe contorno laranja e as
    // demais são esmaecidas, como no heatmap.
    gUFs.selectAll<SVGPathElement, FeicaoUF>("path")
      .data(geo.features, (d) => d.properties.sigla)
      .join("path")
      .attr("class", "uf-mapa")
      .attr("d", (d) => caminho(d))
      .attr("stroke", "#fff")
      .attr("stroke-width", 0.7)
      .on("click", (_e, d) => {
        if (!porUF.has(d.properties.sigla)) return; // sem coleta: nada a filtrar
        opts.onSelecionaUF(f.uf === d.properties.sigla ? null : d.properties.sigla);
      })
      .on("mousemove", (ev, d) => {
        const v = porUF.get(d.properties.sigla);
        mostraTooltip(
          ev,
          `<b>${d.properties.nome}</b> (${d.properties.sigla})<br>` +
            (v
              ? `${f.produto}: <b>${formatBRL(v.preco)}</b><br>${formatPct(v.desvio)} vs. média nacional<br>${formatInt(v.n)} coletas`
              : `Sem coletas de ${f.produto} no período`)
        );
      })
      .on("mouseleave", escondeTooltip)
      .style("cursor", (d) => (porUF.has(d.properties.sigla) ? "pointer" : "default"))
      .transition()
      .duration(300)
      .attr("opacity", (d) => (!f.uf || d.properties.sigla === f.uf ? 1 : 0.45))
      .attr("fill", (d) => {
        const v = porUF.get(d.properties.sigla);
        return v ? cor(v.desvio) : COR_SEM_DADO;
      });

    // Siglas só nos estados grandes o bastante para caber o texto (e na UF
    // selecionada); nos pequenos do litoral a sigla está no tooltip.
    // Posicionamento guloso: a UF selecionada primeiro, depois as maiores; uma
    // sigla que encostaria numa já posicionada (ex.: RN e PB) é omitida.
    const candidatas = geo.features
      .filter((d) => {
        const [[x0, y0], [x1, y1]] = caminho.bounds(d);
        return d.properties.sigla === f.uf || (x1 - x0 > 26 && y1 - y0 > 16);
      })
      .sort((a, b) =>
        Number(b.properties.sigla === f.uf) - Number(a.properties.sigla === f.uf) || caminho.area(b) - caminho.area(a)
      );
    const caixas: [number, number][] = [];
    const MEIA_L = 10, MEIA_A = 7; // meia largura/altura aproximada de uma sigla de 10 px
    const rotulos = candidatas.filter((d) => {
      const [cx, cy] = caminho.centroid(d);
      if (caixas.some(([x, y]) => Math.abs(x - cx) < 2 * MEIA_L && Math.abs(y - cy) < 2 * MEIA_A)) return false;
      caixas.push([cx, cy]);
      return true;
    });
    gRotulos.selectAll<SVGTextElement, FeicaoUF>("text")
      .data(rotulos, (d) => d.properties.sigla)
      .join("text")
      .attr("class", "rot-mapa")
      .attr("transform", (d) => `translate(${caminho.centroid(d)})`)
      .attr("text-anchor", "middle")
      .attr("dy", "0.35em")
      .attr("font-weight", (d) => (d.properties.sigla === f.uf ? 700 : 400))
      .text((d) => d.properties.sigla);

    // Contorno da UF selecionada desenhado por cima de tudo.
    const sel = f.uf ? geo.features.find((d) => d.properties.sigla === f.uf) : undefined;
    contorno.attr("d", sel ? caminho(sel) : null);
  }

  return { update };
}
