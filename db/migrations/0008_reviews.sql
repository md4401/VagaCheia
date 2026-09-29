-- Avaliação real pós-atendimento: pedida por WhatsApp depois do corte,
-- respondida com um número de 1 a 5. Sem dado fabricado — só existe se o
-- cliente responder de verdade.
CREATE TABLE reviews (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  appointment_id  uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  customer_id     uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  barber_id       uuid NOT NULL REFERENCES barbers(id),
  rating          smallint CHECK (rating BETWEEN 1 AND 5),
  comment         text,
  requested_at    timestamptz NOT NULL DEFAULT now(),
  submitted_at    timestamptz,
  UNIQUE (appointment_id)
);
CREATE INDEX reviews_org_submitted_idx ON reviews(organization_id, submitted_at);
CREATE INDEX reviews_barber_idx ON reviews(barber_id);
CREATE INDEX reviews_customer_pending_idx ON reviews(customer_id, requested_at) WHERE submitted_at IS NULL;
