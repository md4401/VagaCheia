-- Aviso de trial acabando: flag de "já mandei" pra não reenviar todo tick,
-- mesmo padrão de organizations.last_churn_risk_email_at.
ALTER TABLE subscriptions ADD COLUMN trial_reminder_sent_at timestamptz;
