-- VagaCheia — esquema inicial.
-- Toda tabela de negócio carrega organization_id; o isolamento entre
-- barbearias é garantido na camada de aplicação (ver src/lib/tenant.ts).

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE organizations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  slug         text NOT NULL UNIQUE,
  timezone     text NOT NULL DEFAULT 'America/Sao_Paulo',
  -- Janela em que mensagens proativas podem ser enviadas (hora local).
  send_from_hour smallint NOT NULL DEFAULT 8,
  send_until_hour smallint NOT NULL DEFAULT 21,
  -- Expediente usado para calcular capacidade/ocupação da agenda.
  open_hour    smallint NOT NULL DEFAULT 9,
  close_hour   smallint NOT NULL DEFAULT 20,
  work_days    smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6}', -- 0 = domingo
  -- Número da barbearia na WhatsApp Cloud API (roteia webhooks para a org).
  whatsapp_phone_number_id text UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE barbers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  phone           text,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX barbers_org_idx ON barbers(organization_id);

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  email           text NOT NULL UNIQUE,
  password_hash   text NOT NULL,
  role            text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'barber')),
  barber_id       uuid REFERENCES barbers(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id          text PRIMARY KEY, -- sha256 do token do cookie
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE services (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  duration_min    integer NOT NULL CHECK (duration_min > 0),
  price_cents     integer NOT NULL CHECK (price_cents >= 0),
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX services_org_idx ON services(organization_id);

CREATE TABLE customers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  phone           text NOT NULL, -- E.164 sem "+", ex.: 5511999990000
  -- LGPD / política do WhatsApp: só recebe ofertas quem aceitou.
  opted_in        boolean NOT NULL DEFAULT false,
  opted_in_at     timestamptz,
  opted_out_at    timestamptz,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, phone)
);

CREATE TABLE appointments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  barber_id       uuid NOT NULL REFERENCES barbers(id),
  customer_id     uuid REFERENCES customers(id),
  service_id      uuid NOT NULL REFERENCES services(id),
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'scheduled'
                  CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled', 'no_show')),
  price_cents     integer NOT NULL,
  -- De onde veio: agenda normal, campanha de recuperação ou lista de espera.
  source          text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'recovery', 'waitlist')),
  campaign_id     uuid,
  -- Para recuperação: 'reactivation' = cliente atrasado/sumido (receita incremental);
  -- 'advance' = cliente que provavelmente viria em breve (só antecipou).
  recovery_kind   text CHECK (recovery_kind IN ('reactivation', 'advance')),
  confirmation_requested_at timestamptz,
  confirmed_at    timestamptz,
  cancelled_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  -- A garantia real contra reserva dupla: dois atendimentos ativos do mesmo
  -- barbeiro nunca podem se sobrepor, independente de locks na aplicação.
  CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
    barber_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status IN ('scheduled', 'confirmed', 'completed'))
);
CREATE INDEX appointments_org_start_idx ON appointments(organization_id, starts_at);
CREATE INDEX appointments_customer_idx ON appointments(customer_id, starts_at);

-- Uma vaga aberta: surgiu de um cancelamento ou foi marcada manualmente.
CREATE TABLE open_slots (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  barber_id       uuid NOT NULL REFERENCES barbers(id),
  service_id      uuid NOT NULL REFERENCES services(id),
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  price_cents     integer NOT NULL,
  origin          text NOT NULL CHECK (origin IN ('cancellation', 'manual')),
  source_appointment_id uuid REFERENCES appointments(id),
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'expired', 'closed')),
  filled_appointment_id uuid REFERENCES appointments(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  filled_at       timestamptz
);
CREATE INDEX open_slots_org_idx ON open_slots(organization_id, starts_at);

CREATE TABLE waitlist_entries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_id     uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  barber_id       uuid REFERENCES barbers(id), -- null = qualquer barbeiro
  service_id      uuid REFERENCES services(id), -- null = qualquer serviço
  window_start    timestamptz NOT NULL,
  window_end      timestamptz NOT NULL,
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'fulfilled', 'cancelled')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (window_end > window_start)
);
CREATE INDEX waitlist_org_idx ON waitlist_entries(organization_id, status, window_end);

CREATE TABLE campaigns (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  open_slot_id    uuid NOT NULL UNIQUE REFERENCES open_slots(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'running'
                  CHECK (status IN ('running', 'filled', 'exhausted', 'expired', 'cancelled')),
  current_wave    integer NOT NULL DEFAULT 0,
  next_wave_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  ended_at        timestamptz
);
CREATE INDEX campaigns_due_idx ON campaigns(status, next_wave_at);

ALTER TABLE appointments
  ADD CONSTRAINT appointments_campaign_fk FOREIGN KEY (campaign_id) REFERENCES campaigns(id);

CREATE TABLE offers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  campaign_id     uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  customer_id     uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  wave            integer NOT NULL,
  score           real NOT NULL,
  score_breakdown jsonb NOT NULL DEFAULT '{}',
  recovery_kind   text NOT NULL CHECK (recovery_kind IN ('reactivation', 'advance')),
  from_waitlist   boolean NOT NULL DEFAULT false,
  token           text NOT NULL UNIQUE,
  status          text NOT NULL DEFAULT 'sent'
                  CHECK (status IN ('sent', 'clicked', 'accepted', 'lost', 'declined', 'expired')),
  sent_at         timestamptz NOT NULL DEFAULT now(),
  clicked_at      timestamptz,
  responded_at    timestamptz,
  UNIQUE (campaign_id, customer_id)
);
CREATE INDEX offers_customer_idx ON offers(customer_id, sent_at);

CREATE TABLE messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  customer_id     uuid REFERENCES customers(id) ON DELETE CASCADE,
  direction       text NOT NULL CHECK (direction IN ('out', 'in')),
  kind            text NOT NULL,
  body            text NOT NULL,
  -- Botões de resposta rápida enviados junto (id + título).
  buttons         jsonb NOT NULL DEFAULT '[]',
  provider        text NOT NULL,
  provider_message_id text,
  status          text NOT NULL DEFAULT 'sent',
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_customer_idx ON messages(customer_id, created_at);
CREATE UNIQUE INDEX messages_provider_id_idx ON messages(provider_message_id) WHERE provider_message_id IS NOT NULL;

-- Trilha de eventos: cancelamento → campanha → mensagem → clique → reserva → receita.
CREATE TABLE events (
  id              bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type            text NOT NULL,
  data            jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_org_idx ON events(organization_id, created_at);
