@AGENTS.md

# VagaCheia

- Idioma do produto e dos textos: português (Brasil). Código em inglês, comentários em português.
- Schema: `db/migrations/*.sql` é a fonte da verdade; `src/db/schema.ts` espelha. Nova mudança = nova migration numerada.
- Toda consulta de negócio filtra por `organization_id` (isolamento entre barbearias).
- Ordem de locks fixa: campanha → vaga → ofertas (evita deadlock em `claimOffer`).
- Trabalho assíncrono passa por `src/modules/tick.ts` e precisa ser idempotente.
- Checks: `npm run lint && npm run typecheck && npm test` (precisa de Postgres; ver README).
- Papéis: páginas de gestão usam `requireOwner()`; o barbeiro só acessa `/app/me` e `/app/account`.
- Integrações externas (Mercado Pago, Resend, PostHog, Sentry, WhatsApp) são opcionais: sem chave, viram no-op ou modo dev.
- E2E: `npm run db:reset && npm run db:seed`, depois `ENABLE_DEV_INBOX=1 npm start` e `npx playwright test`.
- Formulários: use `SubmitButton`/`SubmitLink` (src/components/submit-button.tsx) — desabilitam durante o envio e aceitam `confirm` para ações destrutivas.
