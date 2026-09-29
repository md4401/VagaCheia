"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import type { Plan } from "@/db/schema";
import { str } from "@/lib/actions";
import { requireOwner } from "@/modules/auth/session";
import { logAudit } from "@/modules/audit/log";
import { cancelPreapproval, createPreapproval, mercadoPagoEnabled } from "@/modules/billing/mercadopago";
import { PLANS } from "@/modules/billing/plans";
import { getSubscription, updateSubscription } from "@/modules/billing/service";

export async function subscribeAction(form: FormData) {
  const { org, user } = await requireOwner();
  const plan = str(form, "plan") as Plan;
  if (!(plan in PLANS)) redirect("/app/billing?error=Plano inválido");

  if (!mercadoPagoEnabled()) {
    // Sem credenciais (dev/demo): ativa direto para dar para testar o fluxo.
    await updateSubscription(db, org.id, {
      plan,
      status: "active",
      provider: "dev",
      currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
    });
    redirect("/app/billing?activated=1");
  }

  let initPoint: string;
  try {
    const pre = await createPreapproval({ organizationId: org.id, plan, payerEmail: user.email, shopName: org.name });
    await updateSubscription(db, org.id, { plan, status: "pending", provider: "mercadopago", providerSubscriptionId: pre.id });
    initPoint = pre.init_point;
  } catch (err) {
    console.error("[billing]", err);
    redirect("/app/billing?error=Não foi possível falar com o Mercado Pago. Tente de novo em instantes.");
  }
  redirect(initPoint);
}

export async function cancelSubscriptionAction() {
  const { org, user } = await requireOwner();
  const sub = await getSubscription(db, org.id);
  if (sub?.provider === "mercadopago" && sub.providerSubscriptionId) {
    await cancelPreapproval(sub.providerSubscriptionId);
  }
  await updateSubscription(db, org.id, { status: "cancelled" });
  await logAudit(db, { organizationId: org.id, userId: user.id, action: "subscription.cancelled", entityType: "subscription", entityId: org.id });
  redirect("/app/billing");
}
