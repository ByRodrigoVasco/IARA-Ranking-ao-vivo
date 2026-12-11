// Página de ajustes do Modo Sobrevivência. Conversa só com /api/admin.
// A senha fica no sessionStorage desta aba (some ao fechar a aba) para não pedir de novo a cada ação.
const CHAVE_SESSAO = "iara-admin-senha";

// Campos, padrões e faixas: os mesmos do banco (iara_salvar_ajustes limita do mesmo jeito)
const GRUPOS = [
  { titulo: "Inimigos", campos: [
    { id: "inimigo_vida", nome: "Vida", min: 0.25, max: 3, passo: 0.05 },
    { id: "inimigo_dano", nome: "Dano", min: 0.25, max: 3, passo: 0.05 },
    { id: "inimigo_quantidade", nome: "Quantidade", min: 0.25, max: 3, passo: 0.05 },
    { id: "inimigo_velocidade", nome: "Velocidade", min: 0.5, max: 2, passo: 0.05 },
  ] },
  { titulo: "Jogador", campos: [
    { id: "jogador_dano", nome: "Dano", min: 0.25, max: 3, passo: 0.05 },
    { id: "jogador_velocidade", nome: "Velocidade", min: 0.5, max: 2, passo: 0.05 },
    { id: "jogador_vida", nome: "Vida máxima", min: 0.5, max: 3, passo: 0.05 },
    { id: "xp", nome: "XP", min: 0.25, max: 3, passo: 0.05 },
  ] },
  { titulo: "Drops", campos: [
    { id: "chance_cura", nome: "Marmita", min: 0, max: 5, passo: 0.05 },
    { id: "chance_moeda", nome: "Banco de Horas", min: 0, max: 5, passo: 0.05 },
  ] },
  { titulo: "Chefes e janela", campos: [
    { id: "chefe_vida", nome: "Vida dos chefes", min: 0.25, max: 3, passo: 0.05 },
    { id: "janela_dano", nome: "Dano na janela", min: 0.5, max: 3, passo: 0.05 },
    { id: "janela_segundos", nome: "Duração da janela", min: 2, max: 15, passo: 0.5, unidade: "s", padrao: 5 },
    { id: "janela_recarga", nome: "Recarga da janela", min: 0, max: 60, passo: 1, unidade: "s", padrao: 20 },
  ] },
];
const CAMPOS = GRUPOS.flatMap((g) => g.campos);
for (const campo of CAMPOS) {
  if (campo.padrao === undefined) campo.padrao = 1;
  if (!campo.unidade) campo.unidade = "×";
}

// Dificuldades prontas: o que não aparece fica no padrão
const PRESETS = {
  facil: { inimigo_vida: 0.8, inimigo_dano: 0.75, inimigo_quantidade: 0.85, jogador_vida: 1.2, xp: 1.15, chance_cura: 1.5, chefe_vida: 0.8 },
  normal: {},
  dificil: { inimigo_vida: 1.25, inimigo_dano: 1.3, inimigo_quantidade: 1.2, jogador_vida: 0.9, chance_cura: 0.75, chefe_vida: 1.25 },
};
const NOMES_DIFICULDADE = { facil: "Fácil", normal: "Normal", dificil: "Difícil", personalizado: "Personalizado", misto: "Misto" };

const $ = (id) => document.getElementById(id);
const entradas = {}; // id do campo -> { faixa, numero, linha }
let salvo = null; // Os números que estão no banco, para saber se há mudança a salvar
let tipoPartidas = "solo";
const SECOES = ["ajustes", "partidas", "site", "analise"];

// ---------- Conversa com a API ----------

class ErroAdmin extends Error {
  constructor(motivo, extra) {
    super(motivo);
    this.motivo = motivo;
    this.extra = extra || {};
  }
}

async function chamar(acao, extra) {
  const senha = sessionStorage.getItem(CHAVE_SESSAO) || "";
  let resposta;
  try {
    resposta = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao, senha, ...extra }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ErroAdmin("rede");
  }
  let corpo = {};
  try {
    corpo = await resposta.json();
  } catch {
    // Resposta sem JSON: trata pelo código HTTP abaixo
  }
  if (!resposta.ok || !corpo.ok) throw new ErroAdmin(corpo.erro || "nuvem", corpo);
  return corpo;
}

