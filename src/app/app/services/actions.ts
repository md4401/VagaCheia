"use server";

import { and, eq, not } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { services } from "@/db/schema";
import { str } from "@/lib/actions";
import { requireOwner } from "@/modules/auth/session";

export async function addServiceAction(form: FormData) {
  const { org } = await requireOwner();
  const name = str(form, "name");
  const durationMin = Number(str(form, "duration"));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  if (name && durationMin > 0 && priceCents >= 0) {
    await db.insert(services).values({ organizationId: org.id, name, durationMin, priceCents });
  }
  revalidatePath("/app/services");
}

export async function updateServiceAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const name = str(form, "name");
  const durationMin = Number(str(form, "duration"));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  if (!name || !(durationMin > 0) || !(priceCents >= 0)) {
    redirect("/app/services?error=Preencha nome, duração (>0) e preço (>=0) válidos");
  }
  await db
    .update(services)
    .set({ name, durationMin, priceCents })
    .where(and(eq(services.id, id), eq(services.organizationId, org.id)));
  revalidatePath("/app/services");
}

export async function duplicateServiceAction(form: FormData) {
  const { org } = await requireOwner();
  const [original] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, str(form, "id")), eq(services.organizationId, org.id)));
  if (original) {
    await db.insert(services).values({
      organizationId: org.id,
      name: `${original.name} (cópia)`,
      durationMin: original.durationMin,
      priceCents: original.priceCents,
    });
  }
  revalidatePath("/app/services");
}

export async function toggleServiceAction(form: FormData) {
  const { org } = await requireOwner();
  await db
    .update(services)
    .set({ active: not(services.active) })
    .where(and(eq(services.id, str(form, "id")), eq(services.organizationId, org.id)));
  revalidatePath("/app/services");
}
