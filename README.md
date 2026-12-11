# IARA · Ranking ao vivo

Página que mostra o ranking solo e o de duplas do jogo IARA, atualizada a cada 5 segundos.
Sem framework, sem dependências e sem etapa de build. Feita para a **Vercel**.

## Publicar na Vercel

1. Em <https://vercel.com/new>, importe este repositório (plano Hobby, para uso não comercial).
2. Em **Framework Preset**, escolha **Other**. Não preencha comando de build nem pasta de saída.
3. Em **Environment Variables**, crie:

   | Nome | Valor |
   |---|---|
   | `NUVEM_URL` | Project URL do Supabase |
   | `NUVEM_CHAVE` | chave **publishable** (`sb_publishable_...`), nunca a secreta |

4. Clique em **Deploy**. Se criar ou mudar uma variável depois, faça um **Redeploy**.

Cada envio à `main` publica uma versão nova. A chave fica só no servidor (`api/ranking.js`): o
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

Abra <http://localhost:3000>.

## Ajustes

- Abas **Solo** e **Duplas**; `#dupla` no fim do endereço abre direto nas duplas.
- Na dupla aparecem os personagens do J1 e do J2. O jogo manda os dois no mesmo número,
  J1 + 16 × (J2 + 1); uma partida enviada por uma versão anterior mostra "?" no J2.
- Os QR codes (`api/qr.js`) levam ao endereço de produção do próprio site: o do ranking (`/api/qr`) e o do manual do jogo (`/api/qr?destino=manual`, que abre `/manual-do-jogo`). No celular eles não aparecem; no lugar fica um link para o manual.
- `?top=20` no endereço mostra mais linhas (padrão 10, máximo 50).
- As imagens e a fonte (VT323) vieram do jogo.

## Página de ajustes (`/admin`)

Página reservada para mudar a dificuldade do Modo Sobrevivência. Não tem link no ranking público
e não é indexada por buscadores: abra direto `https://<endereço do site>/admin`.

- **Entrar:** digite a senha do admin. Ela é conferida no banco (`iara_admin_entrar`), que guarda só
  o hash SHA-256. A senha é definida no Supabase como explica o LEIA-ME de `tools/nuvem` no
  repositório do jogo; ela não fica neste repositório. Depois de 5 senhas erradas em 10 minutos, o
  acesso fica bloqueado por 10 minutos.
- **Ajustes:** dificuldades prontas (Fácil, Normal, Difícil) e um controle para cada número, em
  Inimigos, Jogador, Drops e Chefes e janela. Mexer num número vira "Personalizado". **Salvar**
  grava no banco (`iara_salvar_ajustes`, que limita cada número à faixa); **Voltar ao Normal** salva
  tudo no padrão. As partidas em andamento passam a usar os valores novos em cerca de 1 minuto.
- **Partidas:** o ranking solo e de duplas com a dificuldade de cada partida (`iara_admin_ranking`).

A página fala só com `api/admin.js`, que chama o banco com as mesmas `NUVEM_URL` e `NUVEM_CHAVE`.
No navegador, a senha fica no `sessionStorage` só enquanto a aba estiver aberta (**Sair** apaga).
O `vercel.json` liga `/admin` a `admin.html`.

Para testar no computador sem banco, `node server.js --exemplo` e a senha `exemplo` em
<http://localhost:3000/admin> (os ajustes ficam só na memória do servidor local).

O plano gratuito do Supabase pausa o projeto após cerca de 7 dias sem atividade.