function hora(iso) {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? "" : data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function textoDoErro(erro) {
  switch (erro.motivo) {
    case "senha": return "Senha incorreta.";
    case "bloqueado": {
      const ate = erro.extra.bloqueado_ate ? hora(erro.extra.bloqueado_ate) : "";
      return `Muitas tentativas erradas. Acesso bloqueado${ate ? ` até ${ate.split(" ").pop()}` : " por alguns minutos"}.`;
    }
    case "dados": return "O banco recusou os valores. Confira as faixas.";
    case "configuracao": return "O site está sem NUVEM_URL ou NUVEM_CHAVE. Configure as variáveis na Vercel e faça um Redeploy.";
    case "funcao": return "O banco ainda não tem as funções de ajuste. Rode o tools/nuvem/supabase.sql do jogo no Supabase.";
    case "funcao_site": return "O banco ainda não tem as funções do site. Rode o supabase-site.sql deste repositório no Supabase.";
    case "link": return "O link não foi aceito: use um endereço completo começando com https://.";
    case "versao": return "A versão não foi aceita: use até 40 letras, números, espaço, ponto, hífen, + ou parênteses.";
    case "rede": return "Sem conexão com o site. Verifique a internet e tente de novo.";
    default: return "O banco não respondeu. Tente de novo em instantes.";
  }
}

// Senha errada ou bloqueio no meio do uso: volta para a tela de senha
function tratarErro(erro, onde) {
  if (erro.motivo === "senha" || erro.motivo === "bloqueado") {
    sessionStorage.removeItem(CHAVE_SESSAO);
    mostrarTela(false);
    $("msg-senha").textContent = textoDoErro(erro);
    return;
  }
  onde.textContent = textoDoErro(erro);
  onde.classList.add("erro");
}

// ---------- Telas ----------

function mostrarTela(painel) {
  $("tela-senha").hidden = painel;
  $("tela-painel").hidden = !painel;
  if (!painel) {
    $("senha").value = "";
    $("senha").focus();
  }
}

$("form-senha").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const senha = $("senha").value;
  const botao = evento.submitter || $("form-senha").querySelector("button");
  if (!senha) return;

  $("msg-senha").textContent = "Conferindo...";
  botao.disabled = true;
  sessionStorage.setItem(CHAVE_SESSAO, senha);
  try {
    const ajustes = await chamar("ler");
    $("senha").value = "";
    $("msg-senha").textContent = "";
    mostrarTela(true);
    receber(ajustes);
  } catch (erro) {
    sessionStorage.removeItem(CHAVE_SESSAO);
    $("msg-senha").textContent = textoDoErro(erro);
    $("senha").select();
  } finally {
    botao.disabled = false;
  }
});

$("sair").addEventListener("click", () => {
  sessionStorage.removeItem(CHAVE_SESSAO);
  salvo = null;
  mostrarTela(false);
  $("msg-senha").textContent = "";
});

function mostrarSecao(secao) {
  for (const nome of SECOES) {
    $(`painel-${nome}`).hidden = nome !== secao;
    $(`aba-${nome}`).setAttribute("aria-selected", String(nome === secao));
  }
  if (secao === "partidas") carregarPartidas();
  if (secao === "site") carregarSite();
  if (secao === "analise") carregarAnalise();
}
for (const botao of document.querySelectorAll("[data-secao]")) {
  botao.addEventListener("click", () => mostrarSecao(botao.dataset.secao));
}

// ---------- Ajustes ----------

const arredondar = (valor, passo) => Math.round(valor / passo) * passo;
const formatar = (valor) => String(Number(valor.toFixed(2)));

