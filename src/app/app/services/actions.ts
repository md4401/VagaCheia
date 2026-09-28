"use server";

import { and, asc, desc, eq, not } from "drizzle-orm";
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
  const category = str(form, "category");
  const bufferMin = Math.max(0, Number(str(form, "bufferMin")) || 0);
  if (name && durationMin > 0 && priceCents >= 0) {
    const [top] = await db
      .select({ maxOrder: services.sortOrder })
      .from(services)
      .where(eq(services.organizationId, org.id))
      .orderBy(desc(services.sortOrder))
      .limit(1);
    await db.insert(services).values({ organizationId: org.id, name, durationMin, priceCents, category: category || null, bufferMin, sortOrder: (top?.maxOrder ?? 0) + 1 });
  }
  revalidatePath("/app/services");
}

export async function updateServiceAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const name = str(form, "name");
  const durationMin = Number(str(form, "duration"));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  const category = str(form, "category");
  const bufferMin = Math.max(0, Number(str(form, "bufferMin")) || 0);
  if (!name || !(durationMin > 0) || !(priceCents >= 0)) {
    redirect("/app/services?error=Preencha nome, duração (>0) e preço (>=0) válidos");
  }
  await db
    .update(services)
    .set({ name, durationMin, priceCents, category: category || null, bufferMin })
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
      category: original.category,
      bufferMin: original.bufferMin,
      sortOrder: original.sortOrder,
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

/** Troca a ordem com o vizinho (acima/abaixo) na listagem. */
export async function moveServiceAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const direction = str(form, "direction");
  const rows = await db
    .select({ id: services.id, sortOrder: services.sortOrder })
    .from(services)
    .where(eq(services.organizationId, org.id))
    .orderBy(asc(services.sortOrder), asc(services.name));
  const index = rows.findIndex((r) => r.id === id);
  const swapWith = direction === "up" ? rows[index - 1] : rows[index + 1];
  if (index === -1 || !swapWith) return;
  const current = rows[index];
  await db.transaction(async (tx) => {
    await tx.update(services).set({ sortOrder: swapWith.sortOrder }).where(eq(services.id, current.id));
    await tx.update(services).set({ sortOrder: current.sortOrder }).where(eq(services.id, swapWith.id));
  });
  revalidatePath("/app/services");
}
