// Os campos que a página /admin ajusta, separados por aba. Nomes, faixas e padrões são os mesmos do jogo
// (code/src/survival/sv_ajustes.c) e do banco (iara_ajustes_faixas). O server.js local usa esta mesma lista.
const ATOS = ["I", "II", "III", "IV", "V"];
const campo = (id, nome, min, max, passo, padrao = 1, extra = {}) => ({ id, nome, min, max, passo, padrao, unidade: "×", ...extra });
const chave = (id, nome, padrao = 1) => campo(id, nome, 0, 1, 1, padrao, { tipo: "liga" });
const numero = (id, nome, min, max, passo, padrao, unidade = "", extra = {}) => campo(id, nome, min, max, passo, padrao, { unidade, ...extra });

const INIMIGOS = [
  ["chamado", "Chamado", 1], ["notificacao", "Notificação", 2], ["esvaziado", "Esvaziado", 1], ["dado", "Dado Enviesado", 2],
  ["alucinacao", "Alucinação", 2], ["autoresposta", "Auto-Resposta", 3], ["cracha", "Crachá Fantasma", 3], ["afogado", "Afogado", 4],
  ["auditor", "Auditor", 4], ["eco", "Eco da Iara", 5], ["mini", "Auto-Resposta menor", 3],
];
const CHEFES = [
  ["impressora", "A Impressora", "ato I"], ["modelo", "O Modelo", "ato II"], ["diego", "Diego", "ato III"], ["rene", "Renê", "ato IV"], ["iara", "IARA", "ato V"],
];

// O que só um inimigo tem
const ESPECIAIS = {
  chamado: [numero("chamado_forte", "Chance da versão forte", 0, 100, 5, 25, "%")],
  afogado: [
    numero("afogado_intervalo", "Intervalo do cuspe", 1, 20, 0.5, 4.5, "s"), numero("afogado_tiro_dano", "Dano do cuspe", 0, 50, 1, 6),
    numero("afogado_tiro", "Velocidade do cuspe", 30, 400, 5, 105), numero("afogado_alcance", "Alcance do cuspe", 50, 700, 10, 280, "px"),
  ],
  auditor: [numero("auditor_bonus", "XP a mais que devolve", 0, 300, 5, 50, "%")],
  eco: [
    numero("eco_aviso", "Aviso antes do puxão", 0.2, 5, 0.1, 1, "s"), numero("eco_puxao", "Distância do puxão", 0, 400, 10, 120, "px"),
    numero("eco_recarga", "Espera entre puxões", 0, 60, 1, 6, "s"), numero("eco_alcance", "Alcance do puxão", 50, 700, 10, 300, "px"),
  ],
};

const cartaoInimigo = ([slug, nome, ato]) => ({
  titulo: nome,
  imagem: `/assets/inimigos/en_${slug === "mini" ? "autorespostaMini" : slug}.png`,
  nota: slug === "mini" ? "nasce da Auto-Resposta" : `desde o ato ${ATOS[ato - 1]}`,
  campos: [
    campo(`en_${slug}_vida`, "Vida", 0.1, 10, 0.05),
    campo(`en_${slug}_dano`, "Dano", 0, 10, 0.05),
    campo(`en_${slug}_velocidade`, "Velocidade", 0.25, 3, 0.05),
    campo(`en_${slug}_quantidade`, "Quantidade", 0, 5, 0.05, 1, { dica: "Quantos nascem. 0 tira este inimigo do jogo." }),
    campo(`en_${slug}_maximo`, "Máximo vivos", 0, 660, 5, 660, { unidade: "", dica: "Ao mesmo tempo. 660 é sem limite próprio." }),
    campo(`en_${slug}_xp`, "XP que dá", 0, 10, 0.05),
    campo(`en_${slug}_ato`, "Aparece a partir do ato", 1, 5, 1, ato, { tipo: "ato" }),
    ...(ESPECIAIS[slug] || []),
  ],
});

