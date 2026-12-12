// Configurações prontas da página /admin. Cada uma troca a tela inteira: o que não aparece fica no padrão do jogo.
// "peso" é o quanto exige do jogador (1 leve, 2 médio, 3 pesado). No banco só facil, normal e dificil têm nome próprio;
// as outras vão como "personalizado" e a página as reconhece pelos números.
const cada = (prefixo, quem, campo, valor) => Object.fromEntries(quem.map((q) => [`${prefixo}_${q}_${campo}`, valor]));
const atos = (campo, lista) => Object.fromEntries(lista.map((v, i) => [`${campo}_ato${i + 1}`, v]));
const OS_CHEFES = ["impressora", "modelo", "diego", "rene", "iara"];

const PRONTAS = [
  { id: "normal", nome: "Normal", peso: 2, texto: "O jogo como ele é, tudo no padrão.", dados: {} },
  { id: "facil", nome: "Fácil", peso: 1, texto: "Inimigos e chefes mais fracos, mais marmita.",
    dados: { inimigo_vida: 0.8, inimigo_dano: 0.75, inimigo_quantidade: 0.85, jogador_vida: 1.2, xp: 1.15, chance_cura: 1.5, chefe_vida: 0.8 } },
  { id: "dificil", nome: "Difícil", peso: 3, texto: "Inimigos e chefes mais fortes, menos marmita.",
    dados: { inimigo_vida: 1.25, inimigo_dano: 1.3, inimigo_quantidade: 1.2, jogador_vida: 0.9, chance_cura: 0.75, chefe_vida: 1.25 } },
  { id: "estreia", nome: "Primeiro dia", peso: 1, texto: "Para quem nunca jogou: começa no nível 3 e todos têm um Ctrl+Z.",
    dados: { inimigo_vida: 0.75, inimigo_dano: 0.6, jogador_vida: 1.3, nivel_inicial: 3, ctrlz_todos: 1, chance_cura: 2, chefe_vida: 0.75, chefe_teto: 20, janela_segundos: 7 } },
  { id: "banca", nome: "Apresentação", peso: 1, texto: "Mostra o jogo todo quase sem risco: atos de 45 s, jogador forte e chefes rápidos.",
    dados: { ...atos("duracao", [45, 45, 45, 45, 45]), calmaria: 8, inimigo_dano: 0.25, jogador_vida: 3, jogador_regen: 5, cura_teto: 10, jogador_dano: 1.6, nivel_xp: 0.4, chefe_vida: 0.45, janela_recarga: 8, chefe_teto: 10, ctrlz_todos: 1 } },
  { id: "relampago", nome: "Relâmpago", peso: 2, texto: "Partida curta para fila: um minuto por ato e subida de nível rápida.",
    dados: { ...atos("duracao", [60, 60, 60, 60, 60]), calmaria: 10, nivel_inicial: 3, nivel_xp: 0.5, inimigo_dano: 0.8, onda_ritmo: 1.2, chefe_vida: 0.65, janela_recarga: 12, eventos_ato: 1 } },
  { id: "enxame", nome: "Enxame", peso: 2, texto: "O dobro de inimigos, com metade da vida e golpes fracos.",
    dados: { inimigo_quantidade: 2, inimigo_vida: 0.5, inimigo_dano: 0.4, ...atos("max", [120, 260, 290, 320, 350]), xp: 0.6 } },
  { id: "elite", nome: "Poucos e fortes", peso: 3, texto: "Menos da metade dos inimigos, mas cada um é uma luta.",
    dados: { inimigo_quantidade: 0.4, inimigo_vida: 2.8, inimigo_dano: 1.7, xp: 2.5, chamado_forte: 100 } },
  { id: "chefes", nome: "Corrida de chefes", peso: 3, texto: "Só 30 s até cada chefe, começando no nível 8 e sem ondas na luta.",
    dados: { ...atos("duracao", [30, 30, 30, 30, 30]), calmaria: 5, nivel_inicial: 8, onda_chefe: 0, eventos_ato: 0, nivel_xp: 0.5, moedas_chefe: 2 } },
  { id: "furiosos", nome: "Chefes furiosos", peso: 3, texto: "Chefes com mais vida, que entram em fúria em 45 s e emendam golpes.",
    dados: { chefe_vida: 1.5, ...cada("ch", OS_CHEFES, "furia", 45), ...cada("ch", OS_CHEFES, "recarga", 0.8), chefe_combo: 3, chefe_teto: 35, janela_dano: 1.25 } },
  { id: "festival", nome: "Festival de poderes", peso: 2, texto: "Três projéteis a mais em tudo, recarga curta e a tela cheia.",
    dados: { hab_quantidade: 3, jogador_recarga: 0.7, jogador_area: 1.3, inimigo_quantidade: 1.6, inimigo_vida: 1.6, nivel_xp: 0.6, chefe_vida: 1.8 } },
  { id: "vidro", nome: "Canhão de vidro", peso: 3, texto: "O jogador mata e morre muito mais rápido.",
    dados: { jogador_dano: 2.5, jogador_vida: 0.5, jogador_critico: 25, critico_dano: 3, inimigo_dano: 1.4, chefe_vida: 1.8 } },
  { id: "unica", nome: "Uma arma só", peso: 3, texto: "Só o poder inicial do personagem, com o dobro do dano e todas as passivas.",
    dados: { vagas_poderes: 1, nivel_garantia: 0, jogador_dano: 2.2, jogador_recarga: 0.75, inimigo_quantidade: 0.8 } },
  { id: "turbo", nome: "Jogo acelerado", peso: 3, texto: "Tudo corre 1,5 vez mais rápido.", dados: { jogo_ritmo: 1.5 } },
  { id: "semmarmita", nome: "Sem almoço", peso: 3, texto: "Nenhuma marmita cai e nada recupera vida sozinho.",
    dados: { chance_cura: 0, marmita_vida: 0, cura_teto: 0, pas_regen_chance: 0, inimigo_dano: 0.8 } },
  { id: "pagamento", nome: "Dia de pagamento", peso: 1, texto: "Moedas caindo o tempo todo. Vale para a loja de verdade.",
    dados: { chance_moeda: 4, moedas_chefe: 3, moedas_carta: 50, moedas_vitoria: 1000 } },
  { id: "pesadelo", nome: "Pesadelo", peso: 3, texto: "Tudo contra o jogador. Feito para quase ninguém vencer.",
    dados: { inimigo_vida: 1.7, inimigo_dano: 1.8, inimigo_quantidade: 1.4, inimigo_velocidade: 1.15, chefe_vida: 1.6, chance_cura: 0.4, janela_segundos: 4, onda_chefe: 0.5, chefe_teto: 45, chefe_combo: 3 } },
];

if (typeof module !== "undefined") module.exports = { PRONTAS };
