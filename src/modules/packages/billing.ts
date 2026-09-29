// Cobrança recorrente real de pacote de cortes, por cliente (não por
// barbearia). Espelha src/modules/billing/service.ts + mercadopago.ts, mas
// mantém tabela e external_reference próprios (prefixo "pkg:") para não se
// misturar com a assinatura de plano da barbearia.
import { eq } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { customerPackageSubscriptions, type SubscriptionStatus } from "@/db/schema";
import { cancelPreapproval, createCustomerPackagePreapproval, mercadoPagoEnabled } from "@/modules/billing/mercadopago";
import { sellPackage } from "./service";

export async function getPackageSubscription(db: DbOrTx, customerId: string) {
  const [sub] = await db
    .select()
    .from(customerPackageSubscriptions)
    .where(eq(customerPackageSubscriptions.customerId, customerId));
  return sub ?? null;
}

/** Cria a assinatura e, sem Mercado Pago configurado, já ativa e credita o primeiro pacote (modo dev/demo). */
export async function startPackageSubscription(
  db: Db,
  input: { organizationId: string; customerId: string; totalCuts: number; priceCents: number; payerEmail: string; shopName: string },
) {
  const [sub] = await db
    .insert(customerPackageSubscriptions)
    .values({
      organizationId: input.organizationId,
      customerId: input.customerId,
      totalCuts: input.totalCuts,
      priceCents: input.priceCents,
      payerEmail: input.payerEmail,
    })
    .returning();

  if (!mercadoPagoEnabled()) {
    const periodEnd = new Date(Date.now() + 30 * 86_400_000);
    await db
      .update(customerPackageSubscriptions)
      .set({ status: "active", provider: "dev", currentPeriodEnd: periodEnd, updatedAt: new Date() })
      .where(eq(customerPackageSubscriptions.id, sub.id));
    await sellPackage(db, input.organizationId, {
      customerId: input.customerId,
      totalCuts: input.totalCuts,
      priceCents: input.priceCents,
      expiresAt: periodEnd,
    });
    return { initPoint: null };
  }

  const pre = await createCustomerPackagePreapproval({
    subscriptionId: sub.id,
    payerEmail: input.payerEmail,
    shopName: input.shopName,
    totalCuts: input.totalCuts,
    priceCents: input.priceCents,
  });
  await db
    .update(customerPackageSubscriptions)
    .set({ providerSubscriptionId: pre.id, updatedAt: new Date() })
    .where(eq(customerPackageSubscriptions.id, sub.id));
  return { initPoint: pre.init_point };
}

export async function cancelPackageSubscription(db: Db, subscriptionId: string) {
  const [sub] = await db
    .select()
    .from(customerPackageSubscriptions)
    .where(eq(customerPackageSubscriptions.id, subscriptionId));
  if (!sub) return;
  if (sub.provider === "mercadopago" && sub.providerSubscriptionId) {
    await cancelPreapproval(sub.providerSubscriptionId);
  }
  await db
    .update(customerPackageSubscriptions)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(customerPackageSubscriptions.id, subscriptionId));
}

/**
 * Chamado pelo webhook a cada mudança de status da assinatura. Quando o
 * período avança (next_payment_date novo em relação ao que já tínhamos),
 * credita um novo pacote — é assim que a cobrança "recorrente" vira uso
 * recorrente, mês a mês, sem duplicar crédito no mesmo período.
 */
export async function applyPackagePayment(
  db: Db,
  subscriptionId: string,
  status: SubscriptionStatus,
  nextPaymentDate: string | null,
) {
  const [sub] = await db
    .select()
    .from(customerPackageSubscriptions)
    .where(eq(customerPackageSubscriptions.id, subscriptionId));
  if (!sub) return;

  const newPeriodEnd = nextPaymentDate ? new Date(nextPaymentDate) : null;
  const isNewPeriod =
    status === "active" &&
    (!sub.currentPeriodEnd || (newPeriodEnd && newPeriodEnd.getTime() !== sub.currentPeriodEnd.getTime()));

  await db
    .update(customerPackageSubscriptions)
    .set({ status, currentPeriodEnd: newPeriodEnd, updatedAt: new Date() })
    .where(eq(customerPackageSubscriptions.id, subscriptionId));

  if (isNewPeriod) {
    await sellPackage(db, sub.organizationId, {
      customerId: sub.customerId,
      totalCuts: sub.totalCuts,
      priceCents: sub.priceCents,
      expiresAt: newPeriodEnd,
    });
  }
}
