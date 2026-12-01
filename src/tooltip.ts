// Tooltip único compartilhado pelas vistas ("detalhes sob demanda" do mantra
// de Shneiderman). Um <div> posicionado perto do cursor, com HTML simples.
import * as d3 from "d3";

let div: d3.Selection<HTMLDivElement, unknown, null, undefined> | null = null;

function garante() {
  if (!div) {
    div = d3.select(document.body).append("div").attr("class", "tooltip").style("opacity", 0);
    // Ao rolar a página, a marca sai de baixo do cursor sem disparar
    // "mouseleave": escondemos o tooltip para ele não ficar órfão na tela.
    window.addEventListener("scroll", escondeTooltip, { passive: true });
  }
  return div!;
}

export function mostraTooltip(ev: MouseEvent, html: string) {
  const t = garante().html(html).style("opacity", 1);
  const no = t.node()!;
  // Mantém o tooltip dentro da janela (vira para a esquerda perto da borda).
  const x = ev.clientX + 14 + no.offsetWidth > window.innerWidth ? ev.clientX - no.offsetWidth - 14 : ev.clientX + 14;
  t.style("left", `${x}px`).style("top", `${ev.clientY + 14}px`);
}

export function escondeTooltip() {
  garante().style("opacity", 0);
}
