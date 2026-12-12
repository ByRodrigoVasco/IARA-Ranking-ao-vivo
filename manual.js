// Manual do jogo: no celular o sumário começa fechado e fecha ao escolher um tópico; no computador ele fica fixo
// ao lado e marca a seção que está na tela.
"use strict";
(() => {
  const sumario = document.getElementById("sumario");
  if (!sumario) return;
  const estreito = matchMedia("(max-width: 860px)");
  const ajustar = () => { sumario.open = !estreito.matches; };
  ajustar();
  estreito.addEventListener("change", ajustar);
  sumario.addEventListener("click", (evento) => {
    if (evento.target.closest("a") && estreito.matches) sumario.open = false;
  });

  const links = new Map([...sumario.querySelectorAll("a[href^='#']")].map((a) => [a.getAttribute("href").slice(1), a]));
  if (!("IntersectionObserver" in window)) return;
  const olho = new IntersectionObserver((entradas) => {
    for (const entrada of entradas) {
      if (!entrada.isIntersecting) continue;
      for (const a of links.values()) a.classList.remove("atual");
      const link = links.get(entrada.target.id);
      if (link) {
        link.classList.add("atual");
        link.setAttribute("aria-current", "location");
      }
      for (const a of links.values()) if (a !== link) a.removeAttribute("aria-current");
    }
  }, { rootMargin: "-20% 0px -70% 0px" });
  for (const id of links.keys()) {
    const secao = document.getElementById(id);
    if (secao) olho.observe(secao);
  }
})();
