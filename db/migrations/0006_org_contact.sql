-- Contato/endereço da barbearia, exibido no portal do cliente (/c/[token]).
-- Opcional e preenchido pelo dono: nada aqui é inventado pela aplicação.
ALTER TABLE organizations ADD COLUMN contact_phone text;
ALTER TABLE organizations ADD COLUMN address text;
