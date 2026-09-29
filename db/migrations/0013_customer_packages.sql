-- Pacote pré-pago de cortes: versão leve de "assinatura do cliente final",
-- sem gateway de pagamento — o dono já recebe o pagamento do pacote fora do
-- app (como já faz com qualquer atendimento avulso). O app só controla o
-- saldo de usos, não é livro-caixa: não mexe em price_cents de atendimentos.
CREATE TABLE customer_packages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_id     uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  total_cuts      integer NOT NULL CHECK (total_cuts > 0),
  used_cuts       integer NOT NULL DEFAULT 0 CHECK (used_cuts >= 0),
  price_cents     integer NOT NULL CHECK (price_cents >= 0),
  purchased_at    timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz,
  CHECK (used_cuts <= total_cuts)
);
CREATE INDEX customer_packages_customer_idx ON customer_packages(customer_id, purchased_at);