function montarControles() {
  const destino = $("grupos");
  for (const grupo of GRUPOS) {
    const caixa = document.createElement("fieldset");
    const legenda = document.createElement("legend");
    legenda.textContent = grupo.titulo;
    caixa.append(legenda);

    for (const campo of grupo.campos) {
      const linha = document.createElement("div");
      const rotulo = document.createElement("label");
      const faixa = document.createElement("input");
      const numero = document.createElement("input");
      const unidade = document.createElement("span");
      const dica = document.createElement("small");

      linha.className = "campo";
      rotulo.textContent = campo.nome;
      rotulo.htmlFor = `n-${campo.id}`;
      for (const entrada of [faixa, numero]) {
        entrada.min = campo.min;
        entrada.max = campo.max;
        entrada.step = campo.passo;
      }
      faixa.type = "range";
      faixa.setAttribute("aria-label", `${grupo.titulo}: ${campo.nome}`);
      numero.type = "number";
      numero.id = `n-${campo.id}`;
      numero.inputMode = "decimal";
      unidade.className = "unidade";
      unidade.textContent = campo.unidade;
      dica.className = "faixa";
      dica.textContent = `${formatar(campo.min)} a ${formatar(campo.max)}`;

      // O slider sempre está dentro da faixa; o número pode sair dela enquanto se digita
      faixa.addEventListener("input", () => {
        numero.value = formatar(Number(faixa.value));
        validar(campo.id);
        mudou();
      });
      numero.addEventListener("input", () => {
        if (validar(campo.id)) faixa.value = numero.value;
        mudou();
      });
      // Ao sair do campo, um número fora da faixa é trazido para o limite mais próximo
      numero.addEventListener("change", () => {
        const valor = Number(numero.value.replace(",", "."));
        if (numero.value.trim() !== "" && Number.isFinite(valor)) {
          definir(campo.id, valor);
          mudou();
        }
      });

      linha.append(rotulo, faixa, numero, unidade, dica);
      caixa.append(linha);
      entradas[campo.id] = { faixa, numero, linha, campo };
    }
    destino.append(caixa);
  }
}

function definir(id, valor) {
  const { faixa, numero, campo } = entradas[id];
  const limitado = Math.min(Math.max(arredondar(valor, 0.01), campo.min), campo.max);
  faixa.value = limitado;
  numero.value = formatar(limitado);
  validar(id);
}

// Confere a faixa de um campo; devolve se está valendo
function validar(id) {
  const { numero, linha, campo } = entradas[id];
  const texto = numero.value.trim().replace(",", ".");
  const valor = Number(texto);
  const ok = texto !== "" && Number.isFinite(valor) && valor >= campo.min && valor <= campo.max;
  linha.classList.toggle("invalido", !ok);
  numero.setAttribute("aria-invalid", String(!ok));
  return ok;
}

function valores() {
  const saida = {};
  for (const campo of CAMPOS) saida[campo.id] = Number(entradas[campo.id].numero.value.trim().replace(",", "."));
  return saida;
}

// Qual dificuldade pronta bate exatamente com os números; nenhuma = personalizado
function presetDos(numeros) {
  for (const [nome, preset] of Object.entries(PRESETS)) {
    if (CAMPOS.every((c) => Math.abs(numeros[c.id] - (preset[c.id] ?? c.padrao)) < 1e-6)) return nome;
  }
  return "personalizado";
}

function aplicarPreset(nome) {
  for (const campo of CAMPOS) definir(campo.id, PRESETS[nome][campo.id] ?? campo.padrao);
  mudou();
}

// Atualiza a etiqueta do preset e o botão Salvar a cada mudança
function mudou() {
  const invalidos = CAMPOS.filter((c) => entradas[c.id].linha.classList.contains("invalido"));
  const numeros = valores();
  const preset = invalidos.length ? "personalizado" : presetDos(numeros);
  const pendente = !salvo || CAMPOS.some((c) => Math.abs(numeros[c.id] - salvo[c.id]) > 1e-6);

  $("preset-atual").textContent = NOMES_DIFICULDADE[preset];
  $("preset-atual").dataset.preset = preset;
  for (const botao of document.querySelectorAll("[data-preset]")) {
    botao.setAttribute("aria-pressed", String(botao.dataset.preset === preset));
  }
  $("salvar").disabled = invalidos.length > 0 || !salvo || !pendente; // Sem ler o banco, não salva por cima

  const msg = $("msg-ajustes");
  msg.classList.toggle("erro", invalidos.length > 0);
  if (invalidos.length) {
    msg.textContent = `Fora da faixa: ${invalidos.map((c) => c.nome.toLowerCase()).join(", ")}.`;
  } else {
    msg.textContent = pendente ? "Alterações não salvas." : "";
  }
}