const CAMPOS_PROPRIOS = {
  rene: [campo("rene_troca", "Troca de lugar das cores", 3, 60, 1, 10, { unidade: "s", dica: "Na Prova Final. Maior é mais lento." }),
    numero("rene_segurar", "Tempo em cada casa certa", 0.2, 5, 0.1, 1, "s"),
    numero("rene_decisao", "Dano da Decisão Final", 0, 60, 1, 20, "%", { dica: "Da vida máxima do jogador." })],
  iara: [
    campo("iara_terminal", "Volta do terminal", 4, 90, 1, 20, { unidade: "s", dica: "Tempo para um terminal desligado religar." }),
    campo("iara_mare", "Velocidade da maré", 0, 3, 0.05),
    numero("iara_mare_queda", "Maré que desce por terminal", 0, 100, 5, 25, "%"),
    numero("iara_agua", "Dano da água", 0, 20, 0.5, 2, "%"),
    numero("iara_fase2", "Fase 2 abaixo de", 1, 99, 1, 66, "%", { dica: "Da vida da IARA. Deixe maior que o da fase 3." }),
    numero("iara_fase3", "Fase 3 abaixo de", 1, 99, 1, 33, "%"),
    numero("iara_janela", "Vida que perde por janela", 5, 100, 5, 20, "%", { dica: "O máximo em cada janela." }),
    numero("iara_janela_dupla", "Na janela dos dois terminais", 5, 100, 5, 30, "%"),
    numero("iara_falso_cura", "Cura do terminal falso", 0, 50, 1, 10, "%"),
    campo("iara_copias", "Dano das cópias", 0, 2, 0.05, 0.5),
  ],
};
const cartaoChefe = ([slug, nome, nota]) => ({
  titulo: nome,
  imagem: `/assets/inimigos/bo_${slug}.png`,
  nota,
  campos: [
    campo(`ch_${slug}_vida`, "Vida", 0.1, 10, 0.05),
    campo(`ch_${slug}_dano`, "Dano", 0, 5, 0.05, 1, { dica: "O teto por golpe fica em Geral (padrão: 30% da vida inicial)." }),
    campo(`ch_${slug}_velocidade`, slug === "rene" ? "Velocidade (só na fúria)" : "Velocidade", 0, 3, 0.05),
    campo(`ch_${slug}_recarga`, "Intervalo entre ataques", 0.25, 5, 0.05, 1, { dica: "Maior é mais lento." }),
    campo(`ch_${slug}_furia`, "Entra em fúria após", 10, 600, 5, 120, { unidade: "s" }),
    campo(`ch_${slug}_janela_dano`, "Dano recebido na janela", 0.25, 5, 0.05),
    campo(`ch_${slug}_janela_duracao`, "Duração da janela", 0.25, 5, 0.05),
    campo(`ch_${slug}_janela_recarga`, "Recarga da janela", 0, 5, 0.05),
    campo(`ch_${slug}_fora`, "Dano recebido fora da janela", 0, 4, 0.05, 1, { dica: "No padrão entra 25% do dano; em 4× entra tudo." }),
    ...(CAMPOS_PROPRIOS[slug] || []),
  ],
});

