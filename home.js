// Home: prévia do top 3 do ranking solo, com link para /rankings.
"use strict";
(() => {
  const lista = document.getElementById("top3");
  if (!lista) return;
  const PERSONAGENS = 12; // Mesma ordem de SvCharacterId no jogo

  function aviso(texto, tentar) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.className = "aviso";
    span.textContent = texto;
    if (tentar) {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = "botao-sec btn-tentar";
      botao.textContent = "Tentar de novo";
      botao.addEventListener("click", carregar);
      span.append(botao);
    }
    li.append(span);
    lista.replaceChildren(li);
  }

  async function carregar() {
    lista.setAttribute("aria-busy", "true");
    aviso("Carregando o ranking...");
    try {
      const resposta = await fetch("/api/ranking?tipo=solo&limite=3", { signal: AbortSignal.timeout(10000) });
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      const { linhas } = await resposta.json();
      if (!Array.isArray(linhas)) throw new Error("resposta inesperada");
      if (linhas.length === 0) return aviso("Ninguém jogou ainda. Baixe o jogo e seja o primeiro!");
      lista.replaceChildren(...linhas.map((l, i) => {
        const li = document.createElement("li");
        const pos = document.createElement("span");
        const nome = document.createElement("span");
        const pts = document.createElement("span");
        const conhecido = Number.isInteger(l.personagem) && l.personagem >= 0 && l.personagem < PERSONAGENS;
        const foto = document.createElement(conhecido ? "img" : "span");
        pos.className = "pos";
        pos.textContent = `${i + 1}º`;
        if (conhecido) {
          foto.src = `/assets/personagens/${l.personagem}.png`;
          foto.alt = "";
          foto.width = 48;
          foto.height = 48;
        }
        nome.className = "nome";
        nome.textContent = l.nome; // Nunca innerHTML: o nome vem de quem jogou
        pts.className = "pts";
        pts.textContent = `${Number(l.pontos).toLocaleString("pt-BR")} pts`;
        li.append(pos, foto, nome, pts);
        return li;
      }));
    } catch {
      aviso("Não deu para carregar o ranking agora. Verifique a conexão e tente de novo.", true);
    } finally {
      lista.setAttribute("aria-busy", "false");
    }
  }
  carregar();
})();
