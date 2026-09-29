@AGENTS.md

# VagaCheia

- Idioma do produto e dos textos: português (Brasil). Código em inglês, comentários em português.
- Schema: `db/migrations/*.sql` é a fonte da verdade; `src/db/schema.ts` espelha. Nova mudança = nova migration numerada.
- Toda consulta de negócio filtra por `organization_id` (isolamento entre barbearias). Quando a barbearia tiver mais de uma unidade (`locations`), filtra também por `location_id` — ver "Multi-unidade" abaixo. A única exceção documentada a essa regra é o módulo de benchmark (ver "Benchmark entre barbearias").
- Ordem de locks fixa: campanha → vaga → ofertas (evita deadlock em `claimOffer`).
- Trabalho assíncrono passa por `src/modules/tick.ts` e precisa ser idempotente.
- Checks: `npm run lint && npm run typecheck && npm test` (precisa de Postgres; ver README).
- Papéis: páginas de gestão usam `requireOwner()`; o barbeiro só acessa `/app/me`, `/app/account` e `/app/notifications`.
- Integrações externas (Mercado Pago, Resend, PostHog, Sentry, WhatsApp, push do navegador) são opcionais: sem chave, viram no-op ou modo dev.
- E2E: `npm run db:reset && npm run db:seed`, depois `ENABLE_DEV_INBOX=1 npm start` e `npx playwright test`.
- Formulários: use `SubmitButton`/`SubmitLink` (src/components/submit-button.tsx) — desabilitam durante o envio e aceitam `confirm` para ações destrutivas.

## Multi-unidade

Uma `organization` pode ter várias `locations` (tabela em `db/migrations`). `barbers` e
`services` ganham `location_id` **nullable**: `null` significa "vale para a organização
inteira" — é o que toda barbearia de unidade única já tem hoje, sem migração de dado
nenhuma. `appointments`/`open_slots`/`campaigns` não guardam `location_id` diretamente;
a unidade é sempre derivada do barbeiro (`barbers.location_id`). Páginas que listam
barbeiros/serviços/agenda ganham um seletor de unidade **só quando a organização tem
mais de uma** (`locations.length > 1`) — para quem tem uma unidade só, a UI não muda em
nada. Toda consulta de negócio nessas páginas filtra por `organization_id` e, se houver
seleção de unidade, por `location_id` também.

## Benchmark entre barbearias

`src/modules/benchmark/` é a **única** exceção à regra de isolamento por
`organization_id`. Regras estritas para esse módulo, e só ele:

- Só agregados (`avg`, `percentile_cont`, `count`) sobre todas as organizações — nunca
  uma linha por organização, nunca um `WHERE organization_id = outro`.
- O resultado exposto à UI é sempre um número (ou faixa) comparado ao da própria
  barbearia — nunca uma lista, nunca um nome de barbearia de outro tenant.
- Cache/memoização é permitido (o agregado muda pouco), mas a consulta em si nunca
  aceita um `organization_id` alheio como parâmetro.
- Qualquer novo uso cross-tenant tem que morar nesse módulo, não espalhar `SELECT ...
  FROM appointments` sem filtro pelo resto do código.

## Cobrança recorrente por cliente

Além da assinatura da barbearia (`src/modules/billing/`), o cliente final também pode
ter uma cobrança recorrente (pacote de cortes pago via Mercado Pago). Reaproveita os
mesmos padrões: `preapproval` por cliente, `MP_ACCESS_TOKEN` ausente = modo dev (ativa
direto, sem cobrança real), webhook único validado por assinatura HMAC. Fica em
`src/modules/packages/billing.ts`, separado da venda manual de pacote (que continua
existindo para quem cobra por fora).

## Push do navegador

Chaves VAPID opcionais: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
(`mailto:...`). Sem elas, o botão "Ativar notificações" some e o sino em
`/app/notifications` continua sendo o único aviso — nada quebra. Assinaturas ficam em
`push_subscriptions` (uma por navegador/aparelho, não por usuário — a mesma pessoa pode
ter vários). Envio via `web-push`; nunca falha a operação principal (é sempre
best-effort, como as outras integrações).

## Atendimento com serviço adicional (combo/upsell)

Em vez de modelar N serviços por atendimento, `appointments`/`open_slots` ganham
`addon_service_id` opcional (mais `addon_price_cents`/`addon_duration_min`, snapshot
como já se faz com `price_cents`). Cobre upsell na oferta e "adicionar barba" no
agendamento manual, sem precisar de uma tabela de junção `appointment_services`. Um
atendimento com mais de dois serviços continua sendo um serviço "combo" normal em
`services` (isso já funciona hoje, ex.: "Corte + Barba").

## Verificação de e-mail e log de auditoria

`src/modules/auth/email-verification.ts` segue o mesmo padrão de
`password-reset.ts`: hash do token salvo no banco, valor em claro só no e-mail,
TTL de 24h, uso único. Não bloqueia o uso do painel — só marca
`users.email_verified_at`; um banner em `src/app/app/layout.tsx` (só para o dono,
com link para reenviar) avisa quem ainda não confirmou.

Ações sensíveis (dinheiro, dado de cliente) chamam `logAudit()`
(`src/modules/audit/log.ts`), que nunca lança — é sempre best-effort, como as
outras integrações. Registro fica em `audit_log`, visível em `/app/audit`
(só dono). Novas ações sensíveis devem: (1) adicionar o caso a `AuditAction`,
(2) chamar `logAudit()` depois da mutação principal, (3) adicionar o rótulo em
`LABELS` na página de auditoria.

## Aviso de trial acabando

O banner no painel (`src/app/app/layout.tsx`) só alcança quem loga de volta.
`sendTrialReminders()` (`src/modules/email/trial-reminder.ts`, chamado pelo
`tick()`) manda um e-mail avisando quando faltam ≤3 dias para o trial acabar,
usando `subscriptions.trial_reminder_sent_at` para nunca avisar duas vezes —
mesmo padrão de "send-once" do alerta de risco de churn.

## Saúde da integração de WhatsApp

`whatsappLooksBroken()` (`src/modules/messaging/health.ts`) reaproveita o
`status` já gravado em `messages` por `sendMessage()`: se as últimas tentativas
de envio (pelo menos 2) falharam todas, um banner vermelho aparece para o dono
em `src/app/app/layout.tsx`, linkando para `/app/settings#integracoes`. Sem
contador novo, sem migração.
