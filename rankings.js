// Página /rankings: todos os rankings (solo e duplas), com busca por nome, ordenação e atualização a cada 15 s.
// Lê até 500 partidas de cada tipo (/api/ranking?tipo=...&limite=500) e mostra de 50 em 50.
"use strict";
(() => {
  const INTERVALO_MS = 15000;
  const PAGINA = 50;
  const PERSONAGENS = 12; // Mesma ordem de SvCharacterId no jogo
  const BASE = 16; // Dupla: o número é J1 + 16 x (J2 + 1), como em sv_ranking_cloud.h
  const $ = (id) => document.getElementById(id);

  // O estado fica no endereço (#dupla, ?busca=ana&ordem=tempo) para dar para compartilhar e voltar
  const consulta = new URLSearchParams(location.search);
  const estado = {
    tipo: location.hash === "#dupla" ? "dupla" : "solo",
    busca: (consulta.get("busca") || "").slice(0, 40),
    ordem: ["pontos", "tempo", "abates", "nome"].includes(consulta.get("ordem")) ? consulta.get("ordem") : "pontos",
    mostrar: PAGINA,
    dados: { solo: null, dupla: null }, // Listas com a posição oficial (por pontos)
    erro: false,
  };
  let relogio = null;

  const normalizar = (texto) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const tempo = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  function guardarEndereco() {
    const p = new URLSearchParams();
    if (estado.busca) p.set("busca", estado.busca);
    if (estado.ordem !== "pontos") p.set("ordem", estado.ordem);
    const texto = p.toString();
    history.replaceState(null, "", `${location.pathname}${texto ? `?${texto}` : ""}${estado.tipo === "dupla" ? "#dupla" : ""}`);
  }

  function aviso(texto, tentar) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.className = "aviso";
    td.colSpan = 5;
    td.textContent = texto;
    if (tentar) {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = "botao-sec btn-tentar";
      botao.textContent = "Tentar de novo";
      botao.addEventListener("click", () => atualizar(true));
      td.append(botao);
    }
    tr.append(td);
    $("linhas").replaceChildren(tr);
  }

  function jogador(personagem, rotulo) {
    const caixa = document.createElement("span");
    const conhecido = Number.isInteger(personagem) && personagem >= 0 && personagem < PERSONAGENS;
    const foto = document.createElement(conhecido ? "img" : "span");
    caixa.className = `jogador ${rotulo.toLowerCase()}`;
    if (conhecido) {
      foto.src = `/assets/personagens/${personagem}.png`;
      foto.alt = "";
      foto.loading = "lazy";
    } else {
      foto.className = "sem-foto";
      foto.textContent = "?";
    }
    caixa.append(foto);
    if (rotulo) {
      const marca = document.createElement("small");
      marca.textContent = rotulo;
      caixa.append(marca);
    }
    return caixa;
  }

  // Destaca o trecho buscado no nome, sem innerHTML
  function nomeComDestaque(nome) {
    const span = document.createElement("span");
    span.className = "apelido";
    const busca = normalizar(estado.busca.trim());
    const onde = busca ? normalizar(nome).indexOf(busca) : -1;
    if (onde < 0) {
      span.textContent = nome;
      return span;
    }
    const marca = document.createElement("mark");
    marca.textContent = nome.slice(onde, onde + busca.length);
    span.append(nome.slice(0, onde), marca, nome.slice(onde + busca.length));
    return span;
  }

  function celula(texto, classe) {
    const td = document.createElement("td");
    td.textContent = texto;
    if (classe) td.className = classe;
    return td;
  }

  function desenhar() {
    const tipo = estado.tipo;
    const todas = estado.dados[tipo];
    $("legenda-tabela").textContent = tipo === "dupla" ? "Ranking de duplas" : "Ranking solo";
    $("col-nome").textContent = tipo === "dupla" ? "Dupla" : "Nome";
    for (const th of document.querySelectorAll("th[data-ordem]")) {
      if (th.dataset.ordem === estado.ordem) th.setAttribute("aria-sort", "descending");
      else th.removeAttribute("aria-sort");
    }
    if (!todas) {
      $("mais").hidden = true;
      $("contagem").textContent = "";
      return estado.erro ? aviso("Não deu para carregar o ranking. Verifique a conexão e tente de novo.", true) : aviso("Carregando o ranking...");
    }
    if (todas.length === 0) {
      $("mais").hidden = true;
      $("contagem").textContent = "";
      return aviso(tipo === "dupla" ? "Nenhuma dupla jogou ainda. Chame alguém e sejam os primeiros!" : "Ninguém jogou ainda. Seja o primeiro!");
    }

    const busca = normalizar(estado.busca.trim());
    let lista = busca ? todas.filter((l) => normalizar(l.nome).includes(busca)) : todas.slice();
    const comparar = {
      pontos: (a, b) => a.posicao - b.posicao,
      tempo: (a, b) => b.segundos - a.segundos || a.posicao - b.posicao,
      abates: (a, b) => b.abates - a.abates || a.posicao - b.posicao,
      nome: (a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }),
    }[estado.ordem];
    lista.sort(comparar);

    if (lista.length === 0) {
      $("mais").hidden = true;
      $("contagem").textContent = "";
      return aviso(`Nenhum nome com “${estado.busca.trim()}”. Confira a grafia ou apague a busca.`);
    }
    const visiveis = lista.slice(0, estado.mostrar);
    $("linhas").replaceChildren(...visiveis.map((l) => {
      const tr = document.createElement("tr");
      const nome = document.createElement("td");
      nome.className = "nome";
      if (tipo === "dupla") nome.append(jogador(l.personagem % BASE, "J1"), jogador(Math.floor(l.personagem / BASE) - 1, "J2"));
      else nome.append(jogador(l.personagem, ""));
      nome.append(nomeComDestaque(l.nome));
      nome.title = l.nome;
      tr.append(celula(l.posicao, "pos"), nome, celula(Number(l.pontos).toLocaleString("pt-BR"), "pontos"),
        celula(tempo(l.segundos), l.venceu ? "venceu" : ""), celula(Number(l.abates).toLocaleString("pt-BR")));
      return tr;
    }));
    const resto = lista.length - visiveis.length;
    $("mais").hidden = resto <= 0;
    $("mais").textContent = `Mostrar mais ${Math.min(resto, PAGINA)}`;
    $("contagem").textContent = `Mostrando ${visiveis.length} de ${lista.length}${busca ? ` (busca em ${todas.length})` : ""} ${tipo === "dupla" ? "duplas" : "jogadores"}.`;
  }

  function situacao(online, texto) {
    $("situacao").classList.toggle("online", online);
    $("situacao-texto").textContent = texto;
  }

  async function atualizar(manual) {
    clearTimeout(relogio);
    if (manual) {
      estado.erro = false;
      desenhar();
    }
    try {
      const [solo, dupla] = await Promise.all(["solo", "dupla"].map(async (tipo) => {
        const resposta = await fetch(`/api/ranking?tipo=${tipo}&limite=500`, { signal: AbortSignal.timeout(10000) });
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        const corpo = await resposta.json();
        if (!Array.isArray(corpo.linhas)) throw new Error("resposta inesperada");
        return corpo.linhas.map((l, i) => ({ ...l, nome: String(l.nome ?? ""), segundos: Number(l.segundos) || 0, abates: Number(l.abates) || 0, posicao: i + 1 }));
      }));
      estado.dados = { solo, dupla };
      estado.erro = false;
      situacao(true, `Ao vivo · atualizado às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`);
    } catch {
      estado.erro = true;
      // Mantém a última lista na tela e avisa
      situacao(false, estado.dados.solo
        ? "Sem conexão com o ranking: mostrando a última lista. Tentando de novo em 15 s."
        : "Sem conexão com o ranking. Tentando de novo em 15 s.");
    } finally {
      desenhar();
      relogio = setTimeout(atualizar, INTERVALO_MS);
    }
  }

  // ---------- Controles ----------

  function trocarAba(tipo, focar) {
    estado.tipo = tipo;
    estado.mostrar = PAGINA;
    for (const aba of document.querySelectorAll("[data-tipo]")) {
      const sim = aba.dataset.tipo === tipo;
      aba.setAttribute("aria-selected", String(sim));
      aba.tabIndex = sim ? 0 : -1;
      if (sim && focar) aba.focus();
    }
    $("painel-lista").setAttribute("aria-labelledby", `aba-${tipo}`);
    guardarEndereco();
    desenhar();
  }
  const abas = [...document.querySelectorAll("[data-tipo]")];
  for (const aba of abas) {
    aba.addEventListener("click", () => trocarAba(aba.dataset.tipo));
    // Setas trocam de aba, como pede o padrão de abas
    aba.addEventListener("keydown", (evento) => {
      if (evento.key !== "ArrowLeft" && evento.key !== "ArrowRight") return;
      const i = abas.indexOf(aba);
      trocarAba(abas[(i + (evento.key === "ArrowRight" ? 1 : abas.length - 1)) % abas.length].dataset.tipo, true);
    });
  }

  let espera = null;
  $("busca").value = estado.busca;
  $("busca").addEventListener("input", () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      estado.busca = $("busca").value.slice(0, 40);
      estado.mostrar = PAGINA;
      guardarEndereco();
      desenhar();
    }, 150);
  });

  function ordenar(ordem) {
    estado.ordem = ordem;
    $("ordem").value = ordem;
    guardarEndereco();
    desenhar();
  }
  $("ordem").value = estado.ordem;
  $("ordem").addEventListener("change", () => ordenar($("ordem").value));
  for (const botao of document.querySelectorAll("th button[data-ordem]")) botao.addEventListener("click", () => ordenar(botao.dataset.ordem));

  $("mais").addEventListener("click", () => {
    estado.mostrar += PAGINA;
    desenhar();
  });

  window.addEventListener("hashchange", () => trocarAba(location.hash === "#dupla" ? "dupla" : "solo"));

  trocarAba(estado.tipo);
  atualizar();
})();