// Mostra o que veio do banco (ao entrar ou depois de salvar)
function receber(ajustes) {
  const dados = ajustes.dados || {};
  for (const campo of CAMPOS) {
    const valor = Number(dados[campo.id]);
    definir(campo.id, dados[campo.id] !== undefined && Number.isFinite(valor) ? valor : campo.padrao);
  }
  salvo = valores();
  const quando = ajustes.atualizado ? hora(ajustes.atualizado) : "";
  $("versao").textContent = ajustes.versao > 0
    ? `Versão ${ajustes.versao}${quando ? ` · alterada em ${quando}` : ""}`
    : "Versão 0 · ainda sem ajustes salvos (jogo no padrão)";
  mudou();
}

async function salvar(numeros) {
  const msg = $("msg-ajustes");
  $("salvar").disabled = true;
  msg.classList.remove("erro");
  msg.textContent = "Salvando...";
  try {
    const resposta = await chamar("salvar", { dados: { preset: presetDos(numeros), ...numeros } });
    // Sem a hora no banco, mostra a hora deste salvamento
    receber({ ...resposta, atualizado: resposta.atualizado || new Date().toISOString() });
    msg.textContent = "Salvo.";
  } catch (erro) {
    tratarErro(erro, msg);
    if (salvo) $("salvar").disabled = false;
  }
}

for (const botao of document.querySelectorAll("[data-preset]")) {
  botao.addEventListener("click", () => aplicarPreset(botao.dataset.preset));
}

$("form-ajustes").addEventListener("submit", (evento) => {
  evento.preventDefault();
  for (const campo of CAMPOS) if (!validar(campo.id)) return mudou();
  salvar(valores());
});

$("normal").addEventListener("click", () => {
  if (!confirm("Voltar todos os ajustes ao Normal e salvar agora?")) return;
  aplicarPreset("normal");
  salvar(valores());
});

// ---------- Partidas (ranking com a dificuldade de cada uma) ----------

function celula(texto, classe) {
  const td = document.createElement("td");
  td.textContent = texto; // Nunca innerHTML: o nome vem de quem jogou
  if (classe) td.className = classe;
  return td;
}

function avisoPartidas(texto) {
  const tr = document.createElement("tr");
  const td = celula(texto, "aviso");
  td.colSpan = 6;
  tr.append(td);
  $("partidas").replaceChildren(tr);
}

async function carregarPartidas() {
  for (const botao of document.querySelectorAll("[data-tipo]")) {
    botao.setAttribute("aria-pressed", String(botao.dataset.tipo === tipoPartidas));
  }
  const pedido = tipoPartidas;
  $("resumo-partidas").textContent = "";
  avisoPartidas("Carregando...");
  try {
    const { linhas } = await chamar("ranking", { tipo: pedido });
    if (pedido !== tipoPartidas) return; // Trocou de aba enquanto carregava
    if (linhas.length === 0) return avisoPartidas("Nenhuma partida ainda.");

    const contagem = {};
    $("partidas").replaceChildren(...linhas.map((l, i) => {
      const tr = document.createElement("tr");
      const segundos = Number(l.segundos) || 0;
      const dificuldade = NOMES_DIFICULDADE[l.dificuldade] ? l.dificuldade : "normal";
      const etiqueta = document.createElement("td");
      const marca = document.createElement("span");

      contagem[dificuldade] = (contagem[dificuldade] || 0) + 1;
      marca.className = "etiqueta";
      marca.dataset.preset = dificuldade;
      marca.textContent = NOMES_DIFICULDADE[dificuldade];
      etiqueta.className = "dificuldade";
      etiqueta.append(marca);
      tr.append(
        celula(i + 1, "pos"), celula(String(l.nome ?? ""), "nome"), celula(l.pontos ?? ""),
        celula(`${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`, l.venceu ? "venceu" : ""),
        celula(l.abates ?? ""), etiqueta,
      );
      return tr;
    }));
    $("resumo-partidas").textContent = Object.entries(contagem)
      .map(([nome, n]) => `${NOMES_DIFICULDADE[nome]}: ${n}`).join(" · ");
  } catch (erro) {
    if (pedido !== tipoPartidas) return;
    avisoPartidas("");
    tratarErro(erro, $("partidas").querySelector("td"));
  }
}

