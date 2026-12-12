// Função da Vercel: a página de ajustes (admin.html) conversa com o banco só por aqui.
// Recebe POST com JSON { acao, senha, dados, tipo } e chama as funções do Supabase:
//   entrar  -> iara_admin_entrar(p_senha)
//   ler     -> iara_admin_entrar(p_senha) e, se a senha valer, iara_ler_ajustes()
//   salvar  -> iara_salvar_ajustes(p_senha, p_dados)
//   perfis  -> iara_admin_perfis(p_senha, p_acao, p_nome, p_dados): configurações guardadas com nome
//   ranking -> iara_admin_ranking(p_senha, p_tipo, p_limite)
//   rankings -> iara_admin_rankings(p_senha, p_acao, p_nome, p_id, p_usar): criar, renomear e escolher o ranking atual
//   site        -> iara_admin_entrar(p_senha) e iara_site_ler_config()   (supabase-site.sql)
//   site_salvar -> iara_site_salvar_config(p_senha, p_link, p_versao)
//   analise     -> iara_site_analise(p_senha, p_caminho, p_dias, p_largura)
// A senha é conferida no banco (hash SHA-256 e bloqueio depois de 5 erros). Ela nunca vai para
// log, e a chave (NUVEM_CHAVE) nunca volta para o navegador.

const site = require("./site.js"); // Para a leitura pública vir nova logo depois de salvar

const LIMITE_CORPO = 64 * 1024; // Bytes: com todos os 608 números mudados são cerca de 14 KB
const LIMITE_CAMPOS = 800;
const LIMITE_NOME = 30;
const LIMITE_SENHA = 200;
const LIMITE_RANKING = 50;
const ACOES = new Set(["entrar", "ler", "salvar", "perfis", "ranking", "rankings", "site", "site_salvar", "analise"]);
const PAGINAS = new Set(["", "/", "/rankings", "/ao-vivo", "/quem-somos", "/manual-do-jogo", "/404"]);
const DIAS = new Set([1, 7, 14, 30, 90]);
const LARGURAS = new Set(["todas", "celular", "computador"]);
// As funções do site vêm de outro arquivo SQL: o aviso de "função faltando" diz qual rodar
const FUNCOES_SITE = new Set(["iara_site_ler_config", "iara_site_salvar_config", "iara_site_analise"]);
const TIPOS = new Set(["solo", "dupla"]);
const OPERACOES = new Set(["listar", "salvar", "apagar"]); // Das configurações guardadas
const OPERACOES_RANKING = new Set(["listar", "criar", "usar", "renomear"]);
const LIMITE_NOME_RANKING = 40;

// Erro com o código HTTP e o motivo que a página entende
class Falha extends Error {
  constructor(status, motivo, extra) {
    super(motivo);
    this.status = status;
    this.motivo = motivo;
    this.extra = extra;
  }
}

// Na Vercel o corpo já chega lido em req.body; no server.js local, lê do fluxo com limite
async function lerCorpo(req) {
  if (Number(req.headers["content-length"]) > LIMITE_CORPO) throw new Falha(413, "grande");

  let corpo;
  try {
    corpo = req.body;
  } catch {
    throw new Falha(400, "pedido"); // JSON inválido no leitor da Vercel
  }
  if (corpo === undefined) {
    corpo = await new Promise((resolver, rejeitar) => {
      let texto = "";
      req.setEncoding("utf8");
      req.on("data", (pedaco) => {
        texto += pedaco;
        if (texto.length > LIMITE_CORPO) {
          rejeitar(new Falha(413, "grande"));
          req.destroy();
        }
      });
      req.on("end", () => resolver(texto));
      req.on("error", () => rejeitar(new Falha(400, "pedido")));
    });
  }
  if (Buffer.isBuffer(corpo)) corpo = corpo.toString("utf8");
  if (typeof corpo === "string") {
    if (corpo.length > LIMITE_CORPO) throw new Falha(413, "grande");
    try {
      corpo = JSON.parse(corpo);
    } catch {
      throw new Falha(400, "pedido");
    }
  }
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new Falha(400, "pedido");
  if (JSON.stringify(corpo).length > LIMITE_CORPO) throw new Falha(413, "grande");
  return corpo;
}

