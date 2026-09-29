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
| **Simulador** | `/dev/inbox` mostra as mensagens "enviadas" e permite responder como cliente (ou como barbeiro). Serve para demonstrar sem conta na Meta. |
| **Visão do barbeiro** | Login próprio (convite pelo dono), "Minha agenda" com próximo atendimento, resumo do dia, horários recuperados e botão para avisar vaga livre. |
| **Modo sem agenda** | O barbeiro manda "vagou 16h" ou "livre amanhã 10h30 barba" para o WhatsApp da barbearia e a vaga é aberta. Quando alguém reserva, ele recebe "Horário recuperado!". |
| **Integrações** | API `POST /api/v1/appointments` com chave por barbearia, para sincronizar Trinks/AppBarber/planilha/Zapier. É idempotente, e um cancelamento sincronizado vira campanha. |
| **Importação de histórico** | Colar "data; hora; cliente; telefone; barbeiro; serviço" dá ao ranking o ciclo de cada cliente desde o primeiro dia. |
| **Grupo de controle** | X% dos clientes nunca recebem ofertas. Relatórios comparam a receita por cliente desde que o controle foi ligado. É a prova de receita incremental. |
| **Relatórios** | Grupo de controle, recuperação por barbeiro, por origem da vaga e conversão por onda. |
| **Assinatura** | Planos Start/Pro/Business, 30 dias de teste, assinatura recorrente do Mercado Pago com webhook assinado, limite de barbeiros por plano. Com o teste vencido, as campanhas pausam (sem perder dados). |
| **E-mail** | Boas-vindas, convite do barbeiro e relatório semanal (segunda às 8h) com a receita recuperada e o ROI do plano, via Resend. |
| **Observabilidade** | Sentry (servidor, navegador, cron/worker) e PostHog (eventos de domínio no servidor e pageviews no painel). Tudo desligado sem chave. |
| **Meus horários (cliente)** | Link pessoal `/c/<token>` enviado na confirmação da reserva e no lembrete; o cliente vê próximos horários e histórico, cancela (a vaga entra em recuperação automaticamente) e liga/desliga os avisos de vaga. Sem cadastro nem senha. |
| **Remarcação** | Remarcar pela agenda; o horário antigo vira vaga e é oferecido automaticamente. |
| **Cadastros completos** | Editar barbeiros (nome e WhatsApp), serviços (nome, duração, preço) e clientes (ficha com histórico, ofertas e link "Meus horários"). |
| **LGPD** | Exportar os dados de um cliente (JSON) e excluir os dados pessoais (anonimização que preserva o histórico de receita); exportação da base de clientes em CSV. |
| **Segurança** | Limite de tentativas no login, cadastro e recuperação de senha (guardado no Postgres); recuperação de senha por e-mail com link de 1 hora; limite de tamanho nas APIs; ofertas com falha de envio marcadas como "Falha no envio" (não contam para cooldown, a próxima onda compensa). |
| **Usabilidade** | Botões desabilitam durante o envio (sem clique duplo), confirmação antes de ações destrutivas, checklist de implantação no dashboard, menu de conta/sair no celular. |
| **Fechamento diário e sinal de risco** | Resumo do dia por e-mail (opt-in) e alerta para o dono quando a conta fica muito tempo sem uso — por e-mail, já que não há WhatsApp cadastrado do dono nem infraestrutura de push do lado do servidor pra ele. |
| **Avaliação pós-atendimento** | Pedido real de nota 1–5 por WhatsApp quando o atendimento é concluído; média real por barbeiro em Relatórios. |
| **Sino de notificações** | `/app/notifications`: vaga preenchida, cancelamento do cliente e opt-out, filtrado por barbeiro quando quem está vendo é um barbeiro. |
| **Push do navegador** | Notificação de verdade (fora da aba) quando a chave VAPID está configurada — ver "Push do navegador" abaixo. Sem chave, some o botão e só fica o sino. |
| **Pacote de cortes** | Controle de saldo (manual) e cobrança recorrente real via Mercado Pago (opcional) — ver "Cobrança recorrente do cliente". |
| **Atendimento com adicional** | Upsell na oferta ("adicionar barba?") e no agendamento manual, sem precisar cadastrar um serviço combinado novo. |
| **Multi-unidade** | Barbearias com mais de um endereço cadastram unidades em Configurações; barbeiros/serviços por unidade; Barbeiros, Serviços e Agenda ganham um filtro de unidade quando há mais de uma. |
| **Benchmark entre barbearias** | Sua taxa de recuperação comparada à média (agregada, nunca por-barbearia) das outras contas do VagaCheia — ver a regra de isolamento em `CLAUDE.md`. |
| **Feed de calendário** | Assinatura iCal somente-leitura da agenda de cada barbeiro (Google/Apple Calendar). |
| **Horário de pico** | Preço alternativo por serviço numa faixa de horário configurável. |
| **Verificação de e-mail** | E-mail de confirmação no cadastro (link de 24h); banner discreto no painel para quem ainda não confirmou, com reenvio. |
| **Aviso de trial acabando** | E-mail automático quando faltam ≤3 dias para o teste grátis acabar, para quem não voltou a abrir o painel. |
| **Paginação em Clientes** | Lista de clientes pagina de verdade no banco (50 por página), inclusive com o filtro "Sumidos". |
| **Log de auditoria** | `/app/audit` (só dono) registra quem fez o quê em ações sensíveis: preço de serviço, exclusão de dados de cliente, cancelamento de assinatura, desativação de barbeiro, fechamento em lote de campanhas. |
| **PWA instalável** | `manifest.json` + ícones: dá para "Adicionar à tela de início" no celular. |
| **Alerta de integração quebrada** | Se as últimas tentativas de envio por WhatsApp falharam todas, um banner avisa o dono no painel. |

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

