-- Personalização adicional: aniversário do cliente, horário/comissão/meta/foto
-- por barbeiro, categoria e ordem dos serviços, foto e preferência de e-mail do usuário.

ALTER TABLE customers ADD COLUMN birthday date;

-- work_days/open_hour/close_hour em branco = usa o expediente da barbearia (organizations).
ALTER TABLE barbers
  ADD COLUMN work_days smallint[],
  ADD COLUMN open_hour smallint,
  ADD COLUMN close_hour smallint,
  ADD COLUMN commission_percent smallint NOT NULL DEFAULT 0,
  ADD COLUMN monthly_goal_cents integer,
  ADD COLUMN photo_url text;

ALTER TABLE services
  ADD COLUMN category text,
  ADD COLUMN sort_order integer NOT NULL DEFAULT 0;

ALTER TABLE users
  ADD COLUMN photo_url text,
  ADD COLUMN weekly_email_enabled boolean NOT NULL DEFAULT true;
