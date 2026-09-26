-- Cobrança, visão do barbeiro, integrações, grupo de controle e relatórios.

-- Assinatura da barbearia (1 por organização).
CREATE TABLE subscriptions (
  organization_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  plan            text NOT NULL DEFAULT 'pro' CHECK (plan IN ('start', 'pro', 'business')),
  status          text NOT NULL DEFAULT 'trialing'
                  CHECK (status IN ('trialing', 'pending', 'active', 'past_due', 'cancelled')),
  trial_ends_at   timestamptz NOT NULL DEFAULT now() + interval '30 days',
  current_period_end timestamptz,
  provider        text,
  provider_subscription_id text UNIQUE,
  updated_at      timestamptz NOT NULL DEFAULT now()
);
INSERT INTO subscriptions (organization_id) SELECT id FROM organizations ON CONFLICT DO NOTHING;

-- Grupo de controle: % de clientes que nunca recebem ofertas, para medir
-- o efeito real (receita incremental) comparando com quem recebe.
ALTER TABLE organizations
  ADD COLUMN holdout_percent smallint NOT NULL DEFAULT 0 CHECK (holdout_percent BETWEEN 0 AND 50),
  -- A comparação só vale a partir daqui (antes disso ninguém foi excluído).
  ADD COLUMN holdout_started_at timestamptz,
  ADD COLUMN last_weekly_report_at timestamptz;

-- Integrações: chave de API por barbearia para sistemas de agenda externos.
CREATE TABLE api_keys (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  key_prefix      text NOT NULL,          -- primeiros caracteres, para identificar na tela
  key_hash        text NOT NULL UNIQUE,   -- sha256 da chave; a chave em claro nunca é salva
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_used_at    timestamptz,
  revoked_at      timestamptz
);

-- Atendimentos vindos de sistemas externos (Trinks, AppBarber, planilha...).
ALTER TABLE appointments
  ADD COLUMN external_source text,
  ADD COLUMN external_id text;
CREATE UNIQUE INDEX appointments_external_idx
  ON appointments(organization_id, external_source, external_id)
  WHERE external_id IS NOT NULL;

-- Clientes e barbeiros externos também são casados por id de origem.
ALTER TABLE barbers ADD COLUMN external_id text;
CREATE UNIQUE INDEX barbers_external_idx ON barbers(organization_id, external_id) WHERE external_id IS NOT NULL;
ALTER TABLE services ADD COLUMN external_id text;
CREATE UNIQUE INDEX services_external_idx ON services(organization_id, external_id) WHERE external_id IS NOT NULL;

-- Barbeiro pode avisar vagas pelo WhatsApp ("vagou 16h"): casa pelo telefone.
CREATE UNIQUE INDEX barbers_phone_idx ON barbers(organization_id, phone) WHERE phone IS NOT NULL;

-- Telefone do destinatário/remetente em cada mensagem (inclui barbeiros,
-- que não são clientes).
ALTER TABLE messages ADD COLUMN phone text;
CREATE INDEX messages_phone_idx ON messages(organization_id, phone, created_at);
