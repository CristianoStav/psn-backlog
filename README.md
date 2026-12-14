# Backlog PSN

Seu backlog de PlayStation pelo veredito dos troféus. O app lê a sua conta PSN, descobre em cada jogo qual troféu prova que você terminou a história e separa a biblioteca em **zerados**, **pela metade**, **nunca jogados** e **jogados sem final** (esporte, corrida, online). Depois recomenda o que terminar e o que começar, sempre com o motivo.

```
apps/api        NestJS 11 + Drizzle (Postgres) + BullMQ (Redis) + psn-api + IGDB
apps/web        Next.js 16 (App Router), visual escuro com vidro e gradientes
packages/shared Tipos do contrato entre API e front
```

## Como rodar

### Com Docker (tudo junto)

```bash
cp .env.example .env
# preencha JWT_SECRET e ENCRYPTION_KEY:
#   openssl rand -base64 48   -> JWT_SECRET
#   openssl rand -base64 32   -> ENCRYPTION_KEY
docker compose up --build
```

Abra http://localhost:3000. As migrações rodam sozinhas quando a API sobe.

### Em desenvolvimento

```bash
pnpm install
docker compose up -d postgres redis
cp .env.example .env          # e preencha as chaves
pnpm dev                      # API em :3001 (aplica as migrações ao subir), web em :3000
```

### Testes

```bash
pnpm --filter @psn-backlog/api test   # unitários + integração com Postgres em memória (PGlite)
pnpm -r typecheck
```

### Na Vercel (grátis, sem Redis)

Dois projetos na Vercel apontando para o mesmo repositório, mais um Postgres grátis no Neon.

1. **Banco:** crie um projeto no Neon (direto ou pela aba Storage da Vercel) e copie a connection string *pooled* (`...-pooler...?sslmode=require`).
2. **Migrações**, uma vez e a cada migração nova, da sua máquina:
   ```bash
   pnpm --filter @psn-backlog/api build
   DATABASE_URL="<string do Neon>" pnpm --filter @psn-backlog/api db:migrate
   ```
3. **Projeto da API:** Root Directory `apps/api`. Variáveis:
   `QUEUE_DRIVER=inline`, `SKIP_MIGRATIONS=true`, `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, `COOKIE_SECURE=true`, `WEB_ORIGIN=https://<seu-front>.vercel.app` e, se quiser, `PSN_SERVICE_NPSSO`, `IGDB_CLIENT_ID` e `IGDB_CLIENT_SECRET`.
4. **Projeto do front:** Root Directory `apps/web`. Variável `API_URL=https://<sua-api>.vercel.app`, com o domínio de produção da API, porque os deploys de preview ficam atrás do login da Vercel. Ela é lida no build: mudou, faça redeploy.

No modo `inline` não existe worker. Enquanto o painel está aberto, o front chama `POST /api/sync/step` em sequência. Cada chamada trabalha por até `SYNC_STEP_BUDGET_MS` (20 s, abaixo do limite de 30 s dos rewrites da Vercel) e salva onde parou. Se a aba fechar no meio, a sincronização continua de onde estava na próxima visita. Uma trava no banco (`sync_lease_until`) impede duas abas de sincronizar a mesma conta ao mesmo tempo.

Para monitores de uptime, use `GET /api/health/ping`, que não acessa o banco e não acorda o Postgres serverless.

## Login

A Sony não oferece "Entrar com PlayStation" para apps de terceiros, então há dois modos:

| Modo | O que a pessoa faz | O que o app vê |
|---|---|---|
| **Vincular conta** | Entra em playstation.com, abre `ca.account.sony.com/api/v1/ssocookie` e cola o `npsso` | Troféus, tempo de jogo e biblioteca comprada (incluindo o que veio da PS Plus) |
| **Só o PSN ID** | Digita o PSN ID | Troféus públicos. Precisa de `PSN_SERVICE_NPSSO` no servidor |

O NPSSO vale como a senha da conta. O backend usa uma vez para gerar access e refresh token e descarta. Os tokens ficam criptografados com AES-256-GCM (`ENCRYPTION_KEY`) e são apagados em "Apagar minha conta". A sessão do app é um JWT em cookie httpOnly. Uma sessão do modo público nunca enxerga dados de quem vinculou a mesma conta.

## Como o status é decidido

