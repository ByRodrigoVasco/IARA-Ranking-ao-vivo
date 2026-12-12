# IARA · Site e ranking ao vivo

Site do jogo IARA: apresentação, download, rankings, manual e equipe, mais o telão do ranking ao vivo
e a página de ajustes. Sem framework, sem dependências e sem etapa de build. Feito para a **Vercel**.

## Páginas

| Endereço | O que tem |
|---|---|
| `/` | Abertura animada (uma vez por sessão), apresentação, como baixar, botão Baixar com a versão, top 3 e os QR codes |
| `/rankings` | Solo e Duplas completos (até 500 de cada), busca por nome, ordenação, 50 por vez, atualização a cada 15 s |
| `/ao-vivo` | O telão do evento (o antigo `/`), atualizado a cada 5 s |
| `/manual-do-jogo` | Manual feito a partir do guia do jogo, com sumário |
| `/quem-somos` | O grupo, o projeto e cada integrante com personagem e contatos |
| `/admin` | Ajustes do jogo, rankings por evento, link e versão do download, análise de visitas e cliques |
| qualquer outro | `404.html`, com links para as páginas |

As páginas HTML são estáticas; `site.js` cuida do menu, da abertura, das entradas ao rolar e do link
de download, e `analise.js` conta visitas e cliques (veja **Privacidade**). A abertura não aparece
para quem pede menos movimento no sistema e pode ser pulada com **Pular**, `Esc` ou `Enter`.

## Banco

No SQL Editor do Supabase, nesta ordem:

1. `tools/nuvem/supabase.sql`, do repositório do jogo (ranking, ajustes e senha do admin);
2. `supabase-site.sql`, deste repositório (configuração do site, visitas e cliques).

Os dois podem ser rodados de novo sem perder dados. Visitas e cliques com mais de 90 dias são
apagados sozinhos.

## Publicar na Vercel

1. Em <https://vercel.com/new>, importe este repositório (plano Hobby, para uso não comercial).
2. Em **Framework Preset**, escolha **Other**. Não preencha comando de build nem pasta de saída.
3. Em **Environment Variables**, crie:

   | Nome | Valor |
   |---|---|
   | `NUVEM_URL` | Project URL do Supabase |
   | `NUVEM_CHAVE` | chave **publishable** (`sb_publishable_...`), nunca a secreta |

4. Clique em **Deploy**. Se criar ou mudar uma variável depois, faça um **Redeploy**.

Cada envio à `main` publica uma versão nova. A chave fica só no servidor (`api/*.js`): o
navegador de quem visita não a recebe.

## Ver no computador

Com dados inventados, sem consultar o banco:

```powershell
node server.js --exemplo
```

Com o ranking de verdade, crie um arquivo `nuvem.local` nesta pasta (ignorado pelo git) com as
linhas `NUVEM_URL=` e `NUVEM_CHAVE=`:

```powershell
node --env-file=nuvem.local server.js
```

Abra <http://localhost:3000>. O `server.js` serve as mesmas rotas, a mesma página 404 e as mesmas
funções de `api/` que a Vercel; com `--exemplo`, tem 180 partidas solo, 45 duplas e 14 dias de
visitas e cliques inventados.

## Ajustes

- Abas **Solo** e **Duplas**; `#dupla` no fim do endereço abre direto nas duplas.
- Na dupla aparecem os personagens do J1 e do J2. O jogo manda os dois no mesmo número,
  J1 + 16 × (J2 + 1); uma partida enviada por uma versão anterior mostra "?" no J2.
- Os QR codes (`api/qr.js`) levam ao endereço de produção do próprio site: o dos rankings
  (`/api/qr`, que abre `/rankings`) e o do manual do jogo (`/api/qr?destino=manual`). No telão, no
  celular, eles não aparecem; no lugar ficam links.
- `/ao-vivo?top=20` mostra mais linhas no telão (padrão 10, máximo 50).
- `/api/ranking` sem parâmetros devolve os 50 primeiros de cada tipo (telão);
  `/api/ranking?tipo=solo&limite=500&deslocamento=0` devolve uma página da lista completa.
- As imagens e a fonte (VT323) vieram do jogo.

## Página de ajustes (`/admin`)

