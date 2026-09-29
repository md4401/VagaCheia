-- Cobrança recorrente real por cliente: assinatura de pacote de cortes via
-- Mercado Pago (preapproval), separada da venda manual em customer_packages.
-- A cada renovação aprovada, o webhook credita um novo customer_packages
-- com o mesmo total_cuts/price_cents — a venda manual continua funcionando
-- para quem não usa cobrança automática.
CREATE TABLE customer_package_subscriptions (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_id              uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  total_cuts               integer NOT NULL CHECK (total_cuts > 0),
  price_cents              integer NOT NULL CHECK (price_cents >= 0),
  payer_email              text NOT NULL,
  status                   text NOT NULL DEFAULT 'pending',
  provider                 text NOT NULL DEFAULT 'mercadopago',
  provider_subscription_id text,
  current_period_end       timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_package_subscriptions_customer_idx ON customer_package_subscriptions(customer_id);
-- No máximo uma assinatura ativa/pendente por cliente por vez.
CREATE UNIQUE INDEX customer_package_subscriptions_active_idx
  ON customer_package_subscriptions(customer_id)
  WHERE status IN ('pending', 'active');