// Poderes: [id, nome, quantidade, área, efeito próprio, mira no chefe (px), níveis 1 e 10 de cada um]
// "soma": o ajuste soma em vez de multiplicar. Os números dos níveis são os de weapon_defs (code/src/survival/sv_game.c)
const PODERES = [
  ["grampeador", "Grampeador", { dano: [10, 20], recarga: [0.56, 0.36], quantidade: ["Projéteis", 1, 3], extra: ["Inimigos que atravessa", 1, 3, "soma"], chefe: 260 }],
  ["aviso", "Aviso Prévio", { dano: [18, 34], recarga: [2, 1.45], quantidade: ["Aviões", 1, 3], area: ["Raio do carimbo", 36, 58], extra: ["Alcance", 480, 640], chefe: 300 }],
  ["caneca", "Caneca Arremessada", { dano: [20, 36], recarga: [2.2, 1.6], quantidade: ["Canecas", 1, 3], area: ["Raio", 40, 58], chefe: 260 }],
  ["postits", "Post-its Orbitais", { dano: [6, 12], recarga: [0.5, 0.35], area: ["Raio", 48, 67] }],
  ["naoperturbe", "Não Perturbe", { dano: [4, 10], recarga: [0.55, 0.4], area: ["Raio", 64, 96] }],
  ["deploy", "Deploy em Produção", { dano: [28, 48], recarga: [2.6, 1.8], quantidade: ["Raios", 1, 3], area: ["Raio", 38, 50], chefe: 300 }],
  ["nota", "Nota Fiscal", { dano: [11, 21], recarga: [2.6, 1.8], quantidade: ["Notas", 1, 3], area: ["Alcance", 210, 290], chefe: 300 }],
  ["modus", "Modus Ponens", { dano: [14, 24], recarga: [1.8, 1.3], quantidade: ["Saltos", 3, 5], area: ["Alcance do salto", 170, 220], chefe: 0 }],
  ["tabela", "Tabela-Verdade", { dano: [10, 35], recarga: [0.6, 0.45], area: ["Lado do tabuleiro", 3, 7] }],
  ["colega", "Colega de Plantão", { dano: [15, 29.5], recarga: [0.75, 0.5], quantidade: ["Colegas", 1, 3], area: ["Alcance", 28, 38], extra: ["Cura da enfermeira", 2, 4] }],
  ["novaconversa", "Nova Conversa", { dano: [8, 18], recarga: [15, 10], area: ["Raio", 240, 330] }],
  ["prompt", "Prompt da IARA", { dano: [60, 115], recarga: [3, 2], quantidade: ["Comandos", 1, 2], area: ["Raio da onda", 72, 98] }],
  ["vera", "Vera Fischer", { dano: [22, 50], recarga: [2.6, 1.9], quantidade: ["Ondas", 1, 2], area: ["Raio", 84, 108], extra: ["Imunidade", 0.6, 1.3] }],
  ["fibra", "Fibra Óptica", { dano: [34, 70], recarga: [2.9, 2], area: ["Comprimento", 300, 380], extra: ["Largura", 14, 22], chefe: 320 }],
  ["calor", "Mapa de Calor", { dano: [6, 12], recarga: [3.4, 2.4], quantidade: ["Mapas", 1, 3], area: ["Raio", 58, 82], extra: ["Duração", 3, 4.6], chefe: 300 }],
  ["negacao", "Negação", { dano: [14, 26], recarga: [3, 2.2], quantidade: ["Negações", 1, 2], area: ["Raio", 58, 82], extra: ["Confusão", 1.6, 2.8], chefe: 260 }],
  ["recursao", "Recursão", { dano: [11, 18], recarga: [1.7, 1.2], quantidade: ["Chamadas", 1, 2], area: ["Alcance", 300, 360], extra: ["Profundidade", 2, 4, "soma"], chefe: 240 }],
  ["elastico", "Elástico", { dano: [7, 15], recarga: [1.2, 0.8], quantidade: ["Ricochetes", 2, 6], area: ["Alcance do salto", 220, 220], chefe: 0 }],
];
const cartaoPoder = ([slug, nome, tem]) => {
  const id = (c) => `hab_${slug}_${c}`;
  const niveis = (lista, unidade = "", soma = false) => ({ niveis: { de: lista[0], ate: lista[1], unidade, soma } });
  const campos = [
    campo(id("dano"), "Dano", 0, 10, 0.05, 1, niveis(tem.dano)),
    campo(id("recarga"), "Intervalo entre usos", 0.2, 5, 0.05, 1, niveis(tem.recarga, " s")),
  ];
  if (tem.quantidade) campos.push(numero(id("quantidade"), `${tem.quantidade[0]} a mais`, -2, 5, 1, 0, "", { niveis: { de: tem.quantidade[1], ate: tem.quantidade[2], unidade: "", soma: true, min: 1, max: 8 } }));
  if (tem.area) campos.push(campo(id("area"), tem.area[0], 0.25, 4, 0.05, 1, slug === "tabela" ? { dica: "De 3 a 9 casas de lado, sempre ímpar." } : niveis(tem.area.slice(1), " px")));
  if (tem.extra && tem.extra[3]) campos.push(numero(id("extra"), `${tem.extra[0]} a mais`, -2, 5, 1, 0, "", { niveis: { de: tem.extra[1], ate: tem.extra[2], unidade: "", soma: true, min: 1, max: slug === "recursao" ? 5 : 8 } }));
  else if (tem.extra) campos.push(campo(id("extra"), tem.extra[0], 0, 5, 0.05, 1, niveis(tem.extra.slice(1), { Alcance: " px", Largura: " px", "Cura da enfermeira": " de vida" }[tem.extra[0]] || " s")));
  if (tem.chefe !== undefined) campos.push(numero(id("chefe"), "Mira primeiro no chefe a até", 0, 600, 10, tem.chefe, "px", { dica: "Mesmo com inimigos mais perto. 0 desliga." }));
  campos.push(campo(id("chance"), "Chance de vir como carta", 0, 10, 0.1, 1, { dica: "0 tira este poder das cartas." }));
  return { titulo: nome, imagem: `/assets/habilidades/${slug}.png`, nota: `dano ${tem.dano.map((v) => String(v).replace(".", ",")).join(" a ")}`, campos };
};

