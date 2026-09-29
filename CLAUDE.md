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