for (const botao of document.querySelectorAll("[data-tipo]")) {
  botao.addEventListener("click", () => {
    tipoPartidas = botao.dataset.tipo;
    carregarPartidas();
  });
}
$("recarregar").addEventListener("click", carregarPartidas);

// ---------- Site: link de download e versão do build ----------

const LINK_PADRAO = "https://github.com/ByRodrigoVasco/IARA/releases/latest";
let siteSalvo = null; // { link, versao } que estão no banco

// Devolve a mensagem de erro do campo, ou "" se estiver bom (vazio vale: volta ao padrão)
function erroLink(texto) {
  if (!texto) return "";
  if (!/^https:\/\//i.test(texto)) return "Comece com https:// (endereços http não são aceitos).";
  try {
    const url = new URL(texto);
    if (!url.hostname.includes(".") || /\s/.test(texto)) throw new Error();
  } catch {
    return "Não parece um endereço completo. Exemplo: https://github.com/.../IARA-windows.zip";
  }
  return texto.length > 500 ? "Use no máximo 500 caracteres." : "";
}
function erroVersao(texto) {
  if (!texto) return "";
  if (texto.length > 40) return "Use no máximo 40 caracteres.";
  return /^[\p{L}\p{N} ._+()-]+$/u.test(texto) ? "" : "Use só letras, números, espaço, ponto, hífen, + ou parênteses. Exemplo: 1.2.0";
}

function mostrarErroCampo(entrada, saida, mensagem) {
  saida.hidden = !mensagem;
  saida.textContent = mensagem;
  entrada.setAttribute("aria-invalid", String(Boolean(mensagem)));
}

// Prévia, validação e botões a cada tecla
function siteMudou() {
  const link = $("site-link").value.trim();
  const versao = $("site-versao").value.trim();
  const eLink = erroLink(link);
  const eVersao = erroVersao(versao);
  mostrarErroCampo($("site-link"), $("erro-link"), eLink);
  mostrarErroCampo($("site-versao"), $("erro-versao"), eVersao);
  $("previa-botao").href = !eLink && link ? link : LINK_PADRAO;
  $("previa-versao").textContent = versao && !eVersao ? `Versão ${versao}` : "(sem número de versão)";
  const pendente = !siteSalvo || link !== siteSalvo.link || versao !== siteSalvo.versao;
  $("site-salvar").disabled = !siteSalvo || !pendente || Boolean(eLink || eVersao);
  $("site-desfazer").disabled = !siteSalvo || !pendente;
  const msg = $("msg-site");
  msg.classList.toggle("erro", Boolean(eLink || eVersao));
  msg.textContent = eLink || eVersao ? "Corrija o campo marcado para salvar." : pendente && siteSalvo ? "Alterações não salvas." : msg.dataset.fixo || "";
  delete msg.dataset.fixo;
}

function receberSite(config) {
  siteSalvo = { link: config.link_download || "", versao: config.versao || "" };
  $("site-link").value = siteSalvo.link;
  $("site-versao").value = siteSalvo.versao;
  $("site-quando").textContent = config.atualizado ? `Alterado em ${hora(config.atualizado)}.` : "Ainda sem link salvo: o site usa a última versão do GitHub.";
  siteMudou();
}

async function carregarSite() {
  const msg = $("msg-site");
  msg.classList.remove("erro");
  msg.textContent = "Carregando...";
  $("site-salvar").disabled = true;
  try {
    receberSite(await chamar("site"));
    if (msg.textContent === "Carregando...") msg.textContent = "";
  } catch (erro) {
    tratarErro(erro, msg);
  }
}

$("site-link").addEventListener("input", siteMudou);
$("site-versao").addEventListener("input", siteMudou);
$("site-desfazer").addEventListener("click", () => {
  if (siteSalvo) receberSite({ link_download: siteSalvo.link, versao: siteSalvo.versao, atualizado: null });
  $("msg-site").textContent = "Mudanças desfeitas.";
});
$("form-site").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const link = $("site-link").value.trim();
  const versao = $("site-versao").value.trim();
  if (erroLink(link) || erroVersao(versao)) return siteMudou();
  const msg = $("msg-site");
  $("site-salvar").disabled = true;
  msg.classList.remove("erro");
  msg.textContent = "Salvando...";
  try {
    const resposta = await chamar("site_salvar", { link, versao });
    msg.dataset.fixo = `Salvo. O botão Baixar agora leva a ${resposta.link_download ? "este link" : "última versão do GitHub"}${resposta.versao ? `, com a versão ${resposta.versao}` : ", sem número de versão"}.`;
    receberSite({ ...resposta, atualizado: resposta.atualizado || new Date().toISOString() });
    try { sessionStorage.removeItem("iara-site-config"); } catch { /* nada */ }
  } catch (erro) {
    if (erro.motivo === "senha" || erro.motivo === "bloqueado") return tratarErro(erro, msg);
    siteMudou(); // Reabilita o Salvar: o que foi digitado continua nos campos
    tratarErro(erro, msg);
  }
});

