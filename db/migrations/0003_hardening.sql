-- Segurança, LGPD, portal do cliente e ajustes de estados.

-- Recuperação de senha (token guardado só como hash).
CREATE TABLE password_reset_tokens (
  id          text PRIMARY KEY, -- sha256 do token enviado por e-mail
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Limite de tentativas (login, cadastro, reset) por chave, em janela fixa.
CREATE TABLE rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL
);

-- Portal do cliente ("Meus horários"): link pessoal sem senha.
ALTER TABLE customers
  ADD COLUMN portal_token text UNIQUE,
  -- LGPD: cliente excluído é anonimizado (o histórico de receita continua válido).
  ADD COLUMN deleted_at timestamptz;
UPDATE customers
  SET portal_token = translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_')
  WHERE portal_token IS NULL;
ALTER TABLE customers
  ALTER COLUMN portal_token SET NOT NULL,
  ALTER COLUMN portal_token SET DEFAULT translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_');

-- Oferta cujo envio falhou (número inválido, erro na API) não conta como enviada.
ALTER TABLE offers DROP CONSTRAINT offers_status_check;
ALTER TABLE offers ADD CONSTRAINT offers_status_check
  CHECK (status IN ('sent', 'clicked', 'accepted', 'lost', 'declined', 'expired', 'failed'));

-- Pedidos de lista de espera cuja janela passou.
ALTER TABLE waitlist_entries DROP CONSTRAINT waitlist_entries_status_check;
ALTER TABLE waitlist_entries ADD CONSTRAINT waitlist_entries_status_check
  CHECK (status IN ('active', 'fulfilled', 'cancelled', 'expired'));

-- Desempenho do ranking com bases grandes.
CREATE INDEX customers_eligible_idx ON customers(organization_id) WHERE opted_in AND deleted_at IS NULL;
CREATE INDEX appointments_customer_status_idx ON appointments(customer_id, status, starts_at);
CREATE INDEX sessions_expires_idx ON sessions(expires_at);