// Passivas: [id, nome, o que faz, quanto soma por nível, unidade]
const PASSIVAS = [
  ["cafe", "Café", "recarga mais rápida", 3, "%"], ["manual", "Manual", "área dos poderes", 4, "%"], ["colinha", "Colinha", "XP ganho", 5, "%"],
  ["ergonomia", "Ergonomia", "velocidade", 3, "%"], ["cracha", "Crachá", "dano recebido a menos", 2, "%"], ["saude", "Plano de Saúde", "vida máxima", 6, ""],
  ["network", "Network", "alcance de coleta", 10, "%"], ["horaextra", "Hora Extra", "duração dos poderes", 5, "%"], ["regen", "Marmita Térmica", "vida por segundo", 0.2, ""],
  ["sorte", "Sorte de Principiante", "chance de Banco de Horas", 1, "%"], ["espinhos", "Espinhos Corporativos", "dano a quem encosta", 4, ""],
  ["foco", "Foco", "dano", 3, "%"], ["lanterna", "Lanterna do Celular", "luz maior no escuro"],
];
const cartaoPassiva = ([slug, nome, nota, passo, unidade]) => ({
  titulo: nome, imagem: `/assets/passivas/${slug}.png`, nota,
  campos: [
    ...(passo ? [campo(`pas_${slug}_efeito`, "Efeito de cada nível", 0, 10, 0.05, 1, { niveis: { de: passo, ate: passo * 10, unidade } })] : []),
    campo(`pas_${slug}_chance`, "Chance de vir como carta", 0, 10, 0.1, 1, { dica: "0 tira esta passiva das cartas." }),
  ],
});

