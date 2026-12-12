// Página de ajustes do Modo Sobrevivência. Conversa só com /api/admin.
// A senha fica no sessionStorage desta aba (some ao fechar a aba) para não pedir de novo a cada ação.
const CHAVE_SESSAO = "iara-admin-senha";

// Todos os campos, vindos de ajustes-campos.js
const CAMPOS = ABAS.flatMap((aba) => aba.grupos.flatMap((g) => g.campos));
// Estes vão sempre para o banco ; os outros vão só quando saem do padrão
const GERAIS = new Set(["inimigo_vida", "inimigo_dano", "inimigo_quantidade", "inimigo_velocidade", "jogador_dano", "jogador_velocidade",
  "jogador_vida", "xp", "chance_cura", "chance_moeda", "chefe_vida", "janela_dano", "janela_segundos", "janela_recarga"]);

// As configurações prontas vêm de ajustes-prontos.js. O banco só conhece estas três pelo nome; as outras vão como personalizado
const NO_BANCO = new Set(["facil", "normal", "dificil"]);
const NOMES_DIFICULDADE = { facil: "Fácil", normal: "Normal", dificil: "Difícil", personalizado: "Personalizado", misto: "Misto" };

const $ = (id) => document.getElementById(id);
const entradas = {}; // id do campo -> { faixa, numero, linha }
let salvo = null; // Os números que estão no banco, para saber se há mudança a salvar
let tipoPartidas = "solo";
const SECOES = ["ajustes", "partidas", "rankings", "site", "analise"];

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
    case "nome": return "Dê um nome de 1 a 30 letras.";
    case "nome_ranking": return "Dê ao ranking um nome de 1 a 40 letras, sem < ou >.";
    case "existe": return "Já existe um ranking com esse nome.";
    case "cheio": return "Já há 30 configurações guardadas. Apague uma para guardar outra.";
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
    pedirPerfis("listar");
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
  if (secao === "rankings") carregarRankings();
  if (secao === "site") carregarSite();
  if (secao === "analise") carregarAnalise();
}
for (const botao of document.querySelectorAll("[data-secao]")) {
  botao.addEventListener("click", () => mostrarSecao(botao.dataset.secao));
}

// ---------- Ajustes ----------

const arredondar = (valor, passo) => Math.round(valor / passo) * passo;
const formatar = (valor) => String(Number(valor.toFixed(2)));
const difere = (a, b) => Math.abs(a - b) > 1e-6;
const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const criar = (marca, classe, texto) => {
  const no = document.createElement(marca);
  if (classe) no.className = classe;
  if (texto !== undefined) no.textContent = texto;
  return no;
};

let perfis = []; // Configurações guardadas com nome: { nome, dados }
const partes = []; // Cada grupo ou cartão montado: { campos, caixa, contador, resumo, nota, voltar }

const ESCOLHAS = { ato: ATOS, poder: PODERES.map(([, nome]) => nome) };
const SENTIDO = { facil: "mais fácil", dificil: "mais difícil", neutro: "diferente" };
const virgula = (valor) => formatar(valor).replace(".", ",");

// O valor como se lê: "1,5×", "20 s", "Laura", "ligado"
function porExtenso(campo, valor) {
  if (campo.tipo === "liga") return valor ? "ligado" : "desligado";
  if (ESCOLHAS[campo.tipo]) return `${campo.tipo === "ato" ? "ato " : ""}${ESCOLHAS[campo.tipo][valor - campo.min]}`;
  return `${virgula(valor)}${/^[a-z]/.test(campo.unidade) ? " " : ""}${campo.unidade}`;
}

// Para que lado o valor puxa: "" no padrão, "facil", "dificil" ou "neutro" (só muda o estilo)
function sentido(campo, valor) {
  if (!difere(valor, campo.padrao)) return "";
  const forca = (v) => (campo.zeroDesliga ? (v > 0 ? -1 / v : 0) : v);
  const lado = Math.sign(forca(valor) - forca(campo.padrao)) * campo.ajuda;
  return lado > 0 ? "facil" : lado < 0 ? "dificil" : "neutro";
}

