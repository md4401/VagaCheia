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

export async function updateCustomerAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const name = str(form, "name");
  const phone = normalizePhone(str(form, "phone"));
  const notes = str(form, "notes");
  if (!name || !phone) redirect(`/app/customers/${id}?error=Informe nome e telefone válido (com DDD)`);
  try {
    await db
      .update(customers)
      .set({ name, phone, notes: notes || null })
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

export async function deleteCustomerAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  await anonymizeCustomer(db, org.id, id, new Date());
  revalidatePath("/app/customers");
  redirect("/app/customers?deleted=1");
}
