# VagaCheia

> Transforme horários vazios em faturamento automaticamente.

Micro-SaaS B2B para barbearias. Quando um horário vaga (cancelamento, desistência
na confirmação ou buraco na agenda), o VagaCheia escolhe entre os clientes da
barbearia quem tem mais chance de ocupar a vaga, oferece pelo WhatsApp em ondas e
reserva com um toque, sem cadastro nem senha. O dashboard mostra a receita
recuperada, separando o que é **receita nova** do que é só **antecipação**.

## O que já funciona (MVP)

| Área | O que faz |
|---|---|
| **Detecção de vagas** | Cancelar um horário abre a vaga e dispara a campanha. Buracos de 30+ min na agenda aparecem com botão "Oferecer". |
| **Confirmação pré-atendimento** | 2–3h antes, o cliente recebe "Confirmo / Não vou conseguir". Um "não" vira vaga com antecedência, em vez de um no-show. |
| **Candidate Engine** | Só clientes com opt-in, sem horário futuro, fora do cooldown de 72h e que não cortaram há pouco. |
| **Ranking** | Score determinístico e explicável (ciclo, barbeiro, horário, dia, serviço, respostas, receita incremental). O painel mostra os motivos de cada escolha. |
| **Campanhas em ondas** | 3 → 5 → 10 → 20 clientes, com esperas que encolhem quando o horário está perto. Param assim que alguém reserva e respeitam a janela de envio (8h–21h). |
| **Lista de espera** | Tem prioridade sobre todos. Quem perde uma vaga entra com um toque ("Sim, me avise"). |
| **Reserva segura** | Lock transacional (campanha → vaga → oferta) mais uma *exclusion constraint* no Postgres: dois atendimentos do mesmo barbeiro nunca se sobrepõem. |
| **WhatsApp** | Reserva direto pelo botão de resposta rápida (1 toque) ou pelo link `/r/<token>`. `PARAR`/`VOLTAR` para opt-out/opt-in. Webhook com verificação de assinatura, idempotência e status de entrega. |
| **Revenue Attribution** | Trilha `vaga aberta → campanha → onda → clique → reserva → receita` por campanha. Receita separada em incremental × antecipada. |
| **Dashboard** | Ocupação, recuperado hoje/mês, taxa de recuperação, funil, tempo médio para preencher e gráfico de 6 meses. |
| **Base** | Cadastro/login, multi-tenant por `organization_id`, barbeiros, serviços, clientes (com importação colando da planilha), configurações. |
| **Simulador** | `/dev/inbox` mostra as mensagens "enviadas" e permite responder como cliente. Serve para demonstrar sem conta na Meta. |

## Rodando localmente

Requisitos: Node 22+ e PostgreSQL 16 (local, Docker ou Supabase).

```bash
npm install
cp .env.example .env          # ajuste DATABASE_URL
npm run db:migrate
npm run db:seed               # Barbearia Alfa com 6 meses de histórico
npm run dev                   # http://localhost:3000
npm run worker                # outro terminal: ondas das campanhas + confirmações
```

Login de demonstração: **demo@vagacheia.com / demo1234**

Roteiro de demo (5 minutos):

1. **Agenda** → avance para amanhã → "Cancelar e recuperar vaga" em um horário.
2. **WhatsApp (simulador)** → os 3 melhores candidatos receberam a oferta → toque em "Reservar".
3. Toque em "Reservar" com outro candidato: ele recebe "vaga preenchida" e pode entrar na lista de espera.
4. **Campanhas** → veja os candidatos, os motivos do score e a linha do tempo.
5. **Dashboard** → "Recuperado hoje" subiu.

"Rodar próxima onda agora" no simulador pula a espera entre ondas.

### Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run worker` | Processamento em background local (a cada 30s) |
| `npm run db:migrate` | Aplica `db/migrations/*.sql` |
| `npm run db:seed` | Dados de demonstração |
| `npm run db:reset` | Recria o banco local do zero (só dev) |
| `npm test` | Vitest: unidade + integração com Postgres real (`vagacheia_test`) |
| `npx playwright test` | E2E sobre o app rodando com o seed |
| `npm run lint` / `typecheck` | ESLint / TypeScript |

Os testes de integração usam `TEST_DATABASE_URL`, que por padrão é
`postgres://postgres:postgres@localhost:5432/vagacheia_test`. Eles incluem o
cenário de **10+ clientes clicando ao mesmo tempo, com exatamente uma reserva criada**.

## Arquitetura

Monólito modular em Next.js (App Router, Server Actions) + PostgreSQL.

```
src/
├── app/                      # telas e rotas
│   ├── app/                  # painel da barbearia (autenticado)
│   ├── r/[token]/            # link público da oferta (mobile)
│   ├── dev/inbox/            # simulador de WhatsApp
│   └── api/                  # webhook do WhatsApp, cron
├── db/                       # cliente e schema Drizzle (espelho das migrations)
└── modules/
    ├── ranking/              # score.ts (puro), candidates.ts, waves.ts
    ├── campaigns/engine.ts   # ondas, janela de envio, expiração
    ├── bookings/claim.ts     # reserva transacional
    ├── appointments/         # agenda, cancelamento → vaga, confirmações
    ├── inbound/              # respostas do cliente + parser do webhook
    ├── messaging/            # provedores (dev, WhatsApp Cloud API) e textos
    ├── revenue/metrics.ts    # números do dashboard
    ├── waitlist/ customers/ auth/ events.ts tick.ts
db/migrations/                # SQL: fonte da verdade do schema
```