Logins de demonstração: **demo@vagacheia.com / demo1234** (dono) e **lucas@vagacheia.com / demo1234** (barbeiro)

Roteiro de demo (5 minutos):

1. **Agenda** → avance para amanhã → "Cancelar e recuperar vaga" em um horário.
2. **WhatsApp (simulador)** → os 3 melhores candidatos receberam a oferta → toque em "Reservar".
3. Toque em "Reservar" com outro candidato: ele recebe "vaga preenchida" e pode entrar na lista de espera.
4. **Campanhas** → veja os candidatos, os motivos do score e a linha do tempo.
5. **Dashboard** → "Recuperado hoje" subiu.

"Rodar próxima onda agora" no simulador pula a espera entre ondas. "Barbeiro avisa vaga"
simula o barbeiro mandando "vagou 18h" pelo WhatsApp.

Mensagens proativas só saem dentro da janela de envio (padrão 8h–21h). Fora dela,
a onda fica agendada para a abertura da janela. Para testar à noite, ajuste em
Configurações.

### Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run worker` | Processamento em background local (a cada 30s) |
| `npm run db:migrate` | Aplica `db/migrations/*.sql` |
| `npm run db:seed` | Dados de demonstração |
| `npm run db:reset` | Recria o banco local do zero (só dev) |
| `npm test` | Vitest: unidade + integração com Postgres real (`vagacheia_test`) |
| `npx playwright test` | E2E sobre o app rodando com o seed e `ENABLE_DEV_INBOX=1` |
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
    ├── notifications/        # sino em /app/notifications (lê events, sem tabela própria)
    ├── packages/             # pacote de cortes: controle de saldo (service.ts) + cobrança recorrente (billing.ts)
    ├── benchmark/            # única exceção à regra de isolamento por organization_id
    ├── locations/            # multi-unidade (opcional, nullable em barbers/services)
    ├── push/                 # notificações push do navegador (VAPID, opcional)
    ├── audit/log.ts          # log de ações sensíveis (best-effort, nunca lança)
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

