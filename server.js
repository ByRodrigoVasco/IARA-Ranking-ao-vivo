// Servidor para ver o site neste computador (na Vercel ele não é usado):
//   node --env-file=<arquivo com NUVEM_URL e NUVEM_CHAVE> server.js
// Com --exemplo, usa nomes inventados e não consulta o banco (a página /admin aceita a senha "exemplo"); as visitas,
// os cliques, o link de download e a versão ficam só na memória, com 14 dias de dados de exemplo para a análise.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const ranking = require("./api/ranking.js");
const admin = require("./api/admin.js");
const qr = require("./api/qr.js");
const site = require("./api/site.js");
const evento = require("./api/evento.js");
const { ABAS } = require("./ajustes-campos.js");

const porta = Number(process.env.PORT) || 3000;
const exemplo = process.argv.includes("--exemplo");
const tipos = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".ttf": "font/ttf", ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".webmanifest": "application/manifest+json",
};
// Rotas limpas, como os rewrites do vercel.json
const ROTAS = {
  "/": "/index.html", "/rankings": "/rankings.html", "/ao-vivo": "/ao-vivo.html", "/quem-somos": "/quem-somos.html",
  "/manual-do-jogo": "/manual-do-jogo.html", "/admin": "/admin.html",
};
const publicos = /^\/([\w-]+\.(html|css|js)|favicon\.ico|robots\.txt|sitemap\.xml|site\.webmanifest|assets\/[\w/-]+\.(png|webp|jpg|ttf))$/;
const PRIVADOS = new Set(["/server.js"]); // Nunca servir o próprio servidor

// ---------- Ranking de exemplo ----------

// Na dupla o personagem leva os dois: J1 + 16 x (J2 + 1)
const DIFICULDADES = ["normal", "facil", "dificil", "personalizado", "misto"];
const linhas = (nomes, dupla) => nomes.map((nome, i) => ({
  nome, personagem: dupla ? (i % 12) + 16 * (((i + 5) % 12) + 1) : i % 12, segundos: Math.max(600 - i * 41, 30 + (i % 7) * 11),
  abates: Math.max(2100 - i * 160, 12 + i % 9), nivel: Math.max(30 - i, 1),
  chefes: Math.max(5 - i, 0), venceu: i === 0, pontos: Math.max(28500 - i * 2150, 3000 - i * 9),
}));
const NOMES_SOLO = ["Ana", "Beto", "Carla", "Duda", "Enzo", "Fabi", "Gui", "Helena", "Igor", "Nome bem comprido 20"];
const NOMES_DUPLA = ["Ana e Beto", "Carla e Duda", "Enzo e Fabi", "Dupla de nome longo"];
// A página /rankings lista todos: no exemplo, 180 no solo e 45 duplas
const SILABAS = ["ra", "lu", "ma", "ti", "jo", "be", "ca", "nu", "vi", "so", "de", "li"];
const inventado = (i) => SILABAS[i % 12][0].toUpperCase() + SILABAS[i % 12].slice(1) + SILABAS[(i * 7) % 12] + SILABAS[(i * 5 + 3) % 12] + (i % 3 ? "" : ` ${i}`);
const TODOS_SOLO = linhas([...NOMES_SOLO, ...Array.from({ length: 170 }, (_, i) => inventado(i + 10))]);
const TODOS_DUPLA = linhas([...NOMES_DUPLA, ...Array.from({ length: 41 }, (_, i) => `${inventado(i)} e ${inventado(i + 40)}`)], true);

// ---------- Banco de mentira (admin e site) ----------

// Mesmas faixas e bloqueio do supabase.sql do jogo
const FAIXAS = new Map(ABAS.flatMap((a) => a.grupos.flatMap((g) => g.campos)).map((c) => [c.id, c]));
const NOMES_PRESET = ["facil", "normal", "dificil", "personalizado"];
const falso = { perfis: new Map(), versao: 0, dados: {}, atualizado: null, erros: [], bloqueado: 0, site: {}, visitas: [], cliques: [],
  rankings: [{ id: 1, nome: "Tech Night", criado_em: new Date().toISOString(), atual: true, solo: TODOS_SOLO.length, duplas: TODOS_DUPLA.length, saves: 0 }] };