// Quem limita cada número à faixa é o banco; aqui só barra o que nem parece ajuste
function conferirDados(dados) {
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new Falha(400, "dados");
  const chaves = Object.keys(dados);
  if (chaves.length > LIMITE_CAMPOS) throw new Falha(400, "dados");
  for (const chave of chaves) {
    const valor = dados[chave];
    const ok = chave === "preset"
      ? typeof valor === "string" && valor.length <= 20
      : typeof valor === "number" && Number.isFinite(valor);
    if (!/^[a-z0-9_]{1,40}$/.test(chave) || !ok) throw new Falha(400, "dados");
  }
  return dados;
}

async function rpc(url, chave, funcao, parametros) {
  let resposta;
  try {
    resposta = await fetch(`${url}/rest/v1/rpc/${funcao}`, {
      method: "POST",
      headers: { apikey: chave, "Content-Type": "application/json" },
      body: JSON.stringify(parametros),
      signal: AbortSignal.timeout(8000),
    });
  } catch (erro) {
    console.error(`${funcao}: ${erro.name}`); // Só o nome do erro: nada do pedido vai para o log
    throw new Falha(502, "nuvem");
  }
  if (resposta.status === 404) {
    console.error(`${funcao}: não existe no banco (rode o supabase.sql)`);
    throw new Falha(502, FUNCOES_SITE.has(funcao) ? "funcao_site" : "funcao");
  }
  if (!resposta.ok) {
    console.error(`${funcao}: Supabase respondeu HTTP ${resposta.status}`);
    throw new Falha(502, "nuvem");
  }
  return resposta.json();
}

// Traduz o { ok: false, ... } das funções do banco
function recusa(resultado) {
  const ate = resultado && resultado.bloqueado_ate;
  if (resultado && resultado.erro === "bloqueado") throw new Falha(429, "bloqueado", { bloqueado_ate: ate || null });
  if (ate && Date.parse(ate) > Date.now()) throw new Falha(429, "bloqueado", { bloqueado_ate: ate });
  if (resultado && ["dados", "nome", "cheio", "existe"].includes(resultado.erro)) throw new Falha(400, resultado.erro);
  throw new Falha(401, "senha");
}

async function entrar(url, chave, senha) {
  const resultado = await rpc(url, chave, "iara_admin_entrar", { p_senha: senha });
  if (!resultado || resultado.ok !== true) recusa(resultado);
}

// Só os campos que a página usa
function ajustes(resultado) {
  const dados = resultado && resultado.dados;
  return {
    versao: Number(resultado && resultado.versao) || 0,
    dados: dados && typeof dados === "object" && !Array.isArray(dados) ? dados : {},
    atualizado: (resultado && resultado.atualizado) || null, // Se o banco mandar a hora da mudança
  };
}

// Link de download: só https, com um endereço de verdade
function linkValido(texto) {
  try {
    const endereco = new URL(texto);
    return endereco.protocol === "https:" && /^[a-z0-9.-]+$/i.test(endereco.hostname) && endereco.hostname.includes(".") && !/\s/.test(texto);
  } catch {
    return false;
  }
}

function config(resultado) {
  return {
    link_download: (resultado && typeof resultado.link_download === "string" && resultado.link_download) || null,
    versao: (resultado && typeof resultado.versao === "string" && resultado.versao) || null,
    atualizado: (resultado && resultado.atualizado) || null,
  };
}

