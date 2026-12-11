// Função da Vercel: a página de ajustes (admin.html) conversa com o banco só por aqui.
// Recebe POST com JSON { acao, senha, dados, tipo } e chama as funções do Supabase:
//   entrar  -> iara_admin_entrar(p_senha)
//   ler     -> iara_admin_entrar(p_senha) e, se a senha valer, iara_ler_ajustes()
//   salvar  -> iara_salvar_ajustes(p_senha, p_dados)
//   ranking -> iara_admin_ranking(p_senha, p_tipo, p_limite)
// A senha é conferida no banco (hash SHA-256 e bloqueio depois de 5 erros). Ela nunca vai para
// log, e a chave (NUVEM_CHAVE) nunca volta para o navegador.

const LIMITE_CORPO = 8 * 1024; // Bytes: os ajustes são uma dúzia de números
const LIMITE_SENHA = 200;
const LIMITE_RANKING = 50;
const ACOES = new Set(["entrar", "ler", "salvar", "ranking"]);
const TIPOS = new Set(["solo", "dupla"]);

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
  if (chaves.length > 30) throw new Falha(400, "dados");
  for (const chave of chaves) {
    const valor = dados[chave];
    const ok = chave === "preset"
      ? typeof valor === "string" && valor.length <= 20
      : typeof valor === "number" && Number.isFinite(valor);
    if (!/^[a-z_]{1,40}$/.test(chave) || !ok) throw new Falha(400, "dados");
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
    throw new Falha(502, "funcao");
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
  if (resultado && resultado.erro === "dados") throw new Falha(400, "dados");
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
