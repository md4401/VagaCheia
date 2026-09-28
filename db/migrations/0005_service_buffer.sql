-- Buffer de limpeza/organização entre atendimentos, por serviço.
-- Ex.: 10 min depois de uma barba para higienizar a cadeira antes do próximo cliente.
ALTER TABLE services ADD COLUMN buffer_min smallint NOT NULL DEFAULT 0 CHECK (buffer_min >= 0);

-- Guardamos uma cópia no atendimento (como já fazemos com price_cents) para o
-- buffer valer o que era no momento do agendamento, mesmo que o serviço mude depois.
ALTER TABLE appointments ADD COLUMN buffer_min smallint NOT NULL DEFAULT 0 CHECK (buffer_min >= 0);

-- timestamptz + interval é apenas STABLE no Postgres (o intervalo pode ter
-- meses/dias, sensíveis a fuso/horário de verão) e por isso não pode ser
-- usado direto numa expressão de índice GiST. Como o buffer é sempre em
-- minutos — um deslocamento fixo de instante, sem ambiguidade de calendário —
-- é seguro declarar essa função como IMMUTABLE.
CREATE FUNCTION plus_minutes_immutable(ts timestamptz, minutes smallint) RETURNS timestamptz AS $$
  SELECT ts + (minutes::int * interval '1 minute');
$$ LANGUAGE sql IMMUTABLE PARALLEL SAFE;

-- A garantia real fica na própria constraint: o intervalo ocupado por um
-- atendimento passa a incluir o buffer de limpeza depois dele.
ALTER TABLE appointments DROP CONSTRAINT appointments_no_overlap;
ALTER TABLE appointments ADD CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
  barber_id WITH =,
  tstzrange(starts_at, plus_minutes_immutable(ends_at, buffer_min)) WITH &&
) WHERE (status IN ('scheduled', 'confirmed', 'completed'));
