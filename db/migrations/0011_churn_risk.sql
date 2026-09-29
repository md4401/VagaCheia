-- Controla o intervalo entre e-mails de "sinal de risco de churn" (evita reenviar a cada tick).
ALTER TABLE organizations ADD COLUMN last_churn_risk_email_at timestamptz;
