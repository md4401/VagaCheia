// Push real do navegador (opcional). Sem VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY,
// pushEnabled() é false, o botão de ativar some em Minha conta e nada aqui é
// chamado — o sino em /app/notifications continua funcionando sozinho.
import webpush from "web-push";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { pushSubscriptions, users } from "@/db/schema";

export function pushEnabled() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

let configured = false;
function ensureConfigured() {
  if (configured) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:contato@vagacheia.com.br",
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  configured = true;
}

export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

export async function saveSubscription(db: Db, organizationId: string, userId: string, sub: PushSubscriptionInput) {
  await db
    .insert(pushSubscriptions)
    .values({ organizationId, userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth })
    .onConflictDoNothing({ target: pushSubscriptions.endpoint });
}

export async function removeSubscription(db: Db, endpoint: string) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export type PushPayload = { title: string; body: string; url?: string };

/** Manda push para todos os aparelhos de um usuário. Nunca lança — best-effort, como as outras integrações. */
export async function sendPushToUser(db: Db, userId: string, payload: PushPayload) {
  if (!pushEnabled()) return;
  ensureConfigured();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
      );
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        // Assinatura expirada/revogada pelo navegador: limpa.
        await removeSubscription(db, sub.endpoint);
      } else {
        console.error("[push] falha ao enviar:", err);
      }
    }
  }
}

/** Avisa o barbeiro dono de uma vaga que ela acabou de ser preenchida. */
export async function notifyBarberSlotFilled(
  db: Db,
  organizationId: string,
  barberId: string,
  payload: PushPayload,
) {
  const owner = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.organizationId, organizationId), eq(users.barberId, barberId)));
  for (const u of owner) await sendPushToUser(db, u.id, payload);
}
