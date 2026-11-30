// Bootstrap da aplicação: inicializa o DuckDB-Wasm, monta o layout, cria as
// vistas e coordena o estado de filtro entre elas (produto, UF e ano).
import "./style.css";
import { initDB } from "./db";
import { listaProdutos, listaAnos, type Filtro } from "./queries";
import { createLineChart } from "./views/lineChart";
import { createBarChart } from "./views/barChart";
import { createHistogram } from "./views/histogram";
import { createHeatmap } from "./views/heatmap";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `<div id="carregando">Carregando dados (DuckDB-Wasm)…</div>`;

// Estado global compartilhado pelas vistas.
const filtro: Filtro = { produto: "GASOLINA", uf: null, ano: null };

async function main() {
  await initDB();
  const produtos = (await listaProdutos()).map((d) => d.produto);
  const anos = (await listaAnos()).map((d) => d.ano);

  // ----- Layout e controles -----
  app.innerHTML = `
    <header>
      <h1>Preços de Combustíveis no Brasil (ANP)</h1>
      <p>Explore a evolução, a distribuição e as diferenças regionais dos preços de
         revenda de combustíveis (2023–2026). Use os filtros de produto e ano, e
         clique numa barra para filtrar por UF. Passe o mouse sobre as marcas para ver detalhes.</p>
      <div class="controles">
        <label>Produto:
          <select id="sel-produto">
            ${produtos.map((p) => `<option value="${p}">${p}</option>`).join("")}
          </select>
        </label>
        <span class="grupo-ano">Ano:
          <span id="tabs-ano">
            <button class="tab-ano" data-ano="">Todos</button>
            ${anos.map((a) => `<button class="tab-ano" data-ano="${a}">${a}</button>`).join("")}
          </span>
        </span>
        <button id="btn-limpar">Limpar filtros</button>
      </div>
      <div id="filtro-uf"></div>
    </header>
    <main>
      <div class="painel largo" id="v-linha"></div>
      <div class="painel" id="v-barras"></div>
      <div class="painel" id="v-hist"></div>
      <div class="painel largo" id="v-heatmap"></div>
    </main>
    <footer>
      Fonte: <a href="https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis" target="_blank" rel="noopener">ANP — Série Histórica de Preços de Combustíveis</a> (CC-BY).
      Pesquisa semanal de revenda. Limitações: o GNV é medido em R$/m³ (não comparável no mesmo eixo dos demais, em R$/litro) e a coluna de preço de compra é majoritariamente vazia, por isso não é usada.
    </footer>`;

  (document.querySelector("#sel-produto") as HTMLSelectElement).value = filtro.produto;

  // ----- Vistas -----
  const linha = createLineChart(document.querySelector("#v-linha")!);
  const barras = createBarChart(document.querySelector("#v-barras")!, {
    // UF selecionada pelo clique na barra (toggle feito dentro da vista).
    onSelecionaUF: (uf) => { filtro.uf = uf; atualizar(); },
  });
  const hist = createHistogram(document.querySelector("#v-hist")!);
  const heat = createHeatmap(document.querySelector("#v-heatmap")!);

  // Redesenha todas as vistas com o filtro corrente (coordenação).
  async function atualizar() {
    marcaAnoAtivo();
    renderFiltroUF();
    await Promise.all([linha.update(filtro), barras.update(filtro), hist.update(filtro), heat.update(filtro)]);
  }

  // Destaca o botão do ano selecionado.
  function marcaAnoAtivo() {
    document.querySelectorAll<HTMLButtonElement>(".tab-ano").forEach((b) => {
      const v = b.dataset.ano ? Number(b.dataset.ano) : null;
      b.classList.toggle("ativo", v === filtro.ano);
    });
  }

  // Mostra a UF ativa como um chip removível, ou uma dica quando não há UF.
  function renderFiltroUF() {
    const el = document.querySelector("#filtro-uf")!;
    if (filtro.uf) {
      el.innerHTML = `<span class="chip-ativo">UF: <b>${filtro.uf}</b> <button id="x-uf" title="Remover filtro de UF">✕</button></span>`;
      document.querySelector("#x-uf")!.addEventListener("click", () => { filtro.uf = null; atualizar(); });
    } else {
      el.innerHTML = `<span class="dica">Nenhuma UF selecionada — clique numa barra no gráfico de barras para filtrar.</span>`;
    }
  }

  // ----- Eventos dos controles -----
  document.querySelector("#sel-produto")!.addEventListener("change", (e) => {
    filtro.produto = (e.target as HTMLSelectElement).value;
    atualizar();
  });
  document.querySelectorAll<HTMLButtonElement>(".tab-ano").forEach((b) =>
    b.addEventListener("click", () => {
      filtro.ano = b.dataset.ano ? Number(b.dataset.ano) : null;
      atualizar();
    })
  );
  document.querySelector("#btn-limpar")!.addEventListener("click", () => {
    filtro.uf = null;
    filtro.ano = null;
    atualizar();
  });

  await atualizar();
}

main().catch((err) => {
  console.error(err);
  app.innerHTML = `<div id="carregando">Erro ao iniciar: ${err}</div>`;
});
