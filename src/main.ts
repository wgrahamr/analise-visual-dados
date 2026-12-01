// Bootstrap da aplicação: inicializa o DuckDB-Wasm, monta o layout, cria as
// vistas e coordena o estado de filtro entre elas (produto, UF e período).
//
// Arquitetura (aula 02 / 12): um único objeto `filtro` é o estado compartilhado.
// Toda interação (menu, botões de ano, brush na linha, clique em barra/heatmap,
// legenda) altera o estado e chama atualizar(), que dispara novas consultas SQL
// no DuckDB e redesenha todas as vistas a partir do resultado (linked views).
import "./style.css";
import { initDB } from "./db";
import { listaProdutos, listaAnos, resumoGeral, kpis, mediaNacional, type Filtro, type Produto } from "./queries";
import { createLineChart } from "./views/lineChart";
import { createBarChart } from "./views/barChart";
import { createHistogram } from "./views/histogram";
import { createHeatmap } from "./views/heatmap";
import { createMapChart } from "./views/mapChart";
import { formatBRL, formatInt, formatMes, formatPct, unidadeCurta } from "./scales";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `<div id="carregando">Carregando 3 milhões de preços no DuckDB-Wasm…</div>`;

// Estado global compartilhado pelas vistas.
const filtro: Filtro = { produto: "GASOLINA", uf: null, periodo: null };

const URL_ANP =
  "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis";

// Período [AAAA-MM-DD, AAAA-MM-DD) -> "jan/24 – dez/24"
const textoPeriodo = (p: [string, string]) => {
  const [a, b] = p;
  const fim = new Date(`${b}T00:00:00Z`);
  fim.setUTCMonth(fim.getUTCMonth() - 1);
  return `${formatMes(a.slice(0, 7))} – ${formatMes(fim.toISOString().slice(0, 7))}`;
};