// Personagens: o valor do próprio atributo. Só está escrito o que sai do comum (a ficha é a de sv_rules.c)
const PERSONAGENS = [
  ["estagiario", "Estagiário", { xp: 1.1, poder: 0 }], ["laura", "Laura", { vida: 90, critico: 15, poder: 3 }],
  ["anderson", "Anderson", { vida: 160, armadura: 8, velocidade: 0.95, poder: 12 }], ["julio", "Julio", { vida: 90, velocidade: 1.18, andando: 12, poder: 5 }],
  ["nicollas", "Nicollas", { vida: 90, recarga: 0.88, cura: 4, cura_cada: 20, poder: 9 }], ["vasco", "Vasco", { coleta: 1.8, xp: 1.15, colegas: 1, poder: 4 }],
  ["zito", "Zito", { moedas: 1.25, sorte: 4, poder: 6 }], ["jv", "JV", { dano: 1.05, ctrlz: 1, poder: 7 }],
  ["lucas", "Prof. Lucas", { vida: 90, recarga: 0.9, xp: 1.1, poder: 11 }], ["baudel", "Prof. Baudel", { area: 1.1, dispara: 8, poder: 14 }],
  ["guilherme", "Prof. Guilherme", { vida: 120, armadura: 4, poder: 15 }], ["danilo", "Prof. Danilo", { anula: 20, poder: 16 }],
];
const cartaoPersonagem = ([slug, nome, ficha], i) => {
  const de = (c, comum) => ficha[c] ?? comum;
  const n = (c, rotulo, min, max, passo, comum, unidade = "", extra = {}) => numero(`pe_${slug}_${c}`, rotulo, min, max, passo, de(c, comum), unidade, extra);
  return {
    titulo: nome, imagem: `/assets/personagens/${i}.png`, nota: `${de("vida", 100)} de vida, começa com ${PODERES[ficha.poder][1]}`,
    campos: [
      n("poder", "Poder inicial", 0, 17, 1, 0, "", { tipo: "poder", dica: "Vale na próxima partida." }),
      n("vida", "Vida máxima", 10, 1000, 5, 100), n("armadura", "Armadura", 0, 90, 1, 0, "%"), n("regen", "Vida por segundo", 0, 10, 0.1, 0),
      n("velocidade", "Velocidade", 0.25, 3, 0.01, 1, "×"), n("dano", "Dano", 0.1, 10, 0.01, 1, "×"), n("critico", "Chance de crítico", 0, 100, 1, 0, "%"),
      n("recarga", "Intervalo entre disparos", 0.2, 3, 0.01, 1, "×"), n("andando", "Recarga a mais andando", 0, 200, 1, 0, "%"),
      n("area", "Área dos poderes", 0.25, 4, 0.01, 1, "×"), n("duracao", "Duração dos poderes", 0.25, 4, 0.01, 1, "×"), n("coleta", "Alcance de coleta", 0.25, 5, 0.01, 1, "×"),
      n("xp", "XP ganho", 0.1, 10, 0.01, 1, "×"), n("moedas", "Moedas da partida", 0.1, 10, 0.01, 1, "×"), n("sorte", "Chance de moeda a mais", 0, 100, 1, 0, "%"),
      n("cura", "Cura por abates", 0, 50, 1, 0, "", { dica: "Precisa do campo seguinte acima de 0." }), n("cura_cada", "Abates para curar", 0, 200, 1, 0),
      n("colegas", "Colegas a mais", 0, 3, 1, 0), n("anula", "Anula um golpe a cada", 0, 120, 1, 0, "s", { dica: "0 desliga." }),
      n("dispara", "Contra-ataque a cada", 0, 120, 1, 0, "s", { dica: "0 desliga." }),
      chave(`pe_${slug}_ctrlz`, "Começa com Ctrl+Z", de("ctrlz", 0)),
    ],
  };
};

