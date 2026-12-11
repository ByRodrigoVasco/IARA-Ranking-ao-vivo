// Análise anônima das páginas públicas: conta a visita e onde se clica, para o mapa de calor do /admin.
// Sem cookies, sem IP guardado e sem dados pessoais: só a página, a largura da tela, um id de sessão aleatório
// (apagado ao fechar a aba), o domínio de onde a pessoa veio e, nos cliques, a posição e um rótulo curto do
// elemento (id, aria-label ou o texto visível, nunca o que foi digitado num campo).
// Com "Não rastrear" (Do Not Track) ou Global Privacy Control ligados, nada é enviado.
"use strict";
(() => {
  const naoRastrear = navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.msDoNotTrack === "1"
    || navigator.globalPrivacyControl === true;
  // Dentro de um iframe é a miniatura do /admin: não conta
  if (naoRastrear || window.top !== window.self || !navigator.sendBeacon) return;

  const caminho = document.body.dataset.pagina; // Caminho canônico da página (/, /rankings ...)
  if (!caminho) return;
  const ENDERECO = "/api/evento";
  const LOTE = 20;         // Cliques por envio
  const MAX_CLIQUES = 150; // Por página aberta: ninguém precisa de mais para o mapa de calor

  function sessao() {
    try {
      let id = sessionStorage.getItem("iara-sessao");
      if (!id) {
        const bytes = crypto.getRandomValues(new Uint8Array(12));
        id = Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
        sessionStorage.setItem("iara-sessao", id);
      }
      return id;
    } catch {
      return null; // Sem sessionStorage (modo privado antigo): não registra
    }
  }
  const id = sessao();
  if (!id) return;

  const fila = [];
  let enviados = 0;
  function enviar() {
    if (!fila.length) return;
    const corpo = JSON.stringify({ eventos: fila.splice(0, fila.length) });
    navigator.sendBeacon(ENDERECO, new Blob([corpo], { type: "application/json" }));
  }

  // De onde veio: só o domínio, e só se for outro site
  let referencia = null;
  try {
    const origem = document.referrer ? new URL(document.referrer) : null;
    if (origem && origem.host !== location.host) referencia = origem.hostname.toLowerCase().slice(0, 100);
  } catch { /* referrer estranho: ignora */ }

  fila.push({ tipo: "visita", caminho, sessao: id, largura: window.innerWidth, referencia });
  enviar();

  // Rótulo curto do que foi clicado, sem nunca ler o valor de um campo
  // Fora de link, botão ou campo, fica só o id da seção (ou a tag): um texto solto, como o nome de quem jogou, não vai
  const CLICAVEL = "a, button, summary, label, [role='tab']";
  function rotulo(alvo) {
    const el = alvo.closest(`${CLICAVEL}, input, select, textarea`) || alvo.closest("[id]") || alvo;
    let nome = el.getAttribute("aria-label") || "";
    if (!nome && ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) nome = `campo ${el.id || el.name || el.type}`;
    if (!nome && el.matches(CLICAVEL)) nome = el.textContent;
    if (!nome && el.id) nome = `#${el.id}`;
    if (!nome) nome = el.tagName.toLowerCase();
    return nome.replace(/\s+/g, " ").trim().slice(0, 40);
  }

  document.addEventListener("click", (evento) => {
    if (enviados >= MAX_CLIQUES || !(evento.target instanceof Element)) return;
    const doc = document.documentElement;
    const largura = Math.max(doc.scrollWidth, 1);
    const altura = Math.max(doc.scrollHeight, 1);
    fila.push({
      tipo: "clique", caminho, sessao: id, largura: window.innerWidth,
      x: Math.min(Math.max(evento.pageX / largura, 0), 1), y: Math.min(Math.max(Math.round(evento.pageY), 0), altura), altura,
      rotulo: rotulo(evento.target),
    });
    enviados++;
    if (fila.length >= LOTE) enviar();
  }, { capture: true, passive: true });

  // Ao sair, trocar de aba ou fechar, manda o que sobrou
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") enviar(); });
  window.addEventListener("pagehide", enviar);
})();