// "+50%" quando o campo multiplica, "+2" quando conta
function distancia(campo, valor) {
  if (campo.tipo || difere(valor, campo.padrao) === false) return "";
  const sinal = valor > campo.padrao ? "+" : "−";
  const conta = campo.padrao === 0 || campo.unidade === "%" || (campo.passo === 1 && campo.padrao <= 10);
  if (conta) return `${sinal}${virgula(Math.abs(valor - campo.padrao))}${campo.unidade === "%" ? " pontos" : ""}`;
  return `${sinal}${Math.round(Math.abs(valor / campo.padrao - 1) * 100)}%`;
}

// Nos poderes e passivas, o número que o jogador vê: "Nível 1: 15 · nível 10: 30"
function porNivel({ de, ate, unidade, soma, min, max }, valor) {
  const conta = (base) => {
    if (!soma) return base * valor;
    return valor === 0 ? base : Math.min(Math.max(base + valor, min), max);
  };
  return `Nível 1: ${virgula(conta(de))}${unidade} · nível 10: ${virgula(conta(ate))}${unidade}`;
}

// Pinta o campo: posição do valor e do padrão na barra, cor pelo sentido e o texto que diz o mesmo sem depender da cor
function pintar(id) {
  const { linha, campo, estado, niveis } = entradas[id];
  const valor = ler(id);
  const fracao = (v) => Math.min(Math.max((v - campo.min) / (campo.max - campo.min), 0), 1);
  if (Number.isNaN(valor)) return;
  const lado = sentido(campo, valor);
  linha.dataset.sentido = lado;
  linha.style.setProperty("--valor", fracao(valor));
  linha.style.setProperty("--padrao", fracao(campo.padrao));
  estado.textContent = lado ? [distancia(campo, valor), SENTIDO[lado]].filter(Boolean).join(" · ") : "";
  if (niveis) niveis.textContent = porNivel(campo.niveis, valor);
}

// Um controle: liga/desliga, escolha em lista ou slider com número. "numero" guarda o valor nos três casos
function montarCampo(campo, grupo) {
  const linha = criar("div", `campo ${campo.tipo || ""}`);
  const rotulo = criar("label", "", campo.nome);
  const numero = criar(ESCOLHAS[campo.tipo] ? "select" : "input");
  const entrada = { numero, linha, campo, faixa: null, estado: criar("span", "estado"), niveis: campo.niveis ? criar("small", "niveis") : null };

  numero.id = `n-${campo.id}`;
  rotulo.htmlFor = numero.id;
  numero.setAttribute("aria-label", `${grupo.titulo}: ${campo.nome}`);
  if (campo.tipo === "liga") {
    numero.type = "checkbox";
    numero.addEventListener("change", () => { pintar(campo.id); mudou(); });
    linha.append(numero, rotulo);
  } else if (ESCOLHAS[campo.tipo]) {
    ESCOLHAS[campo.tipo].forEach((nome, i) => numero.append(new Option(nome, campo.min + i)));
    numero.addEventListener("change", () => { pintar(campo.id); mudou(); });
    linha.append(rotulo, numero);
  } else {
    const faixa = criar("input");
    for (const no of [faixa, numero]) {
      no.min = campo.min;
      no.max = campo.max;
      no.step = campo.passo;
    }
    faixa.type = "range";
    faixa.setAttribute("aria-label", `${grupo.titulo}: ${campo.nome}`);
    numero.type = "number";
    numero.inputMode = "decimal";
    entrada.faixa = faixa;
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
    const trilho = criar("div", "trilho");
    const marca = criar("span", "marca");
    marca.title = `Padrão: ${porExtenso(campo, campo.padrao)}`;
    trilho.append(criar("span", "fundo"), criar("span", "cheio"), marca, faixa);
    linha.append(rotulo, trilho, numero, criar("span", "unidade", campo.unidade), criar("small", "faixa", `Use de ${formatar(campo.min)} a ${formatar(campo.max)}`));
  }
  // Embaixo de todo campo: o valor padrão (clicar volta a ele) e o quanto o valor atual se afastou
  const pe = criar("div", "pe");
  const padrao = criar("button", "padrao", `Padrão: ${porExtenso(campo, campo.padrao)}`);
  padrao.type = "button";
  padrao.title = "Voltar só este campo ao padrão";
  padrao.setAttribute("aria-label", `${campo.nome}: voltar ao padrão, ${porExtenso(campo, campo.padrao)}`);
  padrao.addEventListener("click", () => voltarAoPadrao([campo]));
  pe.append(padrao, entrada.estado);
  linha.append(pe);
  if (entrada.niveis) linha.append(entrada.niveis);
  if (campo.dica) {
    const dica = criar("small", "dica", campo.dica);
    dica.id = `d-${campo.id}`;
    numero.setAttribute("aria-describedby", dica.id);
    linha.append(dica);
  }
  entradas[campo.id] = entrada;
  return linha;
}

