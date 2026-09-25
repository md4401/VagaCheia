"use server";

import { and, eq, not } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { barbers, services } from "@/db/schema";
import { str } from "@/lib/actions";
import { requireUser } from "@/modules/auth/session";

export async function addBarberAction(form: FormData) {
  const { org } = await requireUser();
  const name = str(form, "name");
  if (name) await db.insert(barbers).values({ organizationId: org.id, name });
  revalidatePath("/app/barbers");
}

export async function toggleBarberAction(form: FormData) {
  const { org } = await requireUser();
  await db
    .update(barbers)
    .set({ active: not(barbers.active) })
    .where(and(eq(barbers.id, str(form, "id")), eq(barbers.organizationId, org.id)));
  revalidatePath("/app/barbers");
}

export async function addServiceAction(form: FormData) {
  const { org } = await requireUser();
  const name = str(form, "name");
  const durationMin = Number(str(form, "duration"));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  if (name && durationMin > 0 && priceCents >= 0) {
    await db.insert(services).values({ organizationId: org.id, name, durationMin, priceCents });
  }
  revalidatePath("/app/services");
}

export async function toggleServiceAction(form: FormData) {
  const { org } = await requireUser();
  await db
    .update(services)
    .set({ active: not(services.active) })
    .where(and(eq(services.id, str(form, "id")), eq(services.organizationId, org.id)));
  revalidatePath("/app/services");
}
