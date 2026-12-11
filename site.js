// Comum a todas as páginas públicas: menu do celular, entradas ao rolar, link e versão do download e a abertura da home.
"use strict";
(() => {
  window.iaraSite = true; // Avisa o script do <head> que este arquivo carregou
  const raiz = document.documentElement;
  const semMovimento = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LINK_PADRAO = "https://github.com/ByRodrigoVasco/IARA/releases/latest";

  // ---------- Menu recolhível (celular) ----------

  const botaoMenu = document.querySelector(".menu-botao");
  const menu = document.getElementById("menu");
  function abrirMenu(aberto) {
    botaoMenu.setAttribute("aria-expanded", String(aberto));
    botaoMenu.querySelector(".rotulo").textContent = aberto ? "Fechar" : "Menu";
    menu.classList.toggle("aberto", aberto);
  }
  if (botaoMenu && menu) {
    botaoMenu.addEventListener("click", () => abrirMenu(botaoMenu.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("keydown", (evento) => {
      if (evento.key === "Escape" && menu.classList.contains("aberto")) {
        abrirMenu(false);
        botaoMenu.focus();
      }
    });
    // Clicar fora ou num link fecha
    document.addEventListener("click", (evento) => {
      if (menu.classList.contains("aberto") && !menu.contains(evento.target) && !botaoMenu.contains(evento.target)) abrirMenu(false);
    });
    menu.addEventListener("click", (evento) => { if (evento.target.closest("a")) abrirMenu(false); });
  }

  // ---------- Entradas suaves ao rolar ----------

  function observarEntradas() {
    const itens = document.querySelectorAll(".revelar");
    if (semMovimento || !("IntersectionObserver" in window)) {
      raiz.classList.add("revelar-tudo");
      return;
    }
    const olho = new IntersectionObserver((entradas) => {
      for (const entrada of entradas) {
        if (!entrada.isIntersecting) continue;
        entrada.target.classList.add("visivel");
        olho.unobserve(entrada.target); // Só uma vez, como no portfólio
      }
    }, { threshold: 0.15, rootMargin: "0px 0px -5% 0px" });
    itens.forEach((item) => olho.observe(item));
  }

  // ---------- Link e versão do download (configurados no /admin) ----------

  const CHAVE_CONFIG = "iara-site-config";
  function aplicarConfig(config) {
    const link = config && typeof config.link_download === "string" && /^https:\/\//.test(config.link_download) ? config.link_download : LINK_PADRAO;
    const versao = config && typeof config.versao === "string" ? config.versao.trim() : "";
    for (const a of document.querySelectorAll("[data-baixar]")) a.href = link;
    for (const el of document.querySelectorAll("[data-versao]")) {
      el.hidden = !versao;
      el.textContent = versao ? `Versão ${versao}` : "";
    }
  }
  async function carregarConfig() {
    try {
      const guardada = JSON.parse(sessionStorage.getItem(CHAVE_CONFIG) || "null");
      if (guardada && Date.now() - guardada.quando < 5 * 60e3) return aplicarConfig(guardada.config);
    } catch { /* sessionStorage indisponível: segue para a rede */ }
    try {
      const resposta = await fetch("/api/site", { signal: AbortSignal.timeout(8000) });
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      const config = await resposta.json();
      aplicarConfig(config);
      try { sessionStorage.setItem(CHAVE_CONFIG, JSON.stringify({ quando: Date.now(), config })); } catch { /* sem espaço: tudo bem */ }
    } catch {
      aplicarConfig(null); // Sem a configuração, o botão continua levando à última versão no GitHub
    }
  }

  // ---------- Abertura (motion design com a gota, só na home, uma vez por sessão) ----------
  // Roteiro: tela escura; o pingo cai e bate; o contorno escorre da ponta; o corpo escurece em pontilhado;
  // o líquido sobe ondulando; os olhos acendem e piscam; um glitch; a gota encolhe e voa até o cabeçalho.
  // Quadros discretos (como os sprites do manual da Tech Night) e as curvas do portfólio das agências.

  const QUADROS = 25; // Colunas de assets/abertura-quadros.png (112 x 112 cada)
  // [quadro, duração em ms]: contorno 0-9, corpo 10-12, líquido 13-20, olhos 21-22, piscada 23-24
  const ROTEIRO = [
    ...Array.from({ length: 10 }, (_, i) => [i, 50]),
    [10, 70], [11, 70], [12, 70],
    ...Array.from({ length: 8 }, (_, i) => [13 + i, 75]),
    [21, 90], [22, 220], [23, 60], [24, 80], [23, 60], [22, 120],
  ];
  const QUEDA_MS = 420;

  function abertura() {
    if (!raiz.classList.contains("com-abertura")) return Promise.resolve();
    const tela = document.getElementById("abertura");
    const gota = document.getElementById("abertura-gota");
    const pingo = tela && tela.querySelector(".abertura-pingo");
    const respingo = tela && tela.querySelector(".abertura-respingo");
    if (!tela || !gota) {
      raiz.classList.remove("com-abertura");
      return Promise.resolve();
    }
    try { sessionStorage.setItem("iara-abertura", "1"); } catch { /* sem sessionStorage: mostra só desta vez */ }

    return new Promise((terminar) => {
      const relogios = [];
      let acabou = false;
      const depois = (ms, fn) => relogios.push(setTimeout(fn, ms));
      const quadro = (i) => { gota.style.backgroundPosition = `${(i / (QUADROS - 1)) * 100}% 0`; };

      function fim() {
        if (acabou) return;
        acabou = true;
        relogios.forEach(clearTimeout);
        document.removeEventListener("keydown", teclas);
        raiz.classList.remove("com-abertura");
        tela.remove();
        terminar();
      }
      function teclas(evento) {
        if (evento.key === "Escape" || evento.key === "Enter") {
          evento.preventDefault();
          fim();
        }
      }
      document.addEventListener("keydown", teclas);
      document.getElementById("abertura-pular").addEventListener("click", fim);

      // O pingo cai do alto até a ponta da gota, acelerando, em passos de 40 ms (sem deslizar liso)
      const lado = gota.offsetWidth;
      const ponta = -lado / 2 + lado * (4 / 112) - 21; // A ponta fica na linha 4 da arte
      const alto = -window.innerHeight / 2 - 30;
      gota.style.visibility = "hidden";
      pingo.style.visibility = "visible";
      for (let t = 0; t <= QUEDA_MS; t += 40) {
        const q = t / QUEDA_MS;
        depois(t, () => { pingo.style.transform = `translateY(${Math.round(alto + (ponta - alto) * q * q)}px)`; });
      }
      // Bate: some o pingo, respinga e o contorno começa a escorrer
      depois(QUEDA_MS, () => {
        pingo.style.visibility = "hidden";
        respingo.style.transform = `translateY(${Math.round(ponta + 21)}px)`;
        respingo.classList.add("bate");
        quadro(0);
        gota.style.visibility = "visible";
      });
      let t = QUEDA_MS;
      for (const [i, ms] of ROTEIRO) {
        depois(t, () => quadro(i));
        t += ms;
      }
      // Glitch e o voo até a gota do cabeçalho
      depois(t, () => gota.classList.add("glitch"));
      t += 240;
      depois(t, () => {
        gota.classList.remove("glitch");
        const alvo = document.querySelector(".marca img");
        const caixa = gota.getBoundingClientRect();
        const destino = alvo ? alvo.getBoundingClientRect() : { left: 16, top: 12, width: 34, height: 34 };
        const dx = destino.left + destino.width / 2 - (caixa.left + caixa.width / 2);
        const dy = destino.top + destino.height / 2 - (caixa.top + caixa.height / 2);
        const escala = destino.width / caixa.width;
        gota.animate(
          [{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${escala})` }],
          { duration: 620, easing: "cubic-bezier(.5, 0, .2, 1)", fill: "forwards" },
        );
        tela.querySelector(".abertura-fundo").animate(
          [{ opacity: 1 }, { opacity: 0 }],
          { duration: 560, delay: 80, easing: "cubic-bezier(.16, 1, .3, 1)", fill: "forwards" },
        );
        tela.querySelector(".abertura-pular").style.visibility = "hidden";
      });
      depois(t + 640, fim);
    });
  }

  // Espera a folha de quadros chegar (até 1,2 s); se não vier, a página abre sem abertura
  function prepararAbertura() {
    if (!raiz.classList.contains("com-abertura")) return Promise.resolve();
    const folha = new Image();
    folha.src = "/assets/abertura-quadros.png";
    const pronta = folha.decode ? folha.decode() : new Promise((ok) => { folha.onload = ok; });
    const limite = new Promise((_, falha) => setTimeout(() => falha(new Error("lenta")), 1200));
    return Promise.race([pronta, limite]).then(abertura, () => raiz.classList.remove("com-abertura"));
  }

  carregarConfig();
  prepararAbertura().then(observarEntradas);
})();