// ---------- Análise: visitas, cliques e mapa de calor ----------

const NOMES_PAGINA = { "/": "Início", "/rankings": "Rankings", "/ao-vivo": "Telão ao vivo", "/quem-somos": "Quem somos", "/manual-do-jogo": "Manual do jogo", "/404": "Página 404" };
const LARGURA_MAPA = { celular: 390, computador: 1280, todas: 1280 };
let larguraAnalise = "todas";
let pedidoAnalise = 0;
let ultimaAnalise = null;
const numeroBR = (n) => Number(n || 0).toLocaleString("pt-BR");

function linhaTabela(celulas) {
  const tr = document.createElement("tr");
  celulas.forEach(([texto, classe]) => tr.append(celula(texto, classe)));
  return tr;
}
function avisoTabela(id, texto, colunas) {
  const tr = document.createElement("tr");
  const td = celula(texto, "aviso");
  td.colSpan = colunas;
  tr.append(td);
  $(id).replaceChildren(tr);
}

// Barras de visitas por dia: uma série só (sem legenda), número no maior dia e no de hoje, dica ao passar o mouse
function desenharPorDia(dias) {
  const caixa = $("por-dia");
  const maior = Math.max(1, ...dias.map((d) => d.visitas));
  const hoje = dias.length - 1;
  caixa.replaceChildren(...dias.map((d, i) => {
    const coluna = document.createElement("div");
    const barra = document.createElement("div");
    const valor = document.createElement("span");
    const rotulo = document.createElement("span");
    const [, mes, dia] = String(d.dia).split("-");
    coluna.className = "dia";
    coluna.tabIndex = 0;
    coluna.title = `${dia}/${mes}: ${numeroBR(d.visitas)} visitas, ${numeroBR(d.unicas)} sessões`;
    barra.className = "barra";
    barra.style.height = `${(d.visitas / maior) * 100}%`;
    valor.className = "valor";
    valor.textContent = d.visitas === maior || i === hoje ? numeroBR(d.visitas) : "";
    rotulo.className = "data";
    rotulo.textContent = i % 2 === hoje % 2 ? `${dia}/${mes}` : "";
    coluna.append(valor, barra, rotulo);
    return coluna;
  }));
  caixa.setAttribute("aria-label", `Visitas por dia nos últimos 14 dias; maior dia com ${numeroBR(maior)} visitas. Os números estão na tabela a seguir.`);
  $("tabela-dias").tBodies[0].replaceChildren(...dias.map((d) => linhaTabela([[d.dia], [numeroBR(d.visitas)], [numeroBR(d.unicas)]])));
}

