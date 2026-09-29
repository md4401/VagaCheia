"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { str } from "@/lib/actions";
import { normalizePhone } from "@/lib/format";
import { parseDateKey, zonedTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { addToWaitlist, cancelWaitlistEntry, updateWaitlistEntry } from "@/modules/waitlist/service";

export async function addWaitlistAction(form: FormData) {
  const { org } = await requireOwner();
  const phone = normalizePhone(str(form, "customer"));
  const day = parseDateKey(str(form, "date"));
  const [fromH, fromM] = str(form, "from").split(":").map(Number);
  const [toH, toM] = str(form, "to").split(":").map(Number);
  const [customer] = phone
    ? await db.select().from(customers).where(and(eq(customers.organizationId, org.id), eq(customers.phone, phone)))
    : [];
  if (!customer || !day || Number.isNaN(fromH) || Number.isNaN(toH)) {
    redirect("/app/waitlist?error=Escolha um cliente da lista, a data e a faixa de horário");
  }
  const windowStart = zonedTime(day.year, day.month, day.day, fromH, fromM || 0, org.timezone);
  const windowEnd = zonedTime(day.year, day.month, day.day, toH, toM || 0, org.timezone);
  if (windowEnd <= windowStart) redirect("/app/waitlist?error=O fim precisa ser depois do início");
  await addToWaitlist(db, org.id, {
    customerId: customer.id,
    barberId: str(form, "barberId") || null,
    serviceId: null,
    windowStart,
    windowEnd,
  });
  revalidatePath("/app/waitlist");
  redirect("/app/waitlist");
}

export async function editWaitlistAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const day = parseDateKey(str(form, "date"));
  const [fromH, fromM] = str(form, "from").split(":").map(Number);
  const [toH, toM] = str(form, "to").split(":").map(Number);
  if (!day || Number.isNaN(fromH) || Number.isNaN(toH)) {
    redirect("/app/waitlist?error=Escolha a data e a faixa de horário");
  }
  const windowStart = zonedTime(day.year, day.month, day.day, fromH, fromM || 0, org.timezone);
  const windowEnd = zonedTime(day.year, day.month, day.day, toH, toM || 0, org.timezone);
  if (windowEnd <= windowStart) redirect("/app/waitlist?error=O fim precisa ser depois do início");
  await updateWaitlistEntry(db, org.id, id, { barberId: str(form, "barberId") || null, windowStart, windowEnd });
  revalidatePath("/app/waitlist");
  redirect("/app/waitlist");
}

export async function cancelWaitlistAction(form: FormData) {
  const { org } = await requireOwner();
  await cancelWaitlistEntry(db, org.id, str(form, "id"));
  revalidatePath("/app/waitlist");
}