- Produção: Vercel Cron chama `GET /api/cron/tick` com `Authorization: Bearer $CRON_SECRET` (ver `vercel.json`). O plano Hobby da Vercel só aceita cron 1x/dia — `vercel.json` já vem configurado assim (`0 8 * * *`) para não travar o deploy, mas nesse ritmo as campanhas praticamente não avançam. Para o produto funcionar de verdade sem o plano Pro (US$20/mês, cron por minuto), use um cron externo gratuito (ex.: [cron-job.org](https://cron-job.org)) chamando `GET https://SEU_APP/api/cron/tick` a cada minuto com o header `Authorization: Bearer $CRON_SECRET`.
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

**`vaga_recuperada`** (categoria Utilidade, para o barbeiro)
```
Horário recuperado! {{1}} reservou {{2}} às {{3}} ({{4}}).
```

Para o modo "vagou 16h", cadastre o WhatsApp de cada barbeiro em **Barbeiros**.

5. Defina `MESSAGING_PROVIDER=whatsapp`.

Os payloads dos botões (`book:<token>`, `confirm:<id>`…) são enviados pelo app a
cada mensagem. As respostas seguintes (confirmação, "vaga preenchida") ficam
dentro da janela de 24h e não precisam de template.

Um ponto de atenção comercial: o número deve ser o da barbearia. Avalie o modo
*coexistence* da Meta (app WhatsApp Business + Cloud API no mesmo número) e o
Embedded Signup como Tech Provider para o onboarding.

## Assinatura (Mercado Pago)

1. Crie uma aplicação no Mercado Pago e pegue o `MP_ACCESS_TOKEN` de produção.
2. Em Webhooks, aponte para `https://SEU_APP/api/billing/mercadopago`, assine o tópico **Planos e assinaturas** (`subscription_preapproval`) e copie a chave secreta para `MP_WEBHOOK_SECRET`.
3. Em **Assinatura**, o dono escolhe o plano e é levado ao checkout do Mercado Pago. O webhook atualiza o status: `authorized` → ativa, `paused` → pagamento pendente (5 dias de tolerância), `cancelled` → cancelada.

Sem `MP_ACCESS_TOKEN`, "Assinar" ativa o plano direto (modo dev). Os preços ficam em
`src/modules/billing/plans.ts`.

## Cobrança recorrente do cliente

Reaproveita a mesma integração do Mercado Pago acima, mas por cliente: em **Ficha do
cliente → Cobrança automática**, informe cortes/mês, preço e o e-mail do cliente para criar
uma assinatura recorrente ligada àquele cliente (webhook e modo dev iguais aos da
assinatura da barbearia). A cada renovação aprovada, um novo pacote de cortes é creditado
automaticamente. Sem `MP_ACCESS_TOKEN`, a assinatura é ativada direto e já credita o
primeiro pacote, sem cobrança real — útil para testar o controle de saldo sem depender do
gateway. Vender o pacote avulso com cobrança manual (dinheiro, maquininha) em **Pacote de
cortes** continua funcionando do mesmo jeito de sempre, sem passar pelo Mercado Pago.

## Push do navegador

1. Gere um par de chaves VAPID (`npx web-push generate-vapid-keys`).
2. Defina `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (`mailto:seu@email.com`).
3. Em **Minha conta**, o botão "Ativar notificações no navegador" aparece assim que a chave pública estiver configurada. Cada aparelho que ativa gera sua própria assinatura — a mesma pessoa pode ativar no celular e no computador.
4. Hoje só a vaga preenchida (para o barbeiro dono da vaga) dispara push; o sino em `/app/notifications` cobre o resto e não depende de chave nenhuma.

Sem as chaves, o botão não aparece e nada quebra — é puramente aditivo ao sino.

## Multi-unidade

Em **Configurações → Unidades**, cadastre mais de um endereço para a barbearia. A partir
da segunda unidade, **Barbeiros** e **Serviços** ganham um campo de unidade (em branco =
vale para todas) e um filtro no topo da lista, e a **Agenda** ganha o mesmo filtro (a
unidade do atendimento é sempre a do barbeiro). Com uma unidade só (o caso comum), nada
disso aparece — a experiência é idêntica à atual.

## API de integração

Crie uma chave em **Configurações → Integrações** e envie:

```bash
curl -X POST https://SEU_APP/api/v1/appointments \
  -H "Authorization: Bearer vc_live_..." -H "Content-Type: application/json" \
  -d '{"source":"trinks","external_id":"ag-123","starts_at":"2026-09-25T16:00:00-03:00",
       "status":"scheduled","barber":{"external_id":"p-7","name":"Lucas"},
       "service":{"name":"Corte","duration_min":40,"price_cents":6000},
       "customer":{"name":"Pedro","phone":"11999990000","opted_in":true}}'
```

- Reenviar o mesmo `external_id` atualiza (idempotente). `"status":"cancelled"` cancela e dispara a recuperação da vaga.
- Aceita `{"appointments":[...]}` com até 500 itens, o que serve para importar histórico.
- Barbeiros e serviços são casados por `external_id` ou nome; os que não existem são criados (serviço novo exige `duration_min` e `price_cents`).
- `opted_in` só deve ser `true` se o cliente consentiu receber mensagens.

## Deploy

- **Banco:** qualquer Postgres 16 com `btree_gist` (o Supabase tem). Rode `npm run db:migrate` com a `DATABASE_URL` de produção. No Supabase, use a connection string do pooler em modo *transaction* para serverless.
- **App:** Vercel (ou qualquer host Node). Variáveis em `.env.example`.
- **Simulador:** fica desligado em produção. Para ligar num ambiente de demo: `ENABLE_DEV_INBOX=1`.

## Próximos passos sugeridos

- Conectores prontos para agendas específicas (Trinks, AppBarber, Booksy…) em cima da API `/api/v1/appointments`: depende do acesso à API de cada fornecedor.
- Substituir as regras do ranking por um modelo (LightGBM/CatBoost) quando houver dados suficientes em `offers` (milhares de ofertas com resposta).
- Onboarding do número pela Meta (Embedded Signup / coexistence) dentro do app.