// Um grupo sempre aberto (Geral, Ondas...) ou um cartão que abre ao clicar (Inimigos e Chefes)
function montarGrupo(grupo, cartao) {
  const caixa = criar(cartao ? "details" : "fieldset", cartao ? "cartao" : "");
  const contador = criar("span", "contador");
  const controles = grupo.campos.map((c) => montarCampo(c, grupo));
  const parte = { campos: grupo.campos, caixa, contador };

  if (cartao) {
    const topo = criar("summary");
    const imagem = criar("img");
    const textos = criar("span", "textos");
    const dentro = criar("div", "campos");

    imagem.src = grupo.imagem;
    imagem.alt = "";
    imagem.loading = "lazy";
    parte.nota = grupo.nota;
    parte.resumo = criar("small");
    parte.voltar = criar("button", "link voltar", `Voltar ${grupo.titulo} ao padrão`);
    parte.voltar.type = "button";
    parte.voltar.addEventListener("click", () => voltarAoPadrao(grupo.campos));
    textos.append(criar("strong", "", grupo.titulo), parte.resumo);
    topo.append(imagem, textos, contador);
    dentro.append(...controles, parte.voltar);
    caixa.append(topo, dentro);
  } else {
    const legenda = criar("legend", "", grupo.titulo);
    legenda.append(contador);
    caixa.append(legenda, ...controles);
  }
  partes.push(parte);
  return caixa;
}

// Um botão por configuração pronta: nome, quanto exige (1 a 3 pontos) e o que muda
function montarProntas() {
  const PESOS = ["", "leve", "média", "pesada"];
  $("prontas").append(...PRONTAS.map((p) => {
    const botao = criar("button", "pronta");
    const peso = criar("span", "peso", "●".repeat(p.peso) + "○".repeat(3 - p.peso));
    peso.setAttribute("role", "img");
    peso.setAttribute("aria-label", `dificuldade ${PESOS[p.peso]}`);
    peso.title = `Dificuldade ${PESOS[p.peso]}`;
    botao.type = "button";
    botao.dataset.preset = p.id;
    botao.dataset.peso = p.peso;
    botao.append(criar("strong", "", p.nome), peso, criar("small", "", p.texto));
    botao.addEventListener("click", () => aplicarPreset(p.id));
    return botao;
  }));
  $("caixa-prontas").open = matchMedia("(min-width: 700px)").matches; // No celular começa fechada, para os ajustes aparecerem logo
}

function montarControles() {
  for (const aba of ABAS) {
    const botao = criar("button", "", aba.nome);
    const painel = criar("div", "subpainel");
    const contador = criar("span", "contador");
    const topo = criar("div", "topo-aba");
    const voltar = criar("button", "link", `Voltar ${aba.nome} ao padrão`);
    const grade = criar("div", aba.cartoes ? "grade cartoes" : "grade");

    aba.campos = aba.grupos.flatMap((g) => g.campos);
    botao.type = "button";
    botao.id = `sub-${aba.id}`;
    botao.setAttribute("role", "tab");
    botao.setAttribute("aria-controls", `subpainel-${aba.id}`);
    botao.append(contador);
    botao.addEventListener("click", () => mostrarSub(aba.id));
    botao.addEventListener("keydown", (evento) => {
      const passo = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
      if (!passo) return;
      const outra = ABAS[(ABAS.indexOf(aba) + passo + ABAS.length) % ABAS.length];
      mostrarSub(outra.id);
      outra.botao.focus();
    });
    painel.id = `subpainel-${aba.id}`;
    painel.setAttribute("role", "tabpanel");
    painel.setAttribute("aria-labelledby", botao.id);
    voltar.type = "button";
    voltar.addEventListener("click", () => voltarAoPadrao(aba.campos));
    topo.append(criar("p", "", aba.texto), voltar);
    grade.append(...aba.grupos.map((g) => montarGrupo(g, aba.cartoes)));
    painel.append(topo, grade);
    $("subabas").append(botao);
    $("grupos").append(painel);
    Object.assign(aba, { botao, painel, contador, voltar });
  }
  mostrarSub(ABAS[0].id);
}

