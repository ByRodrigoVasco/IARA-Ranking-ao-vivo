// Função da Vercel: recebe as visitas e os cliques que analise.js manda (navigator.sendBeacon) e grava no banco
// com iara_site_registrar. Confere tudo antes: o que não é página conhecida, número fora da faixa ou texto
// comprido é descartado. Não guarda IP: ele só serve, em memória e por um minuto, para o limite de pedidos.

const LIMITE_CORPO = 16 * 1024;
const MAX_EVENTOS = 60;
const PAGINAS = new Set(["/", "/rankings", "/ao-vivo", "/quem-somos", "/manual-do-jogo", "/404"]);
const POR_MINUTO = 30; // Pedidos por endereço por minuto (cada pedido leva até 60 eventos)

const contagem = new Map(); // endereço -> { inicio, pedidos }, só na memória desta instância

function passouDoLimite(endereco) {
  const agora = Date.now();
  if (contagem.size > 5000) contagem.clear(); // Não deixa a memória crescer sem fim
  const atual = contagem.get(endereco);
  if (!atual || agora - atual.inicio > 60e3) {
    contagem.set(endereco, { inicio: agora, pedidos: 1 });
    return false;
  }
  atual.pedidos++;
  return atual.pedidos > POR_MINUTO;
}

// Na Vercel o corpo já vem lido (req.body); no server.js local, lê do fluxo com limite
async function lerCorpo(req) {
  if (Number(req.headers["content-length"]) > LIMITE_CORPO) return null;
  let corpo;
  try { corpo = req.body; } catch { return null; }
  if (corpo === undefined) {
    corpo = await new Promise((resolver) => {
      let texto = "";
      req.setEncoding("utf8");
      req.on("data", (pedaco) => {
        texto += pedaco;
        if (texto.length > LIMITE_CORPO) { resolver(null); req.destroy(); }
      });
      req.on("end", () => resolver(texto));
      req.on("error", () => resolver(null));
    });
  }
  if (Buffer.isBuffer(corpo)) corpo = corpo.toString("utf8");
  if (typeof corpo === "string") {
    if (corpo.length > LIMITE_CORPO) return null;
    try { corpo = JSON.parse(corpo); } catch { return null; }
  }
  return corpo && typeof corpo === "object" && !Array.isArray(corpo) ? corpo : null;
}

const inteiro = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Devolve o evento limpo, só com os campos conhecidos, ou null
function limpar(e) {
  if (!e || typeof e !== "object") return null;
  if (!PAGINAS.has(e.caminho) || typeof e.sessao !== "string" || !/^[a-z0-9]{8,40}$/.test(e.sessao)) return null;
  const largura = Math.round(Number(e.largura));
  if (!inteiro(largura, 1, 10000)) return null;
  const base = { caminho: e.caminho, sessao: e.sessao, largura };

  if (e.tipo === "visita") {
    const referencia = typeof e.referencia === "string" && /^[a-z0-9.-]{1,100}$/.test(e.referencia) ? e.referencia : null;
    return { tipo: "visita", ...base, referencia };
  }
  if (e.tipo === "clique") {
    const x = Number(e.x);
    const y = Math.round(Number(e.y));
    const altura = Math.round(Number(e.altura));
    if (!(x >= 0 && x <= 1) || !inteiro(altura, 1, 100000) || !inteiro(y, 0, altura)) return null;
    const rotulo = typeof e.rotulo === "string" ? e.rotulo.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 40) : "";
    return { tipo: "clique", ...base, x: Math.round(x * 10000) / 10000, y, altura, rotulo };
  }
  return null;
}

module.exports = async function handler(req, res) {
  const responder = (status, corpo) => {
    res.statusCode = status;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    if (corpo === undefined) return res.end();
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(corpo));
  };
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return responder(405, { erro: "metodo" });
  }

  const endereco = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
  if (passouDoLimite(endereco)) return responder(429, { erro: "limite" });

  const pedido = await lerCorpo(req);
  if (!pedido || !Array.isArray(pedido.eventos) || pedido.eventos.length === 0) return responder(400, { erro: "pedido" });
  const eventos = pedido.eventos.slice(0, MAX_EVENTOS).map(limpar).filter(Boolean);
  if (eventos.length === 0) return responder(400, { erro: "pedido" });

  const url = (process.env.NUVEM_URL || "").replace(/\/+$/, "");
  const chave = process.env.NUVEM_CHAVE || "";
  if (!url || !chave || chave.startsWith("sb_secret_")) {
    console.error("Configure NUVEM_URL e NUVEM_CHAVE (chave publishable) no projeto da Vercel.");
    return responder(500, { erro: "configuracao" });
  }
  try {
    const resposta = await fetch(`${url}/rest/v1/rpc/iara_site_registrar`, {
      method: "POST",
      headers: { apikey: chave, "Content-Type": "application/json" },
      body: JSON.stringify({ p_eventos: eventos }),
      signal: AbortSignal.timeout(8000),
    });
    if (!resposta.ok) {
      console.error(`iara_site_registrar: Supabase respondeu HTTP ${resposta.status}`);
      return responder(502, { erro: resposta.status === 404 ? "funcao" : "nuvem" });
    }
    return responder(204);
  } catch (erro) {
    console.error(`iara_site_registrar: ${erro.name}`);
    return responder(502, { erro: "nuvem" });
  }
};

module.exports.limpar = limpar; // Para o simulador do server.js
