-- Feed iCal somente-leitura por barbeiro (assina no Google/Apple Calendar).
ALTER TABLE barbers ADD COLUMN calendar_token text UNIQUE;
UPDATE barbers SET calendar_token = translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_') WHERE calendar_token IS NULL;
ALTER TABLE barbers
  ALTER COLUMN calendar_token SET NOT NULL,
  ALTER COLUMN calendar_token SET DEFAULT translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_');