Página reservada para mudar a dificuldade do Modo Sobrevivência, o download do site e ver a análise.
Não tem link no site público e não é indexada por buscadores: abra direto
`https://<endereço do site>/admin`.

- **Entrar:** digite a senha do admin. Ela é conferida no banco (`iara_admin_entrar`), que guarda só
  o hash SHA-256. A senha é definida no Supabase como explica o LEIA-ME de `tools/nuvem` no
  repositório do jogo; ela não fica neste repositório. Depois de 5 senhas erradas em 10 minutos, o
  acesso fica bloqueado por 10 minutos.
- **Configurações prontas:** 17, de Fácil e Primeiro dia até Corrida de chefes e Pesadelo, com os pontos
  de dificuldade. Usar uma troca todos os números da tela; vale no jogo ao salvar. Ficam em
  `ajustes-prontos.js`.
- **Ajustes:** onze categorias com 608 campos: **Partida** (ritmo, níveis, cartas, vagas, Ctrl+Z),
  **Geral**, **Inimigos**, **Chefes**, **Ondas**, **Poderes**, **Passivas**, **Personagens**,
  **Jogador**, **Recompensas** e **Dupla**. Cada campo mostra o valor padrão, e a barrinha branca do
  slider marca onde ele fica. Fora do padrão, o número e a barra mudam de cor: verde é mais fácil para
  o jogador, vermelho é mais difícil e azul só muda o estilo; o texto ao lado diz o mesmo. Clicar no
  padrão volta só aquele campo. O número amarelo conta os campos mudados. Geral e individual se
  multiplicam. **Salvar** grava no banco (`iara_salvar_ajustes`, que limita cada número à faixa) e as
  partidas em andamento passam a
  usar os valores novos em cerca de 1 minuto.
- **Minhas configurações:** guarda os números da tela com um nome (por exemplo, "Evento") para usar
  de novo depois (`iara_admin_perfis`, até 30). Usar uma só preenche a tela; vale no jogo ao salvar.
- Os campos, faixas e padrões ficam em `ajustes-campos.js`, iguais aos de `sv_ajustes.c` (jogo) e de
  `iara_ajustes_faixas` (banco).
- **Partidas:** o ranking solo e de duplas com a dificuldade de cada partida (`iara_admin_ranking`).
- **Rankings:** um ranking por evento, cada um com nome (o primeiro é o Tech Night). Cria um ranking novo,
  escolhe o atual e renomeia (`iara_admin_rankings`). O atual é o que aparece no telão, no site e no jogo, e
  decide quais saves o jogo lista; voltar para um ranking antigo traz os saves e as partidas dele. Nada é
  apagado ao trocar. Troque com ninguém jogando.
- **Site:** o link do botão Baixar (só `https://`) e a versão do build mostrada ao lado dele, com
  prévia. Vazio volta ao padrão: a última versão publicada no GitHub, sem número de versão. O site
  passa a usar o valor novo em até 1 minuto (`iara_site_salvar_config`).
- **Análise:** visitas, visitantes (sessões) e cliques por página, período (1 a 90 dias) e tela
  (celular abaixo de 768 px, computador a partir dele); visitas por dia nos últimos 14 dias, os
  elementos mais clicados, visitas por página e o mapa de calor dos cliques desenhado sobre a página
  na largura escolhida (`iara_site_analise`).

A página fala só com `api/admin.js`, que chama o banco com as mesmas `NUVEM_URL` e `NUVEM_CHAVE`.
No navegador, a senha fica no `sessionStorage` só enquanto a aba estiver aberta (**Sair** apaga).
O `vercel.json` liga `/admin` a `admin.html`.

Para testar no computador sem banco, `node server.js --exemplo` e a senha `exemplo` em
<http://localhost:3000/admin> (os ajustes ficam só na memória do servidor local).

O plano gratuito do Supabase pausa o projeto após cerca de 7 dias sem atividade.

## Privacidade

`analise.js` registra a página visitada, a largura da tela, o domínio de quem mandou o visitante
e a posição de cada clique, com o texto curto do elemento clicado. Não usa cookies, não guarda IP,
nunca lê o que é digitado em campos e não roda com "Do Not Track" ou "Global Privacy Control"
ligados. A sessão é um número aleatório que some ao fechar a aba. `api/evento.js` limita os envios
por endereço (só na memória) e o banco limita o total por minuto.