const ABAS = [
  { id: "partida", nome: "Partida", texto: "As regras de uma partida: ritmo, níveis, cartas e vagas.", grupos: [
    { titulo: "Ritmo", campos: [campo("jogo_ritmo", "Velocidade do jogo todo", 0.5, 2, 0.05, 1, { dica: "Multiplica junto com o x1, x2 e x3 do jogador." })] },
    { titulo: "Níveis", campos: [
      numero("nivel_inicial", "Nível inicial", 1, 30, 1, 1, "", { dica: "Cada nível pulado vira uma carta na abertura." }),
      campo("nivel_xp", "XP para subir de nível", 0.1, 5, 0.05), numero("nivel_cartas", "Cartas por nível", 1, 3, 1, 3),
      numero("nivel_garantia", "Níveis com poder garantido", 0, 30, 1, 5, "", { dica: "No começo, uma das cartas é sempre de poder." }),
    ] },
    { titulo: "Vagas e tetos", campos: [
      numero("vagas_poderes", "Vagas de poderes", 1, 5, 1, 5), numero("vagas_passivas", "Vagas de passivas", 0, 5, 1, 5),
      numero("max_poder", "Nível máximo dos poderes", 1, 10, 1, 10), numero("max_passiva", "Nível máximo das passivas", 1, 10, 1, 10),
    ] },
    { titulo: "Ctrl+Z", campos: [chave("ctrlz_todos", "Todos começam com um Ctrl+Z", 0), numero("ctrlz_vida", "Vida ao voltar", 10, 100, 5, 50, "%")] },
    { titulo: "Casas V e F", campos: [numero("verdade_dano", "Dano da casa F", 0, 30, 0.5, 3, "%", { dica: "Da vida máxima, no evento Tabela-Verdade." }), numero("verdade_troca", "Tempo até trocarem", 1, 10, 0.5, 2, "s")] },
  ] },
  { id: "geral", nome: "Geral", texto: "Vale para todos de uma vez. Multiplica junto com o ajuste individual de cada inimigo e de cada chefe.", grupos: [
    { titulo: "Todos os inimigos", campos: [
      campo("inimigo_vida", "Vida", 0.25, 3, 0.05), campo("inimigo_dano", "Dano", 0.25, 3, 0.05),
      campo("inimigo_quantidade", "Quantidade", 0.25, 3, 0.05), campo("inimigo_velocidade", "Velocidade", 0.5, 2, 0.05),
    ] },
    { titulo: "Todos os chefes", campos: [
      campo("chefe_vida", "Vida", 0.25, 3, 0.05), campo("janela_dano", "Dano na janela", 0.5, 3, 0.05),
      campo("janela_segundos", "Duração da janela", 2, 15, 1, 5, { unidade: "s" }), campo("janela_recarga", "Recarga da janela", 0, 60, 1, 20, { unidade: "s" }),
    ] },
    { titulo: "Golpes e fúria dos chefes", campos: [
      numero("chefe_teto", "Teto de dano por golpe", 5, 100, 5, 30, "%", { dica: "Da vida inicial do jogador." }),
      campo("furia_recarga", "Fúria: intervalo dos golpes", 0.2, 1, 0.05, 0.7), campo("furia_area", "Fúria: área dos golpes", 1, 3, 0.05, 1.3), campo("furia_velocidade", "Fúria: velocidade", 1, 3, 0.05, 1.25),
    ] },
    { titulo: "Hora Extra", campos: [
      campo("extra_forca", "Força somada a cada volta", 0, 2, 0.05, 0.5, { dica: "0,5 soma 50% de vida a cada cinco atos." }),
      numero("chefe_combo", "Golpes a mais em sequência", 0, 5, 1, 2, "", { dica: "O máximo que os chefes emendam." }),
    ] },
  ] },
  { id: "inimigos", nome: "Inimigos", cartoes: true, texto: "Abra um inimigo para ajustar só ele.", grupos: INIMIGOS.map(cartaoInimigo) },
  { id: "chefes", nome: "Chefes", cartoes: true, texto: "Abra um chefe para ajustar só ele.", grupos: CHEFES.map(cartaoChefe) },
  { id: "ondas", nome: "Ondas", texto: "Quantos inimigos cabem na tela, quanto dura cada ato e quais eventos acontecem.", grupos: [
    { titulo: "Máximo de inimigos vivos", campos: [
      campo("max_total", "Na tela, somando tudo", 10, 660, 10, 660, { unidade: "", dica: "660 é o máximo que o jogo aguenta." }),
      ...[60, 130, 140, 150, 160].map((padrao, i) => campo(`max_ato${i + 1}`, `Das ondas do ato ${ATOS[i]}`, 5, 640, 5, padrao, { unidade: "" })),
    ] },
    { titulo: "Tempo até o chefe", campos: [150, 120, 120, 120, 120].map((padrao, i) => campo(`duracao_ato${i + 1}`, `Ato ${ATOS[i]}`, 30, 600, 5, padrao, { unidade: "s" })) },
    { titulo: "Ritmo", campos: [
      campo("onda_ritmo", "Velocidade dos nascimentos", 0.25, 3, 0.05),
      campo("onda_chefe", "Nascimentos durante o chefe", 0, 2, 0.05, 0.25, { dica: "0 deixa só o chefe na arena." }),
      numero("calmaria", "Calmaria antes da IARA", 0, 90, 1, 24, "s"),
    ] },
    { titulo: "Eventos", campos: [
      numero("eventos_ato", "Eventos por ato", 0, 2, 1, 2), campo("evento_fluxo", "Nascimentos durante o evento", 0, 1, 0.05, 0.5),
      chave("evento_caixa", "Caixa de entrada cheia"), chave("evento_parede", "Parede de Dados"), chave("evento_alucinacoes", "Bando de Alucinações"),
      chave("evento_crachas", "Invasão de Crachás"), chave("evento_resposta", "Resposta em massa"), chave("evento_mare", "Maré"), chave("evento_tabela", "Tabela-Verdade"),
    ] },
  ] },
  { id: "poderes", nome: "Poderes", cartoes: true, texto: "Abra um poder para mudar só ele. Abaixo de cada campo aparece o valor no nível 1 e no nível 10.", grupos: PODERES.map(cartaoPoder) },
  { id: "passivas", nome: "Passivas", cartoes: true, texto: "Quanto cada nível vale e a chance de a carta aparecer.", grupos: PASSIVAS.map(cartaoPassiva) },
  { id: "personagens", nome: "Personagens", cartoes: true, texto: "Os atributos de cada personagem. Os ajustes da aba Jogador entram por cima, para todos.", grupos: PERSONAGENS.map(cartaoPersonagem) },
  { id: "jogador", nome: "Jogador", texto: "Vale para todos os personagens, no solo e na dupla.", grupos: [
    { titulo: "Atributos", campos: [
      campo("jogador_vida", "Vida máxima", 0.5, 3, 0.05), campo("jogador_dano", "Dano", 0.25, 3, 0.05), campo("jogador_velocidade", "Velocidade", 0.5, 2, 0.05),
    ] },
    { titulo: "Todos os poderes", campos: [
      campo("jogador_recarga", "Intervalo entre disparos", 0.2, 3, 0.05), campo("jogador_area", "Área", 0.25, 4, 0.05), campo("jogador_duracao", "Duração", 0.25, 4, 0.05),
      numero("hab_quantidade", "Projéteis a mais", -2, 5, 1, 0, "", { dica: "Em todo poder que solta mais de um. O máximo é 8 de uma vez." }),
      numero("jogador_critico", "Chance de crítico a mais", 0, 100, 1, 0, "%"), campo("critico_dano", "Dano do crítico", 1, 10, 0.1, 2),
    ] },
    { titulo: "Defesa", campos: [
      numero("jogador_armadura", "Armadura a mais", 0, 90, 1, 0, "%"), numero("armadura_teto", "Teto da armadura", 0, 90, 1, 50, "%"),
      numero("cura_teto", "Teto da cura contínua", 0, 20, 0.5, 2, "%", { dica: "Da vida máxima, por segundo." }), numero("invulneravel", "Invencível depois de um golpe", 0.05, 3, 0.05, 0.45, "s"),
    ] },
    { titulo: "Ajuda", campos: [
      campo("jogador_regen", "Vida recuperada por segundo", 0, 5, 0.1, 0, { unidade: "" }), campo("jogador_coleta", "Alcance de coleta", 0.5, 5, 0.05),
    ] },
  ] },
  { id: "recompensas", nome: "Recompensas", texto: "O que os inimigos e os chefes deixam para o jogador.", grupos: [
    { titulo: "Experiência", campos: [campo("xp", "XP ganho", 0.25, 3, 0.05), numero("xp_chip", "Chance de os inimigos fracos soltarem XP", 0, 100, 5, 75, "%")] },
    { titulo: "Marmita", campos: [campo("chance_cura", "Chance de cair", 0, 5, 0.05), campo("marmita_cura", "Quanto cura", 0.25, 4, 0.05),
      numero("marmita_vida", "Carta de Marmita com a vida abaixo de", 0, 100, 5, 50, "%"), numero("marmita_carta", "Cura da carta", 0, 100, 5, 20, "%")] },
    { titulo: "Banco de Horas", campos: [campo("chance_moeda", "Chance de cair", 0, 5, 0.05), campo("moedas_chefe", "Moedas por chefe", 0, 5, 0.05),
      numero("moedas_carta", "Moedas da carta", 0, 500, 5, 15), numero("moedas_vitoria", "Moedas da vitória", 0, 5000, 50, 300), campo("moedas_total", "Total da partida", 0, 10, 0.05)] },
  ] },
  { id: "dupla", nome: "Dupla", texto: "Só vale nas partidas de dois jogadores.", grupos: [
    { titulo: "Inimigos na dupla", campos: [
      campo("dupla_inimigos", "Quantidade", 0.5, 3, 0.05, 1.6), campo("dupla_inimigo_vida", "Vida dos inimigos", 0.5, 5, 0.05, 1.25), campo("dupla_chefe_vida", "Vida dos chefes", 0.5, 5, 0.05, 1.6),
    ] },
    { titulo: "Quem cai", campos: [
      numero("dupla_espera", "Volta sozinho em", 5, 120, 1, 30, "s"), numero("dupla_levantar", "Tempo para o outro levantar", 0.5, 15, 0.5, 3, "s"), numero("dupla_vida", "Vida ao levantar", 5, 100, 5, 20, "%"),
    ] },
    { titulo: "Experiência", campos: [campo("dupla_xp", "XP de cada um", 0.1, 3, 0.05, 0.5)] },
  ] },
];