// Dados de exemplo da análise: 14 dias de visitas e cliques em grupos onde ficam os botões e links de cada página
const PAGINAS = ["/", "/rankings", "/ao-vivo", "/quem-somos", "/manual-do-jogo", "/404"];
// Posições medidas nas páginas reais (x e y em fração da largura e da altura do documento), no computador
// (1280 px) e no celular (390 px): [x, y, rótulo, peso]
const MENU_PC = [[0.546, 0.008, "Rankings", 5], [0.665, 0.008, "Manual do jogo", 4], [0.792, 0.008, "Quem somos", 2], [0.893, 0.008, "Baixar", 5]];
const MENU_CEL = [[0.824, 0.007, "Menu", 6], [0.189, 0.007, "IARA, página inicial", 1]];
const GRUPOS = {
  "/": {
    pc: [...MENU_PC, [0.217, 0.205, "Baixar o jogo", 14], [0.426, 0.205, "Ver os rankings", 6], [0.217, 0.578, "Baixar o jogo", 8],
      [0.217, 0.762, "Ver todos os rankings", 4], [0.183, 0.887, "Rankings ao vivo", 2], [0.354, 0.887, "Manual do jogo", 2]],
    cel: [...MENU_CEL, [0.368, 0.215, "Baixar o jogo", 12], [0.294, 0.231, "Ver os rankings", 5], [0.368, 0.623, "Baixar o jogo", 6],
      [0.368, 0.789, "Ver todos os rankings", 4], [0.722, 0.885, "Manual do jogo", 2]],
  },
  "/rankings": {
    pc: [...MENU_PC, [0.149, 0.093, "Solo", 4], [0.247, 0.093, "Duplas", 7], [0.428, 0.093, "campo busca", 8], [0.654, 0.093, "campo ordem", 3],
      [0.681, 0.12, "Pontos", 2], [0.808, 0.893, "Mostrar mais 50", 5], [0.194, 0.071, "telão ao vivo", 1]],
    cel: [...MENU_CEL, [0.168, 0.082, "Solo", 4], [0.458, 0.082, "Duplas", 7], [0.431, 0.103, "campo busca", 9], [0.294, 0.841, "Mostrar mais 50", 6]],
  },
  "/ao-vivo": { pc: [...MENU_PC, [0.334, 0.2, "Solo", 3], [0.666, 0.2, "Duplas", 4]], cel: [...MENU_CEL, [0.267, 0.23, "Solo", 3], [0.733, 0.23, "Duplas", 4]] },
  "/quem-somos": {
    pc: [...MENU_PC, [0.217, 0.316, "Repositório no GitHub", 4], [0.142, 0.533, "GitHub", 3], [0.203, 0.533, "LinkedIn", 4], [0.47, 0.54, "LinkedIn", 3],
      [0.736, 0.54, "LinkedIn", 3], [0.203, 0.676, "LinkedIn", 2], [0.203, 0.826, "LinkedIn", 3], [0.18, 0.847, "rvlm@cesar.school", 1]],
    cel: [...MENU_CEL, [0.368, 0.265, "Repositório no GitHub", 3], [0.153, 0.412, "GitHub", 3], [0.34, 0.412, "LinkedIn", 4], [0.34, 0.498, "LinkedIn", 3],
      [0.34, 0.643, "LinkedIn", 2], [0.34, 0.855, "LinkedIn", 3]],
  },
  "/manual-do-jogo": {
    pc: [...MENU_PC, [0.157, 0.071, "Controles", 7], [0.157, 0.086, "Modo Sobrevivência", 5], [0.157, 0.093, "Atos e chefes", 8],
      [0.157, 0.1, "Personagens e poderes", 6], [0.157, 0.108, "Pontuação", 3], [0.157, 0.122, "Dicas", 3], [0.349, 0.125, "Baixar o jogo", 2]],
    cel: [...MENU_CEL, [0.5, 0.043, "Nesta página", 9], [0.497, 0.056, "Controles", 6], [0.497, 0.075, "Atos e chefes", 7],
      [0.497, 0.081, "Personagens e poderes", 5], [0.497, 0.101, "Dicas", 3]],
  },
  "/404": { pc: [...MENU_PC, [0.357, 0.557, "Página inicial", 4], [0.5, 0.557, "Rankings", 2]], cel: [...MENU_CEL, [0.322, 0.48, "Página inicial", 4], [0.752, 0.48, "Rankings", 2]] },
};
const ALTURA = { "/": [3244, 4000], "/rankings": [3490, 3440], "/ao-vivo": [1264, 1222], "/quem-somos": [1886, 2755], "/manual-do-jogo": [4953, 6253], "/404": [892, 920] };
function gaussiano() { return Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(2 * Math.PI * Math.random()); }
function semear() {
  const agora = Date.now();
  const PESO = { "/": 40, "/rankings": 30, "/ao-vivo": 6, "/quem-somos": 10, "/manual-do-jogo": 22, "/404": 2 };
  for (let d = 13; d >= 0; d--) {
    for (const caminho of PAGINAS) {
      const n = Math.round(PESO[caminho] * (0.5 + Math.random()) * (d === 2 ? 3 : 1)); // Um dia de evento no meio
      for (let i = 0; i < n; i++) {
        const quando = agora - d * 864e5 - Math.random() * 864e5 * 0.9;
        const celular = Math.random() < 0.55;
        const largura = celular ? 390 : 1440;
        const sessao = `exemplo${Math.floor(Math.random() * n * 0.7)}d${d}`;
        falso.visitas.push({ quando, caminho, sessao, largura, referencia: Math.random() < 0.2 ? "github.com" : null });
        const altura = ALTURA[caminho][celular ? 1 : 0];
        const grupos = GRUPOS[caminho][celular ? "cel" : "pc"];
        const total = grupos.reduce((soma, g) => soma + g[3], 0);
        for (let c = 0; c < 3; c++) {
          let sorteio = Math.random() * total;
          const g = grupos.find((gr) => (sorteio -= gr[3]) < 0) || grupos[0];
          const x = Math.min(Math.max(g[0] + gaussiano() * (celular ? 0.03 : 0.012), 0), 1);
          const y = Math.min(Math.max(Math.round(g[1] * altura + gaussiano() * 9), 0), altura);
          falso.cliques.push({ quando, caminho, sessao, x, y, altura, largura, rotulo: g[2] });
        }
      }
    }
  }
}

