// Função da Vercel: o link do botão Baixar e a versão do build, salvos na página /admin (seção Site).
// GET /api/site -> { link_download, versao }. Sem nada salvo, os dois vêm null e o site usa a última
// versão no GitHub e esconde o número.

const VALIDADE_MS = 30000; // Muita gente abrindo o site não vira muitas consultas ao banco
let guardado = null; // { quando, pedido }

async function ler(url, chave) {
  const resposta = await fetch(`${url}/rest/v1/rpc/iara_site_ler_config`, {
    method: "POST",
    headers: { apikey: chave, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(8000),
  });
  if (!resposta.ok) throw new Error(`Supabase respondeu HTTP ${resposta.status}${resposta.status === 404 ? " (rode o supabase-site.sql)" : ""}`);
  const dados = await resposta.json();
  const link = dados && typeof dados.link_download === "string" && /^https:\/\/\S+$/.test(dados.link_download) ? dados.link_download : null;
  const versao = dados && typeof dados.versao === "string" && dados.versao.length <= 40 ? dados.versao : null;
  return { link_download: link, versao };
}

module.exports = async function handler(req, res) {
  const responder = (status, corpo, cache = "no-store") => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", cache);
    res.end(JSON.stringify(corpo));
  };
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET");
    return responder(405, { erro: "metodo" });
  }
  const url = (process.env.NUVEM_URL || "").replace(/\/+$/, "");
  const chave = process.env.NUVEM_CHAVE || "";
  if (!url || !chave || chave.startsWith("sb_secret_")) {
    console.error("Configure NUVEM_URL e NUVEM_CHAVE (chave publishable) no projeto da Vercel.");
    return responder(500, { erro: "configuracao" });
  }
  try {
    if (!guardado || Date.now() - guardado.quando >= VALIDADE_MS) {
      const pedido = ler(url, chave);
      guardado = { quando: Date.now(), pedido };
      pedido.catch(() => { if (guardado && guardado.pedido === pedido) guardado = null; });
    }
    // A rede da Vercel guarda 60 s; depois de salvar no admin, o botão muda em até 1 minuto
    return responder(200, await guardado.pedido, "public, max-age=0, s-maxage=60");
  } catch (erro) {
    console.error(erro.message);
    return responder(502, { erro: "nuvem" });
  }
};

// O admin salva e chama isto para a próxima leitura já vir nova (na mesma instância)
module.exports.esquecer = () => { guardado = null; };
