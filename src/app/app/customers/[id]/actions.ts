"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { str } from "@/lib/actions";
import { normalizePhone } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";
import { anonymizeCustomer } from "@/modules/customers/privacy";
import { sendMessage } from "@/modules/messaging";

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

export async function deleteCustomerAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  await anonymizeCustomer(db, org.id, id, new Date());
  revalidatePath("/app/customers");
  redirect("/app/customers?deleted=1");
}
