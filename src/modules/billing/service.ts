import { eq, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { barbers, subscriptions, type Plan, type SubscriptionStatus } from "@/db/schema";
import { emit } from "@/modules/events";
import { isEntitled, PLANS } from "./plans";

export async function getSubscription(db: DbOrTx, organizationId: string) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, organizationId));
  return sub ?? null;
}

export async function ensureSubscription(db: DbOrTx, organizationId: string) {
  await db
    .insert(subscriptions)
    .values({ organizationId, trialEndsAt: new Date(Date.now() + 30 * 86_400_000) })
    .onConflictDoNothing();
}

export async function orgIsEntitled(db: DbOrTx, organizationId: string, now = new Date()) {
  return isEntitled(await getSubscription(db, organizationId), now);
}

/** Limite de barbeiros ativos do plano. Retorna mensagem de erro ou null. */
export async function checkBarberLimit(db: DbOrTx, organizationId: string) {
  const sub = await getSubscription(db, organizationId);
  const max = PLANS[sub?.plan ?? "pro"].maxBarbers;
  if (max === null) return null;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(barbers)
    .where(sql`${barbers.organizationId} = ${organizationId} AND ${barbers.active}`);
  return n >= max ? `O plano ${PLANS[sub?.plan ?? "pro"].name} permite até ${max} barbeiros ativos. Mude de plano em Assinatura.` : null;
}

export async function updateSubscription(
  db: Db,
  organizationId: string,
  patch: Partial<{ plan: Plan; status: SubscriptionStatus; currentPeriodEnd: Date | null; provider: string; providerSubscriptionId: string }>,
) {
  await db
    .update(subscriptions)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(subscriptions.organizationId, organizationId));
  await emit(db, organizationId, "subscription.updated", { ...patch });
}