1. **Lista de troféus.** Na primeira vez que alguém tem troféu num jogo, a API baixa a lista dele em inglês e guarda no catálogo. A próxima pessoa com o mesmo jogo não gasta chamada.
2. **Troféu de final.** `apps/api/src/backlog/story-detector.ts` procura, nesta ordem:
   - descrições de terminar a história ("complete the story", "achieve the X ending", "credits", "clear the game"…), sem variantes de dificuldade;
   - troféus chamados "The End", "Epilogue"…;
   - só variantes ("termine no difícil"), que ainda provam que o jogo foi terminado;
   - o maior "Complete Chapter N", quando há pelo menos três capítulos.
   
   Ficam de fora missões de personagem ("final mission for Andy"), conteúdo de DLC e falsos positivos como "Mending" ou "Gameshow". Todos os finais alternativos contam.
3. **Status.** Platina ou troféu de final conquistado = zerado. Troféu de final pendente = pela metade. Sem troféus e menos de 30 min = nunca jogado. Gênero só de esporte, corrida ou luta, ou lista sem troféu de final = jogado sem final.
4. **Correções.** Quem usa pode corrigir o status de qualquer jogo no painel (`PATCH /api/titles/:id/status`). Para corrigir o detector para todo mundo, insira em `story_overrides` o `np_communication_id` e os `trophy_ids` certos (lista vazia = o jogo não tem troféu de final).

## Recomendações

`apps/api/src/recommendations/recommender.ts`, uma função pura e testada:

- **Afinidade de gênero:** zerados pesam 1, jogos com 20 h ou mais pesam 0,5 e jogos com 30% dos troféus pesam 0,3.
- **Termine:** afinidade 35%, progresso nos troféus 25%, jogado recentemente 20%, curto para zerar 10% e mesma série de algo zerado 10%.
- **Comece:** só jogos da biblioteca. Afinidade 50%, continuação de série zerada 25%, curto 15% e comprado (não PS Plus) 10%.
- Cada ponto do score vira um motivo em português: "Falta o troféu X", "Você já zerou 6 jogos de RPG", "Continua A Plague Tale: Innocence".

Gêneros, franquia, capas grandes e tempo para zerar vêm do IGDB (opcional, com credenciais da Twitch). Sem IGDB, o app usa as imagens da Sony e recomenda sem gêneros.

## Sincronização

`POST /api/sync` enfileira um job no BullMQ (concorrência 1). As etapas são estas, e o painel mostra o progresso:

1. Lista de jogos com troféus (`getUserTitles`)
2. Tempo de jogo (`getUserPlayedGames`, se o perfil permitir)
3. Biblioteca comprada (`getPurchasedGames`, só no modo vinculado; apps, demos e betas são filtrados)
4. Listas de troféus que faltam no catálogo
5. Troféu de final conquistado, refeito só quando o jogo ganhou troféu novo
6. IGDB para jogos ainda não enriquecidos
7. Recalcula os status

Todas as chamadas à Sony passam por uma fila com intervalo mínimo (`PSN_MIN_INTERVAL_MS`) e nova tentativa em 429/5xx. A primeira sincronização de uma conta grande (300 jogos ou mais) leva alguns minutos. As seguintes são rápidas.

## API

| Método | Rota | |
|---|---|---|
| POST | `/api/auth/psn/link` | `{ npsso }` vincula a conta e abre sessão |
| POST | `/api/auth/psn/public` | `{ onlineId }` abre sessão só com troféus públicos |
| GET | `/api/auth/me` | usuário da sessão |
| POST | `/api/auth/logout` | encerra a sessão |
| DELETE | `/api/auth/account` | apaga usuário e tokens |
| GET | `/api/dashboard` | tudo o que o painel mostra |
| GET | `/api/sync/status` | progresso da sincronização |
| POST | `/api/sync?force=true` | sincroniza de novo |
| PATCH | `/api/titles/:id/status` | `{ status }` corrige ou `{ status: null }` volta ao automático |
| GET | `/api/health` | checa o banco |

## Avisos

- **API não oficial.** A `psn-api` usa endpoints internos da Sony. Eles podem mudar sem aviso, e usá-los vai contra os termos da PSN. Para projeto pessoal ou de portfólio, ok. Para abrir ao público, o risco é seu.
- **Conta de serviço.** O modo público depende de uma conta PSN secundária. Não use a sua principal.
- **Por que Drizzle e não Prisma.** Na hora de gerar este projeto, o ambiente não conseguia baixar o motor do Prisma. O Drizzle é TypeScript puro e gera as migrações SQL sem binário. Trocar para Prisma é mecânico: o schema está em `apps/api/src/db/schema.ts`.