async function executar(url, chave, pedido) {
  const { acao, senha } = pedido;
  if (!ACOES.has(acao)) throw new Falha(400, "pedido");
  if (typeof senha !== "string" || senha.length === 0 || senha.length > LIMITE_SENHA) throw new Falha(401, "senha");

  if (acao === "entrar") {
    await entrar(url, chave, senha);
    return { ok: true };
  }
  if (acao === "ler") {
    await entrar(url, chave, senha);
    return { ok: true, ...ajustes(await rpc(url, chave, "iara_ler_ajustes", {})) };
  }
  if (acao === "salvar") {
    const dados = conferirDados(pedido.dados);
    const resultado = await rpc(url, chave, "iara_salvar_ajustes", { p_senha: senha, p_dados: dados });
    if (!resultado || resultado.ok !== true) recusa(resultado);
    return { ok: true, ...ajustes(resultado) };
  }
  if (acao === "perfis") {
    const operacao = pedido.operacao;
    const nome = typeof pedido.nome === "string" ? pedido.nome.trim() : "";
    if (!OPERACOES.has(operacao)) throw new Falha(400, "pedido");
    if (operacao !== "listar" && (nome.length === 0 || nome.length > LIMITE_NOME)) throw new Falha(400, "nome");
    const dados = operacao === "salvar" ? conferirDados(pedido.dados) : null;
    const resultado = await rpc(url, chave, "iara_admin_perfis", { p_senha: senha, p_acao: operacao, p_nome: nome || null, p_dados: dados });
    if (!resultado || resultado.ok !== true) recusa(resultado);
    return { ok: true, perfis: Array.isArray(resultado.perfis) ? resultado.perfis : [] };
  }
  if (acao === "rankings") {
    const operacao = pedido.operacao;
    const nome = typeof pedido.nome === "string" ? pedido.nome.trim() : "";
    const id = Number.isInteger(pedido.id) && pedido.id > 0 ? pedido.id : null;
    if (!OPERACOES_RANKING.has(operacao)) throw new Falha(400, "pedido");
    if ((operacao === "criar" || operacao === "renomear") && (nome.length === 0 || nome.length > LIMITE_NOME_RANKING || /[<>]/.test(nome))) {
      throw new Falha(400, "nome_ranking");
    }
    if ((operacao === "usar" || operacao === "renomear") && id === null) throw new Falha(400, "dados");
    const resultado = await rpc(url, chave, "iara_admin_rankings", {
      p_senha: senha, p_acao: operacao, p_nome: nome || null, p_id: id, p_usar: pedido.usar !== false,
    });
    if (resultado && resultado.ok !== true && resultado.erro === "nome") throw new Falha(400, "nome_ranking");
    if (!resultado || resultado.ok !== true) recusa(resultado);
    return { ok: true, rankings: Array.isArray(resultado.rankings) ? resultado.rankings : [] };
  }
  if (acao === "site") {
    await entrar(url, chave, senha);
    return { ok: true, ...config(await rpc(url, chave, "iara_site_ler_config", {})) };
  }
  if (acao === "site_salvar") {
    const link = typeof pedido.link === "string" ? pedido.link.trim() : "";
    const versao = typeof pedido.versao === "string" ? pedido.versao.trim() : "";
    if (link && (link.length > 500 || !linkValido(link))) throw new Falha(400, "link");
    if (versao.length > 40 || (versao && !/^[\p{L}\p{N} ._+()-]+$/u.test(versao))) throw new Falha(400, "versao");
    const resultado = await rpc(url, chave, "iara_site_salvar_config", { p_senha: senha, p_link: link, p_versao: versao });
    if (!resultado || resultado.ok !== true) recusa(resultado);
    if (typeof site.esquecer === "function") site.esquecer();
    return { ok: true, ...config(resultado) };
  }
  if (acao === "analise") {
    const caminho = PAGINAS.has(pedido.caminho) ? pedido.caminho : "";
    const dias = DIAS.has(pedido.dias) ? pedido.dias : 14;
    const largura = LARGURAS.has(pedido.largura) ? pedido.largura : "todas";
    const resultado = await rpc(url, chave, "iara_site_analise", { p_senha: senha, p_caminho: caminho, p_dias: dias, p_largura: largura });
    if (!resultado || resultado.ok !== true) recusa(resultado);
    return resultado;
  }
  // ranking: a função pode devolver a lista direto ou { ok, linhas }
  const tipo = TIPOS.has(pedido.tipo) ? pedido.tipo : "solo";
  const resultado = await rpc(url, chave, "iara_admin_ranking", { p_senha: senha, p_tipo: tipo, p_limite: LIMITE_RANKING });
  if (Array.isArray(resultado)) return { ok: true, tipo, linhas: resultado };
  if (resultado && resultado.ok === true && Array.isArray(resultado.linhas)) return { ok: true, tipo, linhas: resultado.linhas };
  return recusa(resultado);
}

module.exports = async function handler(req, res) {
  const responder = (status, corpo) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.end(JSON.stringify(corpo));
  };

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return responder(405, { erro: "metodo" });
  }

  const url = (process.env.NUVEM_URL || "").replace(/\/+$/, "");
  const chave = process.env.NUVEM_CHAVE || "";
  try {
    const pedido = await lerCorpo(req);
    if (!url || !chave || chave.startsWith("sb_secret_")) {
      console.error("Configure NUVEM_URL e NUVEM_CHAVE (chave publishable) no projeto da Vercel.");
      throw new Falha(500, "configuracao");
    }
    return responder(200, await executar(url, chave, pedido));
  } catch (erro) {
    if (erro instanceof Falha) return responder(erro.status, { erro: erro.motivo, ...erro.extra });
    console.error(`admin: ${erro.name}`);
    return responder(500, { erro: "interno" });
  }
};
