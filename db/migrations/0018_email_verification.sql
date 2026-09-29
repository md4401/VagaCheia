-- Verificação de e-mail no cadastro: não bloqueia o uso do painel (o dono
-- continua com o trial funcionando normalmente), mas garante que convites,
-- avisos de trial e reset de senha realmente chegam — hoje qualquer e-mail
-- digitado errado entra sem ninguém perceber.
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;

CREATE TABLE email_verification_tokens (
  id         text PRIMARY KEY, -- hash do token, mesmo padrão de password_reset_tokens
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_verification_tokens_user_idx ON email_verification_tokens(user_id);
