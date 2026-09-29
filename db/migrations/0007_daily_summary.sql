-- Resumo diário por e-mail (fechamento de caixa do dia), opt-in por usuário.
-- Não é por WhatsApp: o dono não tem número cadastrado no sistema e o WhatsApp
-- Business API não permite mensagem proativa fora de um template aprovado —
-- e-mail é o canal real disponível para isso hoje.
ALTER TABLE users ADD COLUMN daily_summary_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE organizations ADD COLUMN last_daily_summary_at timestamptz;
