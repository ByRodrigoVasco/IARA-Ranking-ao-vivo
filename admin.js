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
    case "configuracao": return "Site sem NUVEM_URL ou NUVEM_CHAVE configuradas.";
    case "funcao": return "O banco ainda não tem as funções de ajuste (rode o supabase.sql).";
    case "rede": return "Sem conexão com o site. Tente de novo.";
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
  for (const nome of ["ajustes", "partidas"]) {
    $(`painel-${nome}`).hidden = nome !== secao;
    $(`aba-${nome}`).setAttribute("aria-selected", String(nome === secao));
  }
  if (secao === "partidas") carregarPartidas();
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
