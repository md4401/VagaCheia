-- Multi-unidade: uma organização pode ter várias unidades. location_id é
-- nullable em barbers/services — null significa "vale pra organização
-- inteira", o que preserva o comportamento atual de quem tem uma unidade só
-- sem precisar migrar dado nenhum. appointments/open_slots/campaigns não
-- guardam location_id: a unidade é sempre derivada do barbeiro.
CREATE TABLE locations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            text NOT NULL,
  address         text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX locations_organization_idx ON locations(organization_id);

ALTER TABLE barbers ADD COLUMN location_id uuid REFERENCES locations(id) ON DELETE SET NULL;
ALTER TABLE services ADD COLUMN location_id uuid REFERENCES locations(id) ON DELETE SET NULL;