// O que aumentar cada campo faz com o jogador: 1 deixa mais fácil (verde), -1 mais difícil (vermelho), 0 só muda o estilo (azul)
const AUMENTAR_AJUDA = new RegExp(`^(${[
  "en_.*_(xp|ato)", "ch_.*_(recarga|furia|janela_dano|janela_duracao|fora)", "hab_.*_(dano|quantidade|area|extra)", "hab_quantidade", "pas_.*_efeito",
  "pe_.*_(vida|armadura|regen|velocidade|dano|critico|andando|area|duracao|coleta|xp|moedas|sorte|cura|colegas|ctrlz)",
  "jogador_(vida|dano|velocidade|area|duracao|critico|armadura|regen|coleta)", "critico_dano", "armadura_teto", "cura_teto", "invulneravel", "ctrlz_(todos|vida)",
  "nivel_(inicial|cartas|garantia)", "vagas_.*", "max_(poder|passiva)", "xp", "xp_chip", "chance_(cura|moeda)", "marmita_.*", "moedas_.*", "janela_(dano|segundos)", "calmaria", "verdade_troca",
  "dupla_(xp|vida)", "furia_recarga", "rene_troca", "iara_(terminal|mare_queda|janela|janela_dupla)", "afogado_intervalo", "eco_(aviso|recarga)", "auditor_bonus",
].join("|")})$`);
const AUMENTAR_PIORA = new RegExp(`^(${[
  "en_.*_(vida|dano|velocidade|quantidade|maximo)", "ch_.*_(vida|dano|velocidade|janela_recarga)", "hab_.*_recarga", "pe_.*_(recarga|cura_cada|anula|dispara)",
  "inimigo_.*", "chefe_.*", "janela_recarga", "jogador_recarga", "jogo_ritmo", "nivel_xp", "max_(total|ato.)", "onda_.*", "extra_forca", "evento_.*", "eventos_ato", "verdade_dano",
  "dupla_(inimigos|inimigo_vida|chefe_vida|espera|levantar)", "furia_(area|velocidade)", "rene_(segurar|decisao)", "iara_(mare|falso_cura|agua|copias)", "chamado_forte", "afogado_(tiro|tiro_dano|alcance)", "eco_(puxao|alcance)",
].join("|")})$`);
for (const c of ABAS.flatMap((a) => a.grupos.flatMap((g) => g.campos))) {
  c.ajuda = AUMENTAR_AJUDA.test(c.id) ? 1 : AUMENTAR_PIORA.test(c.id) ? -1 : 0;
  c.zeroDesliga = /^pe_.*_(cura_cada|anula|dispara)$/.test(c.id); // "A cada N": 0 é nunca, e menor é mais vezes
}

if (typeof module !== "undefined") module.exports = { ABAS, PODERES };