Eventos gravados em `events`: `appointment.cancelled → slot.opened →
campaign.created → campaign.wave_sent → offer.clicked → booking.created →
slot.filled → revenue.recovered`.

### Background

Todo o trabalho assíncrono é idempotente e passa por `tick()`
(`src/modules/tick.ts`). Nada depende de uma requisição HTTP aberta: o estado
das campanhas (`current_wave`, `next_wave_at`) fica no banco.

- Produção: Vercel Cron chama `GET /api/cron/tick` com `Authorization: Bearer $CRON_SECRET` (ver `vercel.json`). Cron por minuto exige plano Pro; outra opção é um cron externo.
- Local: `npm run worker`.

A primeira onda sai na hora, dentro da própria ação de cancelar.

## Decisões em relação ao plano original

Implementado de forma mais enxuta, de propósito:

- **Sem Redis.** A exclusion constraint e o `SELECT … FOR UPDATE` no Postgres cobrem a reserva dupla com garantia mais forte que um lock externo. Idempotência vem de chaves únicas (`offers(campaign_id, customer_id)`, `messages.provider_message_id`) e o cooldown é uma consulta.
- **Sem Trigger.dev (ainda).** Com as ondas guardadas no banco, um cron de 1 minuto basta. Se precisar, dá para trocar o `tick()` por jobs do Trigger.dev sem mexer no domínio.
- **Auth própria e simples** (scrypt + cookie httpOnly, token com hash no banco). O isolamento é garantido na aplicação: toda consulta filtra por `organization_id`. Se migrar para Supabase Auth + RLS, lembre que o Drizzle conecta com um papel que ignora RLS, a menos que se configurem papéis/claims por transação.
- **Receita incremental × antecipada.** O ranking favorece quem está no ciclo, mas cliente que só antecipou um corte que faria de qualquer jeito não é receita nova. Por isso cada recuperação é classificada (cliente atrasado/sumido/novo = incremental) e o ranking dá um bônus para essa receita.
- **Reserva no próprio WhatsApp.** O botão do template já reserva, e o link web é alternativa.

## Configurando o WhatsApp (Cloud API)

1. Crie um app na Meta com o produto WhatsApp e obtenha `WHATSAPP_TOKEN` (usuário do sistema) e `WHATSAPP_APP_SECRET`.
2. Webhook: `https://SEU_APP/api/whatsapp/webhook`, com o token de verificação em `WHATSAPP_VERIFY_TOKEN`. Assine o campo `messages`.
3. Em **Configurações**, preencha o *Phone number ID* da barbearia (é o que liga as respostas à barbearia certa).
4. Cadastre e aprove os templates (idioma `pt_BR`):

**`vaga_disponivel`** (categoria Marketing, 2 botões de resposta rápida: "Reservar" e "Agora não")
```
Oi, {{1}}! Abriu um horário {{2}} às {{3}} com o {{4}}: {{5}}. Quer aproveitar?
Para não receber mais avisos de vaga, responda PARAR.
```

**`confirmar_horario`** (categoria Utilidade, botões: "Confirmo" e "Não vou conseguir")
```
Oi, {{1}}! Lembrete: seu horário é {{2}} às {{3}} com o {{4}}. Você confirma?
```

5. Defina `MESSAGING_PROVIDER=whatsapp`.

Os payloads dos botões (`book:<token>`, `confirm:<id>`…) são enviados pelo app a
cada mensagem. As respostas seguintes (confirmação, "vaga preenchida") ficam
dentro da janela de 24h e não precisam de template.

Um ponto de atenção comercial: o número deve ser o da barbearia. Avalie o modo
*coexistence* da Meta (app WhatsApp Business + Cloud API no mesmo número) e o
Embedded Signup como Tech Provider para o onboarding.

## Deploy

- **Banco:** qualquer Postgres 16 com `btree_gist` (o Supabase tem). Rode `npm run db:migrate` com a `DATABASE_URL` de produção. No Supabase, use a connection string do pooler em modo *transaction* para serverless.
- **App:** Vercel (ou qualquer host Node). Variáveis em `.env.example`.
- **Simulador:** fica desligado em produção. Para ligar num ambiente de demo: `ENABLE_DEV_INBOX=1`.

## Próximos passos sugeridos

- Visão do barbeiro (agenda pessoal, notificações): o papel `barber` já existe em `users`.
- Cobrança (Mercado Pago), PostHog, Sentry, e-mails (Resend).
- Integrações com agendas existentes (Trinks, AppBarber, Booksy…) ou um modo "sem agenda", em que o barbeiro só avisa "vagou 16h".
- Grupo de controle nos pilotos, para medir receita incremental de verdade.
- Substituir as regras do ranking por um modelo (LightGBM/CatBoost) quando houver dados suficientes em `offers`.
