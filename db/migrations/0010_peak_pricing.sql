-- Preço de horário de pico: opcional, por serviço. Fora da janela configurada
-- (ou se não configurado) vale o preço normal do serviço.
ALTER TABLE services ADD COLUMN peak_start_hour smallint CHECK (peak_start_hour BETWEEN 0 AND 23);
ALTER TABLE services ADD COLUMN peak_end_hour smallint CHECK (peak_end_hour BETWEEN 1 AND 24);
ALTER TABLE services ADD COLUMN peak_price_cents integer CHECK (peak_price_cents >= 0);
