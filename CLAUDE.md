@AGENTS.md

# VagaCheia

- Idioma do produto e dos textos: português (Brasil). Código em inglês, comentários em português.
- Schema: `db/migrations/*.sql` é a fonte da verdade; `src/db/schema.ts` espelha. Nova mudança = nova migration numerada.
- Toda consulta de negócio filtra por `organization_id` (isolamento entre barbearias).
- Ordem de locks fixa: campanha → vaga → ofertas (evita deadlock em `claimOffer`).
- Trabalho assíncrono passa por `src/modules/tick.ts` e precisa ser idempotente.
- Checks: `npm run lint && npm run typecheck && npm test` (precisa de Postgres; ver README).