function rpcFalsa(funcao, p) {
  const agora = Date.now();
  const senhaOk = () => {
    if (falso.bloqueado > agora) return "bloqueado";
    if (p.p_senha === "exemplo") return "ok";
    falso.erros = falso.erros.filter((t) => agora - t < 10 * 60e3).concat(agora);
    if (falso.erros.length >= 5) { falso.bloqueado = agora + 10 * 60e3; falso.erros = []; }
    return "senha";
  };
  const bloqueadoAte = () => (falso.bloqueado > agora ? new Date(falso.bloqueado).toISOString() : null);
  const lerConfig = () => ({ link_download: falso.site.link_download || null, versao: falso.site.versao || null, atualizado: falso.site.atualizado || null });

  // Funções públicas (sem senha)
  if (funcao === "iara_ler_ajustes") return { versao: falso.versao, dados: falso.dados, atualizado: falso.atualizado };
  if (funcao === "iara_site_ler_config") return lerConfig();
  if (funcao === "iara_ler_ranking" || funcao === "iara_site_ler_ranking") {
    const todos = p.p_tipo === "dupla" ? TODOS_DUPLA : TODOS_SOLO;
    const de = funcao === "iara_ler_ranking" ? 0 : p.p_deslocamento || 0;
    return todos.slice(de, de + Math.min(p.p_limite, funcao === "iara_ler_ranking" ? 200 : 500));
  }
  if (funcao === "iara_site_registrar") {
    for (const e of p.p_eventos) {
      if (e.tipo === "visita") falso.visitas.push({ ...e, quando: agora });
      else falso.cliques.push({ ...e, quando: agora });
    }
    return p.p_eventos.length;
  }

  const situacao = senhaOk();
  if (funcao === "iara_admin_entrar") return { ok: situacao === "ok", bloqueado_ate: bloqueadoAte() };
  if (situacao !== "ok") return { ok: false, erro: situacao, bloqueado_ate: bloqueadoAte() };
  const normalizar = (recebido) => {
    const dados = { preset: NOMES_PRESET.includes(recebido.preset) ? recebido.preset : "personalizado" };
    for (const [id, valor] of Object.entries(recebido)) {
      const c = FAIXAS.get(id);
      if (c) dados[id] = Math.min(Math.max(Number(valor), c.min), c.max);
    }
    return dados;
  };
  if (funcao === "iara_salvar_ajustes") {
    const dados = normalizar(p.p_dados);
    Object.assign(falso, { versao: falso.versao + 1, dados, atualizado: new Date().toISOString() });
    return { ok: true, versao: falso.versao, dados };
  }
  if (funcao === "iara_admin_perfis") {
    const id = (p.p_nome || "").toLowerCase();
    if (p.p_acao === "salvar") falso.perfis.set(id, { nome: p.p_nome, dados: normalizar(p.p_dados) });
    if (p.p_acao === "apagar") falso.perfis.delete(id);
    return { ok: true, perfis: [...falso.perfis.values()].sort((x, y) => x.nome.localeCompare(y.nome)) };
  }
  if (funcao === "iara_site_salvar_config") {
    if (p.p_link && !/^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/\S*)?$/.test(p.p_link)) return { ok: false, erro: "dados" };
    falso.site = { link_download: p.p_link || null, versao: p.p_versao || null, atualizado: new Date().toISOString() };
    return { ok: true, ...lerConfig() };
  }
  if (funcao === "iara_site_analise") return analiseFalsa(p);
  if (funcao === "iara_admin_rankings") {
    const nome = (p.p_nome || "").trim();
    const lista = falso.rankings;
    const achado = lista.find((r) => r.id === p.p_id);
    if (["criar", "renomear"].includes(p.p_acao)) {
      if (!nome || nome.length > 40 || /[<>]/.test(nome)) return { ok: false, erro: "nome" };
      if (lista.some((r) => r.nome.toLowerCase() === nome.toLowerCase() && !(p.p_acao === "renomear" && r.id === p.p_id))) return { ok: false, erro: "existe" };
    }
    if (["usar", "renomear"].includes(p.p_acao) && !achado) return { ok: false, erro: "dados" };
    if (p.p_acao === "criar") {
      const novo = { id: Math.max(...lista.map((r) => r.id)) + 1, nome, criado_em: new Date().toISOString(), atual: false, solo: 0, duplas: 0, saves: 0 };
      lista.unshift(novo);
      if (p.p_usar !== false) lista.forEach((r) => { r.atual = r === novo; });
    }
    if (p.p_acao === "usar") lista.forEach((r) => { r.atual = r === achado; });
    if (p.p_acao === "renomear") achado.nome = nome;
    return { ok: true, rankings: lista };
  }
  // iara_admin_ranking
  return linhas(p.p_tipo === "dupla" ? NOMES_DUPLA : NOMES_SOLO, p.p_tipo === "dupla")
    .map((l, i) => ({ ...l, dificuldade: DIFICULDADES[i % DIFICULDADES.length] }));
}