async function carregarAnalise() {
  const caminho = $("an-pagina").value;
  const dias = Number($("an-dias").value);
  const pedido = ++pedidoAnalise;
  const msg = $("msg-analise");
  msg.classList.remove("erro");
  msg.textContent = "Carregando a análise...";
  $("an-atualizar").disabled = true;
  try {
    const dados = await chamar("analise", { caminho, dias, largura: larguraAnalise });
    if (pedido !== pedidoAnalise) return; // Mudou o filtro enquanto carregava
    ultimaAnalise = dados;
    const periodo = $("an-dias").selectedOptions[0].textContent.toLowerCase();
    msg.textContent = `${caminho ? NOMES_PAGINA[caminho] : "Todas as páginas"} · ${periodo} · ${{ todas: "todas as telas", celular: "celular (até 767 px)", computador: "computador (768 px ou mais)" }[larguraAnalise]}.`;
    $("n-visitas").textContent = numeroBR(dados.visitas);
    $("n-unicas").textContent = numeroBR(dados.unicas);
    $("n-cliques").textContent = numeroBR(dados.cliques);
    desenharPorDia(Array.isArray(dados.por_dia) ? dados.por_dia : []);

    const top = Array.isArray(dados.top) ? dados.top : [];
    const totalCliques = Math.max(1, Number(dados.cliques) || 0);
    if (top.length) $("top-cliques").replaceChildren(...top.map((t) => linhaTabela([[t.rotulo || "(sem rótulo)", "nome"], [numeroBR(t.cliques)], [`${Math.round((t.cliques / totalCliques) * 100)}%`]])));
    else avisoTabela("top-cliques", "Nenhum clique neste período.", 3);

    $("bloco-paginas").hidden = Boolean(caminho);
    const paginas = Array.isArray(dados.paginas) ? dados.paginas : [];
    if (paginas.length) $("por-pagina").replaceChildren(...paginas.map((p) => linhaTabela([[`${NOMES_PAGINA[p.caminho] || p.caminho} (${p.caminho})`, "nome"], [numeroBR(p.visitas)], [numeroBR(p.unicas)]])));
    else avisoTabela("por-pagina", "Nenhuma visita neste período.", 3);

    prepararMapa(caminho, Array.isArray(dados.pontos) ? dados.pontos : []);
  } catch (erro) {
    if (pedido !== pedidoAnalise) return;
    tratarErro(erro, msg);
  } finally {
    if (pedido === pedidoAnalise) $("an-atualizar").disabled = false;
  }
}

// O mapa de calor: a página de verdade num iframe (na largura de celular ou de computador), reduzida para caber,
// e os cliques por cima. x vem em fração da largura; y é proporcional à altura do documento de quem clicou.
let pontosMapa = [];
function prepararMapa(caminho, pontos) {
  const mapa = $("mapa");
  if (!caminho) {
    mapa.hidden = true;
    $("mapa-legenda").hidden = true;
    $("msg-mapa").textContent = "Escolha uma página para ver onde se clica.";
    return;
  }
  pontosMapa = pontos;
  mapa.hidden = false;
  $("mapa-legenda").hidden = false;
  $("msg-mapa").textContent = pontos.length
    ? `${numeroBR(pontos.length)} cliques${pontos.length >= 5000 ? " (amostra de 5.000)" : ""}, desenhados sobre a página na largura de ${larguraAnalise === "celular" ? "celular (390 px)" : "computador (1280 px)"}.`
    : "Nenhum clique nesta página com estes filtros.";
  const largura = LARGURA_MAPA[larguraAnalise];
  const iframe = $("mapa-iframe");
  const destino = caminho === "/404" ? "/pagina-que-nao-existe" : caminho;
  iframe.style.width = `${largura}px`;
  if (iframe.dataset.destino === `${destino}@${largura}`) return desenharMapa();
  iframe.dataset.destino = `${destino}@${largura}`;
  iframe.onload = () => {
    desenharMapa();
    setTimeout(desenharMapa, 1500); // Páginas que carregam listas crescem depois
  };
  iframe.src = destino;
}