function mostrarSub(id) {
  for (const aba of ABAS) {
    aba.painel.hidden = aba.id !== id;
    aba.botao.setAttribute("aria-selected", String(aba.id === id));
    aba.botao.tabIndex = aba.id === id ? 0 : -1;
  }
}

// Só muda a tela; vale no jogo depois de Salvar
function voltarAoPadrao(campos) {
  for (const campo of campos) definir(campo.id, campo.padrao);
  mudou();
}

// O número de um campo; vazio vira NaN, que conta como mudança e como inválido
function ler(id) {
  const { numero, campo } = entradas[id];
  if (campo.tipo === "liga") return Number(numero.checked);
  const texto = numero.value.trim().replace(",", ".");
  return texto === "" ? NaN : Number(texto);
}

function definir(id, valor) {
  const { faixa, numero, campo } = entradas[id];
  const limitado = Math.min(Math.max(arredondar(valor, campo.tipo ? 1 : 0.01), campo.min), campo.max);
  if (campo.tipo === "liga") numero.checked = limitado === 1;
  else numero.value = formatar(limitado);
  if (faixa) faixa.value = limitado;
  validar(id);
}

// Confere a faixa de um campo; devolve se está valendo
function validar(id) {
  const { numero, linha, campo } = entradas[id];
  const valor = ler(id);
  const ok = valor >= campo.min && valor <= campo.max;
  linha.classList.toggle("invalido", !ok);
  numero.setAttribute("aria-invalid", String(!ok));
  pintar(id);
  return ok;
}

function valores() {
  const saida = {};
  for (const campo of CAMPOS) saida[campo.id] = ler(campo.id);
  return saida;
}

// Qual configuração pronta bate exatamente com os números; nenhuma = personalizado
function presetDos(numeros) {
  const pronta = PRONTAS.find(({ dados }) => CAMPOS.every((c) => !difere(numeros[c.id], dados[c.id] ?? c.padrao)));
  return pronta ? pronta.id : "personalizado";
}

function aplicarPreset(nome) {
  const pronta = PRONTAS.find((p) => p.id === nome);
  // Trocar a tela inteira apagaria números mexidos à mão que ainda não foram salvos
  if (salvo && !$("desfazer").hidden && presetDos(valores()) === "personalizado"
    && !confirm(`Trocar os números da tela por "${pronta.nome}"? As alterações não salvas se perdem.`)) return;
  preencher(pronta.dados);
  mudou();
  if (salvo) avisar($("salvar").disabled ? `"${pronta.nome}" já é a configuração salva.` : `"${pronta.nome}" está na tela. Falta salvar para valer no jogo.`);
}

function avisar(texto, erro) {
  $("msg-ajustes").textContent = texto;
  $("msg-ajustes").classList.toggle("erro", Boolean(erro));
}

// "vida 2×, desde o ato III": o cartão fechado diz o que tem de diferente
function resumir(campo) {
  if (campo.tipo === "ato") return `desde o ato ${ATOS[ler(campo.id) - 1]}`;
  return `${campo.nome.toLowerCase()} ${porExtenso(campo, ler(campo.id))}`;
}

