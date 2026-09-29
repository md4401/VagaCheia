"use server";

import { and, asc, desc, eq, not } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { services } from "@/db/schema";
import { str } from "@/lib/actions";
import { requireOwner } from "@/modules/auth/session";
import { logAudit } from "@/modules/audit/log";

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
  const { org, user } = await requireOwner();
  const id = str(form, "id");
  const name = str(form, "name");
  const durationMin = Number(str(form, "duration"));
  const priceCents = Math.round(Number(str(form, "price").replace(",", ".")) * 100);
  const category = str(form, "category");
  const bufferMin = Math.max(0, Number(str(form, "bufferMin")) || 0);
  if (!name || !(durationMin > 0) || !(priceCents >= 0)) {
    redirect("/app/services?error=Preencha nome, duração (>0) e preço (>=0) válidos");
  }
  const peakStartRaw = str(form, "peakStartHour");
  const peakEndRaw = str(form, "peakEndHour");
  const peakPriceRaw = str(form, "peakPrice");
  const peakFieldsFilled = [peakStartRaw, peakEndRaw, peakPriceRaw].filter((v) => v !== "").length;
  let peakStartHour: number | null = null;
  let peakEndHour: number | null = null;
  let peakPriceCents: number | null = null;
  if (peakFieldsFilled > 0) {
    if (peakFieldsFilled < 3) {
      redirect("/app/services?error=Preencha as três faixas de horário de pico, ou deixe todas em branco");
    }
    peakStartHour = Number(peakStartRaw);
    peakEndHour = Number(peakEndRaw);
    peakPriceCents = Math.round(Number(peakPriceRaw.replace(",", ".")) * 100);
    if (
      !(peakStartHour >= 0 && peakStartHour <= 23) ||
      !(peakEndHour >= 1 && peakEndHour <= 24) ||
      !(peakPriceCents >= 0)
    ) {
      redirect("/app/services?error=Horário de pico inválido");
    }
  }
  const locationId = str(form, "locationId");
  const [before] = await db.select({ priceCents: services.priceCents }).from(services).where(and(eq(services.id, id), eq(services.organizationId, org.id)));
  await db
    .update(services)
    .set({
      name,
      durationMin,
      priceCents,
      category: category || null,
      bufferMin,
      peakStartHour,
      peakEndHour,
      peakPriceCents,
      locationId: locationId || null,
    })
    .where(and(eq(services.id, id), eq(services.organizationId, org.id)));
  if (before && before.priceCents !== priceCents) {
    await logAudit(db, {
      organizationId: org.id,
      userId: user.id,
      action: "service.price_changed",
      entityType: "service",
      entityId: id,
      metadata: { from: before.priceCents, to: priceCents },
    });
  }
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
      peakStartHour: original.peakStartHour,
      peakEndHour: original.peakEndHour,
      peakPriceCents: original.peakPriceCents,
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