// Rampa sequencial da paleta do jogo: do vinho escuro ao amarelo claro (fica mais claro quanto mais cliques)
const RAMPA = [[90, 10, 30], [190, 20, 40], [230, 40, 50], [255, 120, 60], [255, 214, 80], [255, 246, 208]];
function cor(t) {
  const pos = Math.min(Math.max(t, 0), 1) * (RAMPA.length - 1);
  const i = Math.min(Math.floor(pos), RAMPA.length - 2);
  const f = pos - i;
  return RAMPA[i].map((c, k) => Math.round(c + (RAMPA[i + 1][k] - c) * f));
}

function desenharMapa() {
  const iframe = $("mapa-iframe");
  const palco = $("mapa-palco");
  const canvas = $("mapa-canvas");
  const largura = LARGURA_MAPA[larguraAnalise];
  let altura = 2000;
  try {
    altura = Math.max(iframe.contentDocument.documentElement.scrollHeight, 400);
  } catch { /* outra origem: fica a altura padrão */ }
  altura = Math.min(altura, 20000);
  iframe.style.height = `${altura}px`;
  const escala = Math.min(1, ($("mapa").clientWidth - 4) / largura);
  palco.style.width = `${largura * escala}px`;
  palco.style.height = `${altura * escala}px`;
  iframe.style.transform = `scale(${escala})`;

  // O canvas tem o tamanho já reduzido (não o da página inteira), para não pesar
  const w = Math.max(1, Math.round(largura * escala));
  const h = Math.max(1, Math.round(altura * escala));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const raio = Math.max(8, 22 * escala);
  // 1) Densidade: cada clique soma um borrão; 2) a densidade vira cor pela rampa
  ctx.clearRect(0, 0, w, h);
  for (const [x, y, alturaPonto] of pontosMapa) {
    const px = x * w;
    const py = (y / Math.max(alturaPonto, 1)) * h;
    const grad = ctx.createRadialGradient(px, py, 0, px, py, raio);
    grad.addColorStop(0, "rgba(0,0,0,0.22)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(px - raio, py - raio, raio * 2, raio * 2);
  }
  const imagem = ctx.getImageData(0, 0, w, h);
  const d = imagem.data;
  let maximo = 1;
  for (let i = 3; i < d.length; i += 4) if (d[i] > maximo) maximo = d[i];
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    const [r, g, b] = cor(a / maximo);
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
    d[i + 3] = Math.min(235, 60 + (a / maximo) * 200);
  }
  ctx.putImageData(imagem, 0, 0);
}

$("mapa-pagina").addEventListener("change", () => { $("mapa-iframe").style.opacity = $("mapa-pagina").checked ? "0.55" : "0"; });
window.addEventListener("resize", () => { if (!$("mapa").hidden && ultimaAnalise) desenharMapa(); });
$("an-pagina").addEventListener("change", carregarAnalise);
$("an-dias").addEventListener("change", carregarAnalise);
$("an-atualizar").addEventListener("click", carregarAnalise);
for (const botao of document.querySelectorAll("[data-largura]")) {
  botao.addEventListener("click", () => {
    larguraAnalise = botao.dataset.largura;
    for (const b of document.querySelectorAll("[data-largura]")) b.setAttribute("aria-pressed", String(b === botao));
    carregarAnalise();
  });
}

// ---------- Início ----------

montarControles();
aplicarPreset("normal");
mostrarSecao("ajustes");

// Com a senha já guardada nesta aba (recarregou a página), entra direto
if (sessionStorage.getItem(CHAVE_SESSAO)) {
  mostrarTela(true);
  chamar("ler").then(receber).catch((erro) => tratarErro(erro, $("msg-ajustes")));
} else {
  mostrarTela(false);
}
