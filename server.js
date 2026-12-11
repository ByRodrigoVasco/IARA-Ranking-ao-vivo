// Servidor para ver a página neste computador (na Vercel ele não é usado):
//   node --env-file=<arquivo com NUVEM_URL e NUVEM_CHAVE> server.js
// Com --exemplo, usa nomes inventados e não consulta o banco (a página /admin aceita a senha "exemplo").
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const ranking = require("./api/ranking.js");
const admin = require("./api/admin.js");
const qr = require("./api/qr.js");

const porta = Number(process.env.PORT) || 3000;
const exemplo = process.argv.includes("--exemplo");
const tipos = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".webp": "image/webp", ".ttf": "font/ttf" };
const publicos = /^\/(index\.html|admin\.html|estilo\.css|admin\.css|ranking\.js|admin\.js|assets\/[\w/-]+\.(png|webp|ttf))$/;

// Na dupla o personagem leva os dois: J1 + 16 x (J2 + 1)
const DIFICULDADES = ["normal", "facil", "dificil", "personalizado", "misto"];
const linhas = (nomes, dupla) => nomes.map((nome, i) => ({
  nome, personagem: dupla ? (i % 12) + 16 * (((i + 5) % 12) + 1) : i % 12, segundos: 600 - i * 41, abates: 2100 - i * 160, nivel: 30 - i,
  chefes: Math.max(5 - i, 0), venceu: i === 0, pontos: 28500 - i * 2150,
}));
const NOMES_SOLO = ["Ana", "Beto", "Carla", "Duda", "Enzo", "Fabi", "Gui", "Helena", "Igor", "Nome bem comprido 20"];
const NOMES_DUPLA = ["Ana e Beto", "Carla e Duda", "Enzo e Fabi", "Dupla de nome longo"];

// Banco de mentira para a página /admin com --exemplo: mesmas faixas e bloqueio do supabase.sql
const FAIXAS = {
  inimigo_vida: [0.25, 3, 1], inimigo_dano: [0.25, 3, 1], inimigo_quantidade: [0.25, 3, 1], inimigo_velocidade: [0.5, 2, 1],
  jogador_dano: [0.25, 3, 1], jogador_velocidade: [0.5, 2, 1], jogador_vida: [0.5, 3, 1], xp: [0.25, 3, 1],
  chance_cura: [0, 5, 1], chance_moeda: [0, 5, 1], chefe_vida: [0.25, 3, 1], janela_dano: [0.5, 3, 1],
  janela_segundos: [2, 15, 5], janela_recarga: [0, 60, 20],
};
const falso = { versao: 0, dados: {}, atualizado: null, erros: [], bloqueado: 0 };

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

  if (funcao === "iara_ler_ajustes") return { versao: falso.versao, dados: falso.dados, atualizado: falso.atualizado };
  const situacao = senhaOk();
  if (funcao === "iara_admin_entrar") return { ok: situacao === "ok", bloqueado_ate: bloqueadoAte() };
  if (situacao !== "ok") return { ok: false, erro: situacao };
  if (funcao === "iara_salvar_ajustes") {
    const dados = { preset: ["facil", "normal", "dificil", "personalizado"].includes(p.p_dados.preset) ? p.p_dados.preset : "normal" };
    for (const [campo, [min, max, padrao]] of Object.entries(FAIXAS)) {
      const valor = Number(p.p_dados[campo]);
      dados[campo] = Number.isFinite(valor) ? Math.min(Math.max(valor, min), max) : padrao;
    }
    Object.assign(falso, { versao: falso.versao + 1, dados, atualizado: new Date().toISOString() });
    return { ok: true, versao: falso.versao, dados };
  }
  // iara_admin_ranking
  return linhas(p.p_tipo === "dupla" ? NOMES_DUPLA : NOMES_SOLO, p.p_tipo === "dupla")
    .map((l, i) => ({ ...l, dificuldade: DIFICULDADES[i % DIFICULDADES.length] }));
}

// Com --exemplo, a função de verdade (api/admin.js) roda, mas o fetch dela cai no banco de mentira
if (exemplo) {
  process.env.NUVEM_URL = "http://exemplo.invalid";
  process.env.NUVEM_CHAVE = "exemplo";
  const fetchReal = globalThis.fetch;
  globalThis.fetch = async (url, opcoes) => {
    const achado = /^http:\/\/exemplo\.invalid\/rest\/v1\/rpc\/(\w+)$/.exec(String(url));
    if (!achado) return fetchReal(url, opcoes);
    return new Response(JSON.stringify(rpcFalsa(achado[1], JSON.parse(opcoes.body))), { headers: { "Content-Type": "application/json" } });
  };
}

http.createServer((req, res) => {
  const caminho = new URL(req.url, "http://localhost").pathname;

  if (caminho === "/api/qr") return qr(req, res);
  if (caminho === "/api/admin") return admin(req, res);
  if (caminho === "/api/ranking") {
    if (!exemplo) return ranking(req, res);
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ solo: linhas(NOMES_SOLO), dupla: linhas(NOMES_DUPLA, true) }));
  }
  // /admin abre admin.html, como o vercel.json faz na Vercel
  const arquivo = caminho === "/" ? "/index.html" : caminho === "/admin" ? "/admin.html" : caminho;
  if (!publicos.test(arquivo)) { res.statusCode = 404; return res.end("404"); }
  fs.readFile(path.join(__dirname, arquivo), (erro, dados) => {
    if (erro) { res.statusCode = 404; return res.end("404"); }
    res.setHeader("Content-Type", tipos[path.extname(arquivo)]);
    if (arquivo === "/admin.html") res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.end(dados);
  });
}).listen(porta, "127.0.0.1", () => console.log(`Ranking na porta ${porta}${exemplo ? " (dados de exemplo)" : ""}`));