// O mesmo cálculo de iara_site_analise, em memória
function analiseFalsa(p) {
  const desde = Date.now() - p.p_dias * 864e5;
  const caminho = p.p_caminho || null;
  const [min, max] = p.p_largura === "celular" ? [0, 767] : p.p_largura === "computador" ? [768, 1e6] : [0, 1e6];
  const vale = (e) => e.quando >= desde && (!caminho || e.caminho === caminho) && e.largura >= min && e.largura <= max;
  const visitas = falso.visitas.filter(vale);
  const cliques = falso.cliques.filter(vale);
  const dia = (t) => new Date(t - 3 * 3600e3).toISOString().slice(0, 10); // Fuso de Recife
  const porDia = [];
  for (let d = 13; d >= 0; d--) {
    const chave = dia(Date.now() - d * 864e5);
    const doDia = falso.visitas.filter((v) => dia(v.quando) === chave && (!caminho || v.caminho === caminho) && v.largura >= min && v.largura <= max);
    porDia.push({ dia: chave, visitas: doDia.length, unicas: new Set(doDia.map((v) => v.sessao)).size });
  }
  const contar = (lista, campo) => lista.reduce((m, e) => m.set(e[campo], (m.get(e[campo]) || 0) + 1), new Map());
  const paginas = [...contar(falso.visitas.filter((v) => v.quando >= desde && v.largura >= min && v.largura <= max), "caminho")]
    .map(([c, n]) => ({ caminho: c, visitas: n, unicas: new Set(falso.visitas.filter((v) => v.caminho === c && v.quando >= desde).map((v) => v.sessao)).size }))
    .sort((a, b) => b.visitas - a.visitas);
  const top = [...contar(cliques, "rotulo")].map(([rotulo, n]) => ({ rotulo, cliques: n })).sort((a, b) => b.cliques - a.cliques).slice(0, 15);
  const amostra = caminho ? cliques.slice().sort(() => Math.random() - 0.5).slice(0, 5000) : [];
  return {
    ok: true, caminho: caminho || "", dias: p.p_dias, largura: p.p_largura, visitas: visitas.length,
    unicas: new Set(visitas.map((v) => v.sessao)).size, cliques: cliques.length, por_dia: porDia, paginas, top,
    pontos: amostra.map((c) => [Math.round(c.x * 1e4) / 1e4, c.y, c.altura, c.largura]),
  };
}

