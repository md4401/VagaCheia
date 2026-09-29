"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { redirectWithError, str } from "@/lib/actions";
import { normalizePhone } from "@/lib/format";
import { parseDateKey, zonedTime } from "@/lib/time";
import {
  DomainError,
  cancelAppointment,
  createAppointment,
  openManualSlot,
  rescheduleAppointment,
  setAppointmentOutcome,
} from "@/modules/appointments/service";
import { requireOwner } from "@/modules/auth/session";
import { closeSlot } from "@/modules/campaigns/engine";

function back(form: FormData) {
  const date = str(form, "date");
  return `/app/agenda${date ? `?date=${date}` : ""}`;
}

function parseStart(form: FormData, tz: string) {
  const day = parseDateKey(str(form, "date"));
  const m = str(form, "time").match(/^(\d{1,2}):(\d{2})$/);
  if (!day || !m) throw new DomainError("Data ou horário inválido");
  return zonedTime(day.year, day.month, day.day, Number(m[1]), Number(m[2]), tz);
}

export async function createAppointmentAction(form: FormData) {
  const { org } = await requireOwner();
  try {
    let customerId: string | null = null;
    const rawCustomer = str(form, "customer");
    if (rawCustomer) {
      const phone = normalizePhone(rawCustomer);
      if (!phone) throw new DomainError("Escolha um cliente da lista (ou deixe em branco para avulso)");
      const [c] = await db
        .select({ id: customers.id })
        .from(customers)
        .where(and(eq(customers.organizationId, org.id), eq(customers.phone, phone)));
      if (!c) throw new DomainError("Cliente não encontrado — cadastre em Clientes primeiro");
      customerId = c.id;
    }
    await createAppointment(db, org.id, {
      barberId: str(form, "barberId"),
      serviceId: str(form, "serviceId"),
      customerId,
      startsAt: parseStart(form, org.timezone),
      addonServiceId: str(form, "addonServiceId") || null,
    });
  } catch (err) {
    redirectWithError(back(form), err);
  }
  revalidatePath("/app/agenda");
  redirect(back(form));
}

export async function openSlotAction(form: FormData) {
  const { org } = await requireOwner();
  try {
    await openManualSlot(db, org.id, {
      barberId: str(form, "barberId"),
      serviceId: str(form, "serviceId"),
      startsAt: parseStart(form, org.timezone),
    });
  } catch (err) {
    redirectWithError(back(form), err);
  }
  revalidatePath("/app");
  redirect(back(form));
}

export async function cancelAppointmentAction(form: FormData) {
  const { org } = await requireOwner();
  await cancelAppointment(db, org.id, str(form, "id"), { by: "shop", recover: str(form, "recover") !== "no" });
  revalidatePath("/app");
  redirect(back(form));
}

export async function outcomeAction(form: FormData) {
  const { org } = await requireOwner();
  const outcome = str(form, "outcome") === "no_show" ? "no_show" : "completed";
  await setAppointmentOutcome(db, org.id, str(form, "id"), outcome);
  redirect(back(form));
}

export async function closeSlotAction(form: FormData) {
  const { org } = await requireOwner();
  await closeSlot(db, org.id, str(form, "id"));
  redirect(back(form));
}

export async function rescheduleAction(form: FormData) {
  const { org } = await requireOwner();
  const back = `/app/agenda?date=${str(form, "date")}`;
  try {
    const day = parseDateKey(str(form, "newDate"));
    const m = str(form, "time").match(/^(\d{1,2}):(\d{2})$/);
    if (!day || !m) throw new DomainError("Data ou horário inválido");
    await rescheduleAppointment(db, org.id, str(form, "id"), {
      startsAt: zonedTime(day.year, day.month, day.day, Number(m[1]), Number(m[2]), org.timezone),
      barberId: str(form, "barberId") || undefined,
    });
  } catch (err) {
    redirectWithError(back, err);
  }
  revalidatePath("/app");
  redirect(`/app/agenda?date=${str(form, "newDate")}&moved=1`);
}
