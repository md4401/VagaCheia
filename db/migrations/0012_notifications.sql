-- "Visto por último" para o sino de notificações (substitui push real, que
-- exigiria infraestrutura de service worker/VAPID que o projeto não tem).
ALTER TABLE users ADD COLUMN notifications_seen_at timestamptz;
