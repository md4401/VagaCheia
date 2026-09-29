"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { str } from "@/lib/actions";
import { normalizePhone } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";
import { logAudit } from "@/modules/audit/log";
import { anonymizeCustomer } from "@/modules/customers/privacy";
import { sendMessage } from "@/modules/messaging";
import { sellPackage } from "@/modules/packages/service";
import { cancelPackageSubscription, startPackageSubscription } from "@/modules/packages/billing";
import { parseDateKey, zonedTime } from "@/lib/time";

export async function updateCustomerAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const name = str(form, "name");
  const phone = normalizePhone(str(form, "phone"));
  const notes = str(form, "notes");
  const birthday = str(form, "birthday");
  if (!name || !phone) redirect(`/app/customers/${id}?error=Informe nome e telefone válido (com DDD)`);
  try {
    await db
      .update(customers)
      .set({ name, phone, notes: notes || null, birthday: birthday || null })
      .where(and(eq(customers.id, id), eq(customers.organizationId, org.id), isNull(customers.deletedAt)));
  } catch (err) {
    const code = (err as { code?: string; cause?: { code?: string } }).cause?.code ?? (err as { code?: string }).code;
    if (code !== "23505") throw err;
    redirect(`/app/customers/${id}?error=Já existe outro cliente com esse telefone`);
  }
  revalidatePath(`/app/customers/${id}`);
  revalidatePath("/app/customers");
  redirect(`/app/customers/${id}?saved=1`);
}

export async function sendManualMessageAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const text = str(form, "text");
  const [customer] = await db.select().from(customers).where(and(eq(customers.id, id), eq(customers.organizationId, org.id), isNull(customers.deletedAt)));
  if (!customer || !text) redirect(`/app/customers/${id}?error=Escreva uma mensagem`);
  await sendMessage(db, {
    organizationId: org.id,
    customerId: customer.id,
    kind: "manual",
    message: { to: customer.phone, body: text, buttons: [], fromPhoneNumberId: org.whatsappPhoneNumberId },
  });
  revalidatePath(`/app/customers/${id}`);
  redirect(`/app/customers/${id}?sent=1`);
}

export async function sellPackageAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const totalCuts = Math.round(Number(str(form, "totalCuts")));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  if (!(totalCuts > 0) || !(priceCents >= 0)) {
    redirect(`/app/customers/${id}?error=Informe uma quantidade de cortes (>0) e um preço válidos`);
  }
  const expiresRaw = str(form, "expiresAt");
  const expiresDay = expiresRaw ? parseDateKey(expiresRaw) : null;
  const expiresAt = expiresDay ? zonedTime(expiresDay.year, expiresDay.month, expiresDay.day, 23, 59, org.timezone) : null;
  await sellPackage(db, org.id, { customerId: id, totalCuts, priceCents, expiresAt });
  revalidatePath(`/app/customers/${id}`);
  redirect(`/app/customers/${id}?packageSold=1`);
}

export async function startPackageBillingAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const totalCuts = Math.round(Number(str(form, "totalCuts")));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  const payerEmail = str(form, "payerEmail");
  if (!(totalCuts > 0) || !(priceCents >= 0) || !payerEmail) {
    redirect(`/app/customers/${id}?error=Informe cortes, preço e e-mail do cliente válidos`);
  }
  const { initPoint } = await startPackageSubscription(db, {
    organizationId: org.id,
    customerId: id,
    totalCuts,
    priceCents,
    payerEmail,
    shopName: org.name,
  });
  revalidatePath(`/app/customers/${id}`);
  redirect(initPoint ?? `/app/customers/${id}?billingActivated=1`);
}

export async function cancelPackageBillingAction(form: FormData) {
  const { org } = await requireOwner();
  const customerId = str(form, "customerId");
  const subscriptionId = str(form, "subscriptionId");
  await cancelPackageSubscription(db, org.id, subscriptionId);
  revalidatePath(`/app/customers/${customerId}`);
  redirect(`/app/customers/${customerId}`);
}

export async function deleteCustomerAction(form: FormData) {
  const { org, user } = await requireOwner();
  const id = str(form, "id");
  await anonymizeCustomer(db, org.id, id, new Date());
  await logAudit(db, { organizationId: org.id, userId: user.id, action: "customer.anonymized", entityType: "customer", entityId: id });
  revalidatePath("/app/customers");
  redirect("/app/customers?deleted=1");
}