async function main() {
  await initDB();
  const [produtos, anos, resumo] = await Promise.all([listaProdutos(), listaAnos(), resumoGeral()]);
  const unidadeDe = (p: string) => produtos.find((d: Produto) => d.produto === p)?.unidade ?? "R$ / litro";
  const totalProduto = (p: string) => produtos.find((d) => d.produto === p)?.n ?? 0;

  // ----- Layout: propósito em uma linha, controles fixos, vistas em grade
  // (overview temporal no topo, comparação e distribuição no meio, matriz
  // detalhada embaixo — hierarquia overview → detalhe). Público, perguntas
  // completas e o passo a passo de uso ficam no relatório (relatorio.md);
  // na interface, cada vista traz só a sua pergunta e a dica de interação. -----
  app.innerHTML = `
    <header>
      <h1>Preços de Combustíveis no Brasil (ANP)</h1>
      <p class="proposito">Onde e quando o combustível fica mais caro no Brasil: evolução, diferenças
        regionais e dispersão dos preços de revenda. Selecionar uma UF a destaca em
        <span class="acento">laranja</span> em todas as vistas.</p>
      <!-- Orientação de uso: recolhida por padrão para não competir com as vistas. -->
      <details class="como-usar">
        <summary>Como usar</summary>
        <ol>
          <li><b>Produto:</b> escolha no menu ou clique na legenda do gráfico de linha. Todas as vistas passam a mostrar esse produto.</li>
          <li><b>Período:</b> use os botões de ano ou <b>arraste sobre o gráfico de linha</b>. Clicar fora da seleção desfaz o recorte.</li>
          <li><b>UF:</b> clique num estado do mapa, numa barra ou numa linha do heatmap. A UF fica <span class="acento">laranja</span> em todas as vistas, e a linha, o histograma e os indicadores passam a mostrar os dados dela. Clique de novo para desmarcar.</li>
          <li><b>Heatmap:</b> alterne entre "Desvio da média nacional" e "Preço médio".</li>
          <li><b>Detalhes:</b> passe o mouse sobre linhas, estados, barras, faixas e células para ver os valores exatos e o nº de coletas.</li>
          <li><b>Filtros ativos</b> aparecem na barra fixa, com o contador de coletas; o <b>✕</b> remove cada um e <b>Limpar filtros</b> volta à visão geral.</li>
        </ol>
      </details>
    </header>
    <section class="barra-fixa">
      <div class="controles">
        <label>Produto:
          <select id="sel-produto">
            ${produtos.map((p) => `<option value="${p.produto}">${p.produto} (${unidadeCurta(p.unidade)})</option>`).join("")}
          </select>
        </label>
        <span class="grupo-ano">Período:
          <span id="tabs-ano">
            <button class="tab-ano" data-ano="">Todos</button>
            ${anos.map((a) => `<button class="tab-ano" data-ano="${a.ano}">${a.ano}</button>`).join("")}
          </span>
        </span>
        <button id="btn-limpar">Limpar filtros</button>
        <span id="contador"></span>
      </div>
      <div id="filtros-ativos"></div>
    </section>
    <section class="kpis" id="kpis"></section>
    <main>
      <div class="painel largo" id="v-linha"></div>
      <div class="painel duplo" id="p2">
        <div class="titulo-vista" id="p2-titulo"></div>
        <div class="subtitulo-vista"><b>P2</b> · Onde fica mais caro, e quão longe da média nacional?
          <span class="dica">Clique num estado ou numa barra para selecionar a UF.</span></div>
        <div class="p2-corpo">
          <div class="sub-vista" id="v-mapa"></div>
          <div class="sub-vista" id="v-barras"></div>
        </div>
      </div>
      <div class="painel" id="v-hist"></div>
      <div class="painel largo" id="v-heatmap"></div>
    </main>
    <footer id="sobre">
      <b>Fonte:</b> <a href="${URL_ANP}" target="_blank" rel="noopener">ANP — Série Histórica de Preços de Combustíveis</a>
      (CC-BY); malha das UFs: <a href="https://servicodados.ibge.gov.br/api/docs/malhas?versao=3" target="_blank" rel="noopener">IBGE</a> · ${formatInt(resumo.n)} coletas em ${resumo.ufs} UFs e ${formatInt(resumo.municipios)} municípios,
      ${formatMes(resumo.ini.slice(0, 7))} a ${formatMes(resumo.fim.slice(0, 7))}.
      <b>Ressalvas:</b> amostra de postos; a média nacional é ponderada pelo nº de coletas de cada UF;
      GNV em R$/m³ e só em parte das UFs; 2026 vai até junho.
    </footer>`;

  (document.querySelector("#sel-produto") as HTMLSelectElement).value = filtro.produto;

  // ----- Vistas -----
  // Cada vista mede a largura do seu painel ao ser criada (margin convention).
  // Se a janela muda de largura, as vistas são recriadas com a nova medida e
  // redesenhadas com o MESMO estado de filtro — evita gráficos ampliados (texto
  // gigante) ou espremidos quando a página foi aberta numa janela estreita.
  const selecionaUF = (uf: string | null) => { filtro.uf = uf; atualizar(); };
  const PAINEIS = ["#v-linha", "#v-mapa", "#v-barras", "#v-hist", "#v-heatmap"];
  const painel = (id: string) => document.querySelector<HTMLElement>(id)!;
  let linha!: ReturnType<typeof createLineChart>;
  let mapa!: ReturnType<typeof createMapChart>;
  let barras!: ReturnType<typeof createBarChart>;
  let hist!: ReturnType<typeof createHistogram>;
  let heat!: ReturnType<typeof createHeatmap>;

  function criaVistas() {
    PAINEIS.forEach((id) => (painel(id).innerHTML = ""));
    linha = createLineChart(painel("#v-linha"), {
      onPeriodo: (p) => { filtro.periodo = p; atualizar(); },
      onProduto: (p) => { filtro.produto = p; atualizar(); },
    });
    mapa = createMapChart(painel("#v-mapa"), { onSelecionaUF: selecionaUF });
    barras = createBarChart(painel("#v-barras"), { onSelecionaUF: selecionaUF, titulo: painel("#p2-titulo") });
    hist = createHistogram(painel("#v-hist"));
    heat = createHeatmap(painel("#v-heatmap"), { onSelecionaUF: selecionaUF });
  }
  criaVistas();

  // Observa a largura do painel principal (pega redimensionamento da janela,
  // abertura de barra de rolagem etc.) e recria as vistas com atraso de 250 ms.
  let larguraAnterior = painel("#v-linha").clientWidth;
  let timer: number | undefined;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const largura = painel("#v-linha").clientWidth;
      if (Math.abs(largura - larguraAnterior) < 8) return; // ignora variações mínimas
      larguraAnterior = largura;
      criaVistas();
      atualizar();
    }, 250);
  }).observe(painel("#v-linha"));

  let ultimo = 0;

  // Redesenha todas as vistas com o filtro corrente (coordenação).
  async function atualizar() {
    const id = ++ultimo;
    const un = unidadeDe(filtro.produto);
    (document.querySelector("#sel-produto") as HTMLSelectElement).value = filtro.produto;
    marcaAnoAtivo();
    const [k] = await Promise.all([
      atualizaKpis(id, un),
      linha.update(filtro, un),
      mapa.update(filtro),
      barras.update(filtro, un),
      hist.update(filtro, un),
      heat.update(filtro, un),
    ]);
    if (id === ultimo) renderFiltrosAtivos(k);
  }

  // Destaca o botão de ano que corresponde ao período atual (se houver).
  function marcaAnoAtivo() {
    document.querySelectorAll<HTMLButtonElement>(".tab-ano[data-ano]").forEach((b) => {
      const a = b.dataset.ano;
      const ativo = a ? filtro.periodo?.[0] === `${a}-01-01` && filtro.periodo?.[1] === `${+a + 1}-01-01` : !filtro.periodo;
      b.classList.toggle("ativo", ativo);
    });
  }

  // KPIs do topo (overview): número sempre com contexto (vs. média nacional
  // ou vs. início do período), seguindo a camada de negócio do padrão.
  async function atualizaKpis(id: number, unidade: string): Promise<number | null> {
    const [k, media] = await Promise.all([kpis(filtro), mediaNacional(filtro)]);
    if (id !== ultimo) return null;
    const un = unidadeCurta(unidade);
    const onde = filtro.uf ?? "Brasil";
    const quando = filtro.periodo ? textoPeriodo(filtro.periodo) : "todo o período";
    const el = document.querySelector("#kpis")!;
    if (!k.n) {
      el.innerHTML = `<div class="kpi aviso">Sem coletas de <b>${filtro.produto}</b> em <b>${onde}</b> em ${quando}.
        Remova o filtro de UF ou escolha outro produto.</div>`;
    } else {
      const ctxMedia =
        filtro.uf && media
          ? `<span class="${k.media! >= media ? "sobe" : "desce"}">${formatPct((k.media! / media - 1) * 100)}</span> vs. média nacional (${formatBRL(media)})`
          : `média das coletas no Brasil`;
      const variacao = k.p_ini && k.p_fim ? (k.p_fim / k.p_ini - 1) * 100 : null;
      el.innerHTML = `
        <div class="kpi"><div class="kpi-rot">Preço médio · ${filtro.produto} · ${onde} · ${quando}</div>
          <div class="kpi-val">${formatBRL(k.media!)} <small>${un}</small></div><div class="kpi-ctx">${ctxMedia}</div></div>
        <div class="kpi"><div class="kpi-rot">Variação no período (média do 1º → último mês)</div>
          <div class="kpi-val">${variacao == null ? "—" : formatPct(variacao)}</div>
          <div class="kpi-ctx">${formatBRL(k.p_ini!)} em ${formatMes(k.mes_ini!)} → ${formatBRL(k.p_fim!)} em ${formatMes(k.mes_fim!)}</div></div>
        <div class="kpi"><div class="kpi-rot">Coletas no recorte</div>
          <div class="kpi-val">${formatInt(k.n)}</div>
          <div class="kpi-ctx">de ${formatInt(totalProduto(filtro.produto))} coletas de ${filtro.produto} (${((100 * k.n) / totalProduto(filtro.produto)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)</div></div>`;
    }
    return k.n;
  }

  // Filtros ativos sempre visíveis (chips removíveis) + contador de registros.
  function renderFiltrosAtivos(n: number | null) {
    const chips: string[] = [`<span class="chip-ativo neutro">Produto: <b>${filtro.produto}</b></span>`];
    if (filtro.uf) chips.push(`<span class="chip-ativo uf">UF: <b>${filtro.uf}</b> <button data-tira="uf" title="Remover filtro de UF">✕</button></span>`);
    if (filtro.periodo) chips.push(`<span class="chip-ativo neutro">Período: <b>${textoPeriodo(filtro.periodo)}</b> <button data-tira="periodo" title="Remover filtro de período">✕</button></span>`);
    const el = document.querySelector("#filtros-ativos")!;
    el.innerHTML = chips.join("");
    el.querySelectorAll<HTMLButtonElement>("button[data-tira]").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.dataset.tira === "uf") filtro.uf = null;
        else filtro.periodo = null;
        atualizar();
      })
    );
    if (n != null) {
      document.querySelector("#contador")!.innerHTML =
        `Mostrando <b>${formatInt(n)}</b> de ${formatInt(resumo.n)} coletas`;
    }
  }

  // ----- Eventos dos controles -----
  document.querySelector("#sel-produto")!.addEventListener("change", (e) => {
    filtro.produto = (e.target as HTMLSelectElement).value;
    atualizar();
  });
  // Botões de ano = atalhos de período (o brush da linha passa a mostrar o ano).
  document.querySelectorAll<HTMLButtonElement>(".tab-ano[data-ano]").forEach((b) =>
    b.addEventListener("click", () => {
      const a = b.dataset.ano;
      filtro.periodo = a ? [`${a}-01-01`, `${+a + 1}-01-01`] : null;
      atualizar();
    })
  );
  document.querySelector("#btn-limpar")!.addEventListener("click", () => {
    filtro.uf = null;
    filtro.periodo = null;
    atualizar();
  });

  await atualizar();
}

main().catch((err) => {
  console.error(err);
  app.innerHTML = `<div id="carregando">Erro ao iniciar: ${err}</div>`;
});