// Atualiza os contadores, a etiqueta do preset e o botão Salvar a cada mudança
function mudou() {
  const numeros = valores();
  const diferentes = (outros) => CAMPOS.filter((c) => Number.isNaN(numeros[c.id]) || difere(numeros[c.id], outros(c)));
  const invalidos = CAMPOS.filter((c) => entradas[c.id].linha.classList.contains("invalido"));
  const preset = invalidos.length ? "personalizado" : presetDos(numeros);
  const naoSalvos = salvo ? diferentes((c) => salvo[c.id]).length : 0;
  const fora = new Set(diferentes((c) => c.padrao));

  for (const campo of CAMPOS) entradas[campo.id].linha.classList.toggle("mexido", fora.has(campo));
  for (const alvo of [...partes, ...ABAS]) {
    const mexidos = alvo.campos.filter((c) => fora.has(c));
    alvo.contador.textContent = mexidos.length || "";
    alvo.contador.title = mexidos.length ? contar(mexidos.length, "campo fora do padrão", "campos fora do padrão") : "";
    if (alvo.voltar) alvo.voltar.hidden = mexidos.length === 0;
    if (alvo.caixa) alvo.caixa.classList.toggle("mexido", mexidos.length > 0);
    if (alvo.resumo) alvo.resumo.textContent = mexidos.length ? mexidos.map(resumir).join(", ") : alvo.nota;
  }

  $("preset-atual").textContent = NOMES_DIFICULDADE[preset] || PRONTAS.find((p) => p.id === preset).nome;
  $("preset-atual").dataset.preset = preset;
  for (const botao of document.querySelectorAll("button[data-preset]")) {
    botao.setAttribute("aria-pressed", String(botao.dataset.preset === preset));
  }
  $("salvar").disabled = invalidos.length > 0 || !salvo || !naoSalvos; // Sem ler o banco, não salva por cima
  $("desfazer").hidden = !naoSalvos;
  $("guardar-perfil").disabled = invalidos.length > 0 || !salvo;

  if (invalidos.length) {
    const nomes = invalidos.map((c) => `${ABAS.find((a) => a.campos.includes(c)).nome}, ${c.nome.toLowerCase()}`);
    avisar(`Fora da faixa: ${nomes.join("; ")}.`, true);
  } else {
    avisar(naoSalvos ? contar(naoSalvos, "alteração não salva.", "alterações não salvas.") : "");
  }
}

// Põe na tela os números do banco ou de uma configuração guardada; o que falta fica no padrão
function preencher(dados) {
  for (const campo of CAMPOS) {
    const valor = Number(dados[campo.id]);
    definir(campo.id, dados[campo.id] !== undefined && Number.isFinite(valor) ? valor : campo.padrao);
  }
}

// Mostra o que veio do banco (ao entrar ou depois de salvar)
function receber(ajustes) {
  preencher(ajustes.dados || {});
  salvo = valores();
  const quando = ajustes.atualizado ? hora(ajustes.atualizado) : "";
  $("versao").textContent = ajustes.versao > 0
    ? `Versão ${ajustes.versao}${quando ? ` · alterada em ${quando}` : ""}`
    : "Versão 0 · ainda sem ajustes salvos (jogo no padrão)";
  mudou();
}

// O que vai para o banco: a dificuldade, os gerais e só os outros que saíram do padrão
function paraSalvar(numeros) {
  const preset = presetDos(numeros);
  const dados = { preset: NO_BANCO.has(preset) ? preset : "personalizado" };
  for (const c of CAMPOS) if (GERAIS.has(c.id) || difere(numeros[c.id], c.padrao)) dados[c.id] = numeros[c.id];
  return dados;
}

async function salvar() {
  const dados = paraSalvar(valores());
  $("salvar").disabled = true;
  avisar("Salvando...");
  try {
    const resposta = await chamar("salvar", { dados });
    // Um banco sem o SQL novo ignora os campos novos: avisa em vez de fingir que salvou
    const perdidos = Object.keys(dados).filter((id) => resposta.dados[id] === undefined).length;
    if (perdidos) {
      mudou();
      avisar(`O banco ainda não aceita ${contar(perdidos, "ajuste novo", "ajustes novos")}; os outros foram salvos. Rode o tools/nuvem/supabase.sql novo no Supabase.`, true);
      return;
    }
    // Sem a hora no banco, mostra a hora deste salvamento
    receber({ ...resposta, atualizado: resposta.atualizado || new Date().toISOString() });
    avisar("Salvo. Vale nas partidas em cerca de 1 minuto.");
  } catch (erro) {
    tratarErro(erro, $("msg-ajustes"));
    if (salvo) $("salvar").disabled = false;
  }
}


$("form-ajustes").addEventListener("submit", (evento) => {
  evento.preventDefault();
  if (!$("salvar").disabled) salvar();
});

$("desfazer").addEventListener("click", () => {
  for (const campo of CAMPOS) definir(campo.id, salvo[campo.id]);
  mudou();
  avisar("Mudanças desfeitas.");
});

