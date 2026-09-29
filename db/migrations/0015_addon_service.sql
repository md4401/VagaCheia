-- Serviço adicional opcional no atendimento (upsell na oferta, ou "adicionar
-- barba" no agendamento manual) — sem modelar N serviços por atendimento.
-- Snapshot de preço/duração como já se faz com price_cents/buffer_min: o
-- upsell vale o que era no momento, mesmo que o serviço mude depois.
ALTER TABLE appointments ADD COLUMN addon_service_id uuid REFERENCES services(id);
ALTER TABLE appointments ADD COLUMN addon_price_cents integer CHECK (addon_price_cents IS NULL OR addon_price_cents >= 0);
ALTER TABLE appointments ADD COLUMN addon_duration_min integer CHECK (addon_duration_min IS NULL OR addon_duration_min > 0);

ALTER TABLE open_slots ADD COLUMN addon_service_id uuid REFERENCES services(id);
ALTER TABLE open_slots ADD COLUMN addon_price_cents integer CHECK (addon_price_cents IS NULL OR addon_price_cents >= 0);
ALTER TABLE open_slots ADD COLUMN addon_duration_min integer CHECK (addon_duration_min IS NULL OR addon_duration_min > 0);
