// Os campos que a página /admin ajusta, separados por aba. Nomes, faixas e padrões são os mesmos do jogo
// (code/src/survival/sv_ajustes.c) e do banco (iara_ajustes_faixas). O server.js local usa esta mesma lista.
const ATOS = ["I", "II", "III", "IV", "V"];
const campo = (id, nome, min, max, passo, padrao = 1, extra = {}) => ({ id, nome, min, max, passo, padrao, unidade: "×", ...extra });
const chave = (id, nome) => campo(id, nome, 0, 1, 1, 1, { tipo: "liga" });

const INIMIGOS = [
  ["chamado", "Chamado", 1], ["notificacao", "Notificação", 2], ["esvaziado", "Esvaziado", 1], ["dado", "Dado Enviesado", 2],
  ["alucinacao", "Alucinação", 2], ["autoresposta", "Auto-Resposta", 3], ["cracha", "Crachá Fantasma", 3], ["afogado", "Afogado", 4],
  ["auditor", "Auditor", 4], ["eco", "Eco da Iara", 5], ["mini", "Auto-Resposta menor", 3],
];
const CHEFES = [
  ["impressora", "A Impressora", "ato I"], ["modelo", "O Modelo", "ato II"], ["diego", "Diego", "ato III"], ["rene", "Renê", "ato IV"], ["iara", "IARA", "ato V"],
];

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
  ],
});

const CAMPOS_PROPRIOS = {
  rene: [campo("rene_troca", "Troca de lugar das cores", 3, 60, 1, 10, { unidade: "s", dica: "Na Prova Final. Maior é mais lento." })],
  iara: [
    campo("iara_terminal", "Volta do terminal", 4, 90, 1, 20, { unidade: "s", dica: "Tempo para um terminal desligado religar." }),
    campo("iara_mare", "Velocidade da maré", 0, 3, 0.05),
  ],
};
const cartaoChefe = ([slug, nome, nota]) => ({
  titulo: nome,
  imagem: `/assets/inimigos/bo_${slug}.png`,
  nota,
  campos: [
    campo(`ch_${slug}_vida`, "Vida", 0.1, 10, 0.05),
    campo(`ch_${slug}_dano`, "Dano", 0, 5, 0.05, 1, { dica: "Nenhum golpe passa de 30% da vida inicial." }),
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

const ABAS = [
  { id: "geral", nome: "Geral", texto: "Vale para todos de uma vez. Multiplica junto com o ajuste individual de cada inimigo e de cada chefe.", grupos: [
    { titulo: "Todos os inimigos", campos: [
      campo("inimigo_vida", "Vida", 0.25, 3, 0.05), campo("inimigo_dano", "Dano", 0.25, 3, 0.05),
      campo("inimigo_quantidade", "Quantidade", 0.25, 3, 0.05), campo("inimigo_velocidade", "Velocidade", 0.5, 2, 0.05),
    ] },
    { titulo: "Todos os chefes", campos: [
      campo("chefe_vida", "Vida", 0.25, 3, 0.05), campo("janela_dano", "Dano na janela", 0.5, 3, 0.05),
      campo("janela_segundos", "Duração da janela", 2, 15, 1, 5, { unidade: "s" }), campo("janela_recarga", "Recarga da janela", 0, 60, 1, 20, { unidade: "s" }),
    ] },
    { titulo: "Hora Extra", campos: [campo("extra_forca", "Força somada a cada volta", 0, 2, 0.05, 0.5, { dica: "0,5 soma 50% de vida a cada cinco atos." })] },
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
    ] },
    { titulo: "Eventos", campos: [
      chave("evento_caixa", "Caixa de entrada cheia"), chave("evento_parede", "Parede de Dados"), chave("evento_alucinacoes", "Bando de Alucinações"),
      chave("evento_crachas", "Invasão de Crachás"), chave("evento_resposta", "Resposta em massa"), chave("evento_mare", "Maré"), chave("evento_tabela", "Tabela-Verdade"),
    ] },
  ] },
  { id: "jogador", nome: "Jogador", texto: "Vale para todos os personagens, no solo e na dupla.", grupos: [
    { titulo: "Atributos", campos: [
      campo("jogador_vida", "Vida máxima", 0.5, 3, 0.05), campo("jogador_dano", "Dano", 0.25, 3, 0.05), campo("jogador_velocidade", "Velocidade", 0.5, 2, 0.05),
    ] },
    { titulo: "Ajuda", campos: [
      campo("jogador_regen", "Vida recuperada por segundo", 0, 5, 0.1, 0, { unidade: "" }), campo("jogador_coleta", "Alcance de coleta", 0.5, 5, 0.05),
    ] },
  ] },
  { id: "recompensas", nome: "Recompensas", texto: "O que os inimigos e os chefes deixam para o jogador.", grupos: [
    { titulo: "Experiência", campos: [campo("xp", "XP ganho", 0.25, 3, 0.05)] },
    { titulo: "Marmita", campos: [campo("chance_cura", "Chance de cair", 0, 5, 0.05), campo("marmita_cura", "Quanto cura", 0.25, 4, 0.05)] },
    { titulo: "Banco de Horas", campos: [campo("chance_moeda", "Chance de cair", 0, 5, 0.05), campo("moedas_chefe", "Moedas por chefe", 0, 5, 0.05)] },
  ] },
];

if (typeof module !== "undefined") module.exports = { ABAS };