$("normal").addEventListener("click", () => {
  if (!salvo || !confirm("Voltar TODOS os ajustes ao padrão do jogo e salvar agora? Isto inclui cada inimigo, chefe, poder, personagem e regra.")) return;
  voltarAoPadrao(CAMPOS);
  salvar();
});

// ---------- Configurações guardadas com nome ----------

function receberPerfis(lista, escolhido) {
  perfis = lista;
  $("perfil").replaceChildren(new Option(perfis.length ? "Escolha..." : "Nenhuma guardada", ""), ...perfis.map((p) => new Option(p.nome, p.nome)));
  $("perfil").value = perfis.some((p) => p.nome === escolhido) ? escolhido : "";
  $("perfil").disabled = perfis.length === 0;
  perfilMudou();
}

function perfilMudou() {
  const nenhum = $("perfil").value === "";
  $("usar-perfil").disabled = nenhum;
  $("apagar-perfil").disabled = nenhum;
}

async function pedirPerfis(operacao, extra, escolhido, pronto) {
  try {
    const { perfis: lista } = await chamar("perfis", { operacao, ...extra });
    receberPerfis(lista, escolhido);
    if (pronto) avisar(pronto);
  } catch (erro) {
    if (operacao === "listar" && erro.motivo === "funcao") return; // Banco sem o SQL novo: a lista fica vazia
    tratarErro(erro, $("msg-ajustes"));
  }
}

$("perfil").addEventListener("change", perfilMudou);
$("usar-perfil").addEventListener("click", () => {
  const perfil = perfis.find((p) => p.nome === $("perfil").value);
  if (!perfil) return;
  preencher(perfil.dados);
  mudou();
  avisar($("salvar").disabled ? `"${perfil.nome}" já é a configuração salva.` : `"${perfil.nome}" está na tela. Falta salvar para valer no jogo.`);
});

function fecharNome() {
  $("caixa-nome").hidden = true;
  $("guardar-perfil").focus();
}

function confirmarNome() {
  const nome = $("nome-perfil").value.trim();
  if (!nome) return $("nome-perfil").focus();
  const igual = perfis.find((p) => p.nome.toLowerCase() === nome.toLowerCase());
  if (igual && !confirm(`Já existe "${igual.nome}". Trocar pelos números da tela?`)) return;
  fecharNome();
  pedirPerfis("salvar", { nome, dados: paraSalvar(valores()) }, nome, `"${nome}" guardada. O jogo só muda quando ela for usada e salva.`);
}

$("guardar-perfil").addEventListener("click", () => {
  $("caixa-nome").hidden = false;
  $("nome-perfil").value = $("perfil").value;
  $("nome-perfil").focus();
  $("nome-perfil").select();
});
$("cancelar-nome").addEventListener("click", fecharNome);
$("confirmar-nome").addEventListener("click", confirmarNome);
$("nome-perfil").addEventListener("keydown", (evento) => {
  if (evento.key === "Enter") confirmarNome();
  if (evento.key === "Escape") fecharNome();
});
$("apagar-perfil").addEventListener("click", () => {
  const nome = $("perfil").value;
  if (nome && confirm(`Apagar a configuração "${nome}"? O jogo não muda.`)) pedirPerfis("apagar", { nome }, "", `"${nome}" apagada.`);
});