// Com --exemplo, as funções de verdade (api/*.js) rodam, mas o fetch delas cai no banco de mentira
if (exemplo) {
  semear();
  process.env.NUVEM_URL = "http://exemplo.invalid";
  process.env.NUVEM_CHAVE = "exemplo";
  const fetchReal = globalThis.fetch;
  globalThis.fetch = async (url, opcoes) => {
    const achado = /^http:\/\/exemplo\.invalid\/rest\/v1\/rpc\/(\w+)$/.exec(String(url));
    if (!achado) return fetchReal(url, opcoes);
    return new Response(JSON.stringify(rpcFalsa(achado[1], JSON.parse(opcoes.body))), { headers: { "Content-Type": "application/json" } });
  };
}

const API = { "/api/qr": qr, "/api/admin": admin, "/api/ranking": ranking, "/api/site": site, "/api/evento": evento };

http.createServer((req, res) => {
  const caminho = new URL(req.url, "http://localhost").pathname;
  if (API[caminho]) return API[caminho](req, res);

  const arquivo = ROTAS[caminho] || caminho;
  const servir = (nome, status) => fs.readFile(path.join(__dirname, nome), (erro, dados) => {
    if (erro) { res.statusCode = 404; return res.end("404"); }
    res.statusCode = status;
    res.setHeader("Content-Type", tipos[path.extname(nome)] || "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (nome === "/admin.html") {
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("X-Frame-Options", "DENY");
    } else {
      res.setHeader("X-Frame-Options", "SAMEORIGIN"); // O mapa de calor do admin mostra a página num iframe
    }
    res.end(dados);
  });
  if (PRIVADOS.has(arquivo) || !publicos.test(arquivo)) return servir("/404.html", 404);
  fs.access(path.join(__dirname, arquivo), (erro) => servir(erro ? "/404.html" : arquivo, erro ? 404 : 200));
}).listen(porta, "127.0.0.1", () => console.log(`Site na porta ${porta}${exemplo ? " (dados de exemplo)" : ""}`));
