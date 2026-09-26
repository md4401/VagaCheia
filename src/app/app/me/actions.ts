"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { appointments } from "@/db/schema";
import { redirectWithError, str } from "@/lib/actions";
import { parseDateKey, zonedTime } from "@/lib/time";
import { DomainError, cancelAppointment, openManualSlot, setAppointmentOutcome } from "@/modules/appointments/service";
import { requireUser } from "@/modules/auth/session";

async function requireBarber() {
  const current = await requireUser();
  if (!current.user.barberId) redirect("/app");
  return { ...current, barberId: current.user.barberId };
}

/** Só age em atendimentos do próprio barbeiro. */
async function ownAppointment(orgId: string, barberId: string, id: string) {
  const [a] = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(eq(appointments.id, id), eq(appointments.organizationId, orgId), eq(appointments.barberId, barberId)));
  return a ?? null;
}

export async function barberOpenSlotAction(form: FormData) {
  const { org, barberId } = await requireBarber();
  const back = `/app/me?date=${str(form, "date")}`;
  try {
    const day = parseDateKey(str(form, "date"));
    const m = str(form, "time").match(/^(\d{1,2}):(\d{2})$/);
    if (!day || !m) throw new DomainError("Horário inválido");
    await openManualSlot(db, org.id, {
      barberId,
      serviceId: str(form, "serviceId"),
      startsAt: zonedTime(day.year, day.month, day.day, Number(m[1]), Number(m[2]), org.timezone),
    });
  } catch (err) {
    redirectWithError(back, err);
  }
  redirect(`${back}&opened=1`);
}

export async function barberOutcomeAction(form: FormData) {
  const { org, barberId } = await requireBarber();
  const appt = await ownAppointment(org.id, barberId, str(form, "id"));
  if (appt) {
    const outcome = str(form, "outcome");
    if (outcome === "cancel") await cancelAppointment(db, org.id, appt.id, { by: "shop" });
    else await setAppointmentOutcome(db, org.id, appt.id, outcome === "no_show" ? "no_show" : "completed");
  }
  redirect(`/app/me?date=${str(form, "date")}`);
}