// Fechar a página com mudanças na tela pede confirmação
window.addEventListener("beforeunload", (evento) => {
  if (!$("tela-painel").hidden && !$("desfazer").hidden) evento.preventDefault();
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

// ---------- Rankings: um por evento, com o atual escolhido aqui ----------

let editandoRanking = null; // id do ranking com o nome em edição

function dia(iso) {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? "" : data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function avisoRankings(texto) {
  const tr = document.createElement("tr");
  const td = celula(texto, "aviso");
  td.colSpan = 6;
  tr.append(td);
  $("rankings").replaceChildren(tr);
}

function botaoRanking(texto, aoClicar, principal) {
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = principal ? "botao principal" : "botao";
  botao.textContent = texto;
  botao.addEventListener("click", aoClicar);
  return botao;
}

function linhaRanking(r) {
  const tr = document.createElement("tr");
  const nome = document.createElement("td");
  const acoes = document.createElement("td");
  nome.className = "nome";
  acoes.className = "acoes-ranking";
  if (r.atual) tr.className = "atual";

  if (editandoRanking === r.id) {
    const entrada = document.createElement("input");
    entrada.type = "text";
    entrada.maxLength = 40;
    entrada.value = String(r.nome ?? "");
    entrada.setAttribute("aria-label", `Novo nome para ${r.nome}`);
    const salvarNome = () => pedirRankings("renomear", { id: r.id, nome: entrada.value.trim() }, `Nome trocado para ${entrada.value.trim()}.`);
    entrada.addEventListener("keydown", (evento) => {
      if (evento.key === "Enter") salvarNome();
      if (evento.key === "Escape") { editandoRanking = null; carregarRankings(); }
    });
    nome.append(entrada);
    acoes.append(
      botaoRanking("Salvar", salvarNome, true),
      botaoRanking("Cancelar", () => { editandoRanking = null; carregarRankings(); }),
    );
    requestAnimationFrame(() => entrada.focus());
  } else {
    nome.textContent = String(r.nome ?? ""); // Nunca innerHTML
    if (r.atual) {
      const marca = document.createElement("span");
      marca.className = "etiqueta";
      marca.textContent = "Atual";
      nome.append(marca);
    } else {
      acoes.append(botaoRanking("Usar este", () => {
        if (!confirm(`Usar "${r.nome}" como ranking atual? O telão, o site e o jogo passam a mostrar só as partidas e os saves dele. Faça isso com ninguém jogando.`)) return;
        pedirRankings("usar", { id: r.id }, `"${r.nome}" agora é o ranking atual.`);
      }));
    }
    acoes.append(botaoRanking("Renomear", () => { editandoRanking = r.id; desenharRankings(); }));
  }

  tr.append(nome, celula(dia(r.criado_em)), celula(r.solo ?? 0, "num"), celula(r.duplas ?? 0, "num"), celula(r.saves ?? 0, "num"), acoes);
  return tr;
}

let listaRankings = [];
function desenharRankings() {
  if (listaRankings.length === 0) return avisoRankings("Nenhum ranking ainda.");
  $("rankings").replaceChildren(...listaRankings.map(linhaRanking));
}

async function pedirRankings(operacao, extra, sucesso) {
  const msg = $("msg-rankings");
  msg.classList.remove("erro");
  if (operacao !== "listar") msg.textContent = "Salvando...";
  try {
    const { rankings } = await chamar("rankings", { operacao, ...extra });
    listaRankings = rankings;
    editandoRanking = null;
    desenharRankings();
    msg.textContent = sucesso || "";
    return true;
  } catch (erro) {
    if (operacao === "listar") avisoRankings("");
    tratarErro(erro, operacao === "listar" ? $("rankings").querySelector("td") : msg);
    return false;
  }
}

function carregarRankings() {
  editandoRanking = null;
  if (listaRankings.length === 0) avisoRankings("Carregando...");
  else desenharRankings();
  pedirRankings("listar");
}

$("form-ranking").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const nome = $("ranking-nome").value.trim();
  const usar = $("ranking-usar").checked;
  if (nome.length === 0) {
    $("msg-rankings").textContent = textoDoErro({ motivo: "nome_ranking", extra: {} });
    $("msg-rankings").classList.add("erro");
    return $("ranking-nome").focus();
  }
  if (usar && !confirm(`Criar "${nome}" e usar como ranking atual? O telão, o site e o jogo começam vazios nele. Faça isso com ninguém jogando.`)) return;
  $("ranking-criar").disabled = true;
  const ok = await pedirRankings("criar", { nome, usar }, usar ? `"${nome}" criado e já é o ranking atual.` : `"${nome}" criado. O atual continua o mesmo.`);
  $("ranking-criar").disabled = false;
  if (ok) $("ranking-nome").value = "";
});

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

montarProntas();
montarControles();
preencher({});
mudou();
mostrarSecao("ajustes");

// Com a senha já guardada nesta aba (recarregou a página), entra direto
if (sessionStorage.getItem(CHAVE_SESSAO)) {
  mostrarTela(true);
  chamar("ler").then((ajustes) => { receber(ajustes); pedirPerfis("listar"); }).catch((erro) => tratarErro(erro, $("msg-ajustes")));
} else {
  mostrarTela(false);
}
