// Função da Vercel: lê os rankings no Supabase e devolve para a página.
// A URL e a chave ficam nas variáveis de ambiente (NUVEM_URL e NUVEM_CHAVE): não vão para o
// repositório nem para o navegador de quem visita.
//
// Dois usos:
//   GET /api/ranking                                  -> { solo, dupla }, os 50 primeiros de cada (telão /ao-vivo)
//   GET /api/ranking?tipo=solo&limite=500&deslocamento=0 -> { tipo, linhas, limite, deslocamento, fim } (página /rankings)
// O segundo usa iara_site_ler_ranking (supabase-site.sql). Se o banco ainda não tiver essa função, cai em
// iara_ler_ranking, que vai até 200.

const LIMITE = 50;
const LIMITE_MAXIMO = 500;
const LIMITE_ANTIGO = 200; // O teto de iara_ler_ranking
const VALIDADE_MS = 4000; // Muita gente olhando não vira muitas consultas ao banco

const guardados = new Map(); // chave do pedido -> { quando, pedido }

// A mesma consulta serve a todos que chegarem enquanto ela vale
function lembrar(chaveCache, ler) {
  const guardado = guardados.get(chaveCache);
  if (guardado && Date.now() - guardado.quando < VALIDADE_MS) return guardado.pedido;
  if (guardados.size > 50) guardados.clear();
  const pedido = ler();
  guardados.set(chaveCache, { quando: Date.now(), pedido });
  // Uma falha não fica guardada: o próximo pedido tenta de novo
  pedido.catch(() => { if (guardados.get(chaveCache)?.pedido === pedido) guardados.delete(chaveCache); });
  return pedido;
}

async function rpc(url, chave, funcao, parametros) {
  const resposta = await fetch(`${url}/rest/v1/rpc/${funcao}`, {
    method: "POST",
    headers: { apikey: chave, "Content-Type": "application/json" },
    body: JSON.stringify(parametros),
    signal: AbortSignal.timeout(8000),
  });
  if (!resposta.ok) {
    const erro = new Error(`Supabase respondeu HTTP ${resposta.status} (${funcao})`);
    erro.status = resposta.status;
    throw erro;
  }
  return resposta.json();
}

const lerRanking = (url, chave, tipo) => rpc(url, chave, "iara_ler_ranking", { p_tipo: tipo, p_limite: LIMITE });

async function lerPagina(url, chave, tipo, limite, deslocamento) {
  try {
    return await rpc(url, chave, "iara_site_ler_ranking", { p_tipo: tipo, p_limite: limite, p_deslocamento: deslocamento });
  } catch (erro) {
    if (erro.status !== 404) throw erro;
    // Banco sem o supabase-site.sql: usa a função do jogo, que vai até 200
    const todas = await rpc(url, chave, "iara_ler_ranking", { p_tipo: tipo, p_limite: LIMITE_ANTIGO });
    return todas.slice(deslocamento, deslocamento + limite);
  }
}

// Só os campos que as páginas usam
const enxugar = (l) => ({ nome: l.nome, personagem: l.personagem, segundos: l.segundos, abates: l.abates, chefes: l.chefes, venceu: l.venceu, pontos: l.pontos });

function numero(texto, padrao, min, max) {
  const n = Number.parseInt(texto, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : padrao;
}

module.exports = async function handler(req, res) {
  const url = (process.env.NUVEM_URL || "").replace(/\/+$/, "");
  const chave = process.env.NUVEM_CHAVE || "";
  const responder = (status, corpo, cache = "no-store") => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", cache);
    res.end(JSON.stringify(corpo));
  };

  if (!url || !chave || chave.startsWith("sb_secret_")) {
    console.error("Configure NUVEM_URL e NUVEM_CHAVE (chave publishable) no projeto da Vercel.");
    return responder(500, { erro: "configuracao" });
  }
  const consulta = new URL(req.url || "/", "http://x").searchParams;
  try {
    if (!consulta.has("tipo")) {
      const [solo, dupla] = await lembrar("os-dois", () => Promise.all([lerRanking(url, chave, "solo"), lerRanking(url, chave, "dupla")]));
      // A rede da Vercel também guarda a resposta por 4 s
      return responder(200, { solo, dupla }, "public, max-age=0, s-maxage=4");
    }
    const tipo = consulta.get("tipo");
    if (tipo !== "solo" && tipo !== "dupla") return responder(400, { erro: "tipo" });
    const limite = numero(consulta.get("limite"), 100, 1, LIMITE_MAXIMO);
    const deslocamento = numero(consulta.get("deslocamento"), 0, 0, 100000);
    const linhas = await lembrar(`${tipo}:${limite}:${deslocamento}`, () => lerPagina(url, chave, tipo, limite, deslocamento));
    return responder(200, { tipo, limite, deslocamento, fim: linhas.length < limite, linhas: linhas.map(enxugar) }, "public, max-age=0, s-maxage=4");
  } catch (erro) {
    console.error(erro.message);
    return responder(502, { erro: "nuvem" });
  }
};
