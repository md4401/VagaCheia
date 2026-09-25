"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { str } from "@/lib/actions";
import { normalizePhone } from "@/lib/format";
import { requireUser } from "@/modules/auth/session";
import { importCustomers } from "@/modules/customers/service";

export async function addCustomerAction(form: FormData) {
  const { org } = await requireUser();
  const phone = normalizePhone(str(form, "phone"));
  const name = str(form, "name");
  if (!phone || !name) redirect("/app/customers?error=Informe nome e telefone válido (com DDD)");
  const optedIn = form.get("optedIn") === "on";
  await db
    .insert(customers)
    .values({ organizationId: org.id, name, phone, optedIn, optedInAt: optedIn ? new Date() : null })
    .onConflictDoNothing();
  revalidatePath("/app/customers");
  redirect("/app/customers");
}

export async function importCustomersAction(form: FormData) {
  const { org } = await requireUser();
  const result = await importCustomers(db, org.id, str(form, "list"), form.get("optedIn") === "on");
  redirect(`/app/customers?imported=${result.imported}&invalid=${result.invalid}`);
}

export async function toggleOptInAction(form: FormData) {
  const { org } = await requireUser();
  const on = str(form, "value") === "on";
  const now = new Date();
  await db
    .update(customers)
    .set(on ? { optedIn: true, optedInAt: now, optedOutAt: null } : { optedIn: false, optedOutAt: now })
    .where(and(eq(customers.id, str(form, "id")), eq(customers.organizationId, org.id)));
  revalidatePath("/app/customers");
}
