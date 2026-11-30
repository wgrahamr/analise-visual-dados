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

  // ----- Layout: propósito e orientação no topo, controles fixos, vistas em
  // grade (overview temporal no topo, comparação e distribuição no meio,
  // matriz detalhada embaixo — hierarquia overview → detalhe). -----
  app.innerHTML = `
    <header>
      <h1>Preços de Combustíveis no Brasil (ANP)</h1>
      <p class="proposito">Onde e quando o combustível fica mais caro no Brasil? Este painel compara a
        evolução, as diferenças regionais e a dispersão de ${formatInt(resumo.n)} preços de revenda coletados
        pela ANP entre ${formatMes(resumo.ini.slice(0, 7))} e ${formatMes(resumo.fim.slice(0, 7))}.</p>
      <p class="publico"><b>Para quem:</b> analistas de preço e gestores de frota que precisam decidir em quais
        estados abastecer, como orçar o gasto com combustível e quais regiões acompanhar de perto.</p>
      <div class="intro-grid">
        <div>
          <div class="rotulo-secao">Perguntas que o painel ajuda a responder</div>
          <ol class="perguntas">
            <li><b>P1</b> Como o preço de cada combustível evoluiu entre 2023 e 2026? <span>(linha)</span></li>
            <li><b>P2</b> Quais UFs pagam mais caro e quão longe estão da média nacional? <span>(barras)</span></li>
            <li><b>P3</b> Os preços de uma UF são homogêneos ou dispersos, e diferem do Brasil? <span>(histograma)</span></li>
            <li><b>P4</b> As diferenças entre UFs são estáveis ao longo do tempo? <span>(matriz UF × mês)</span></li>
          </ol>
        </div>
        <details class="como-usar">
          <summary>Como usar</summary>
          <ul>
            <li><b>Produto:</b> escolha no menu ou clique na legenda da linha. Todas as vistas passam a mostrar esse produto.</li>
            <li><b>Período:</b> use os botões de ano ou <b>arraste sobre o gráfico de linha</b> para recortar meses.</li>
            <li><b>UF:</b> clique numa barra, no nome da UF ou numa linha da matriz. A UF fica <span class="acento">laranja</span> em todas as vistas.</li>
            <li><b>Detalhes:</b> passe o mouse sobre linhas, barras, faixas e células.</li>
            <li>Os filtros ativos aparecem na barra fixa; o <b>✕</b> remove cada um e "Limpar filtros" volta ao início.</li>
          </ul>
        </details>
      </div>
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
      <div class="painel" id="v-barras"></div>
      <div class="painel" id="v-hist"></div>
      <div class="painel largo" id="v-heatmap"></div>
    </main>
    <footer id="sobre">
      <h2>Sobre os dados</h2>
      <p><b>Fonte:</b> <a href="${URL_ANP}" target="_blank" rel="noopener">ANP — Série Histórica de Preços de Combustíveis</a>
        (dados abertos, licença CC-BY), arquivos semestrais de combustíveis automotivos 2023.1 a 2026.1.</p>
      <p><b>Cobertura:</b> ${formatInt(resumo.n)} coletas de preço de revenda em ${resumo.ufs} UFs e
        ${formatInt(resumo.municipios)} municípios, de ${formatMes(resumo.ini.slice(0, 7))} a ${formatMes(resumo.fim.slice(0, 7))}.</p>
      <p><b>Tratamento:</b> seleção das colunas usadas, conversão de data e preço (vírgula decimal), descarte de
        linhas sem preço válido e padronização da unidade do GNV (<code>scripts/prepara-dados.mjs</code>). Toda
        agregação (médias mensais, por UF, faixas do histograma, desvio da média) é feita por SQL no navegador.</p>
      <p><b>Limitações para a interpretação:</b></p>
      <ul>
        <li>A pesquisa da ANP é uma <b>amostra</b> de postos e municípios, não o universo de postos.</li>
        <li>A <b>média nacional</b> é a média das coletas, portanto ponderada pelo nº de coletas por UF
          (SP tem ~75× mais coletas que AC). Não é uma média "por estado".</li>
        <li>O <b>GNV</b> é medido em R$/m³ (os demais em R$/litro) e só é coletado em parte das UFs e meses.</li>
        <li><b>2026</b> está incompleto (até junho): comparações anuais devem considerar isso.</li>
        <li>A coluna de <b>preço de compra</b> é ~99% vazia e foi descartada (não há análise de margem).</li>
        <li>As vistas mostram associação entre lugar, tempo e preço, não as <b>causas</b> das variações (impostos, frete, refinarias etc.).</li>
      </ul>
    </footer>`;

  (document.querySelector("#sel-produto") as HTMLSelectElement).value = filtro.produto;

  // ----- Vistas -----
  const linha = createLineChart(document.querySelector("#v-linha")!, {
    onPeriodo: (p) => { filtro.periodo = p; atualizar(); },
    onProduto: (p) => { filtro.produto = p; atualizar(); },
  });
  const selecionaUF = (uf: string | null) => { filtro.uf = uf; atualizar(); };
  const barras = createBarChart(document.querySelector("#v-barras")!, { onSelecionaUF: selecionaUF });
  const hist = createHistogram(document.querySelector("#v-hist")!);
  const heat = createHeatmap(document.querySelector("#v-heatmap")!, { onSelecionaUF: selecionaUF });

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
    if (!filtro.uf) chips.push(`<span class="dica">Nenhuma UF selecionada: clique numa barra ou numa linha da matriz para filtrar.</span>`);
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
