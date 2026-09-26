// "Meus horários": o cliente vê e cancela os próprios horários por um link
// pessoal (sem cadastro/senha). Cancelar pelo link abre a vaga para recuperação.
import { and, desc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import type { Db } from "@/db";
import { appointments, barbers, customers, organizations, services } from "@/db/schema";
import { cancelAppointment } from "@/modules/appointments/service";
import { emit } from "@/modules/events";

export async function getPortal(db: Db, token: string, now = new Date()) {
  const [row] = await db
    .select({ customer: customers, org: organizations })
    .from(customers)
    .innerJoin(organizations, eq(organizations.id, customers.organizationId))
    .where(and(eq(customers.portalToken, token), isNull(customers.deletedAt)));
  if (!row) return null;
  const base = db
    .select({ appt: appointments, barber: barbers.name, service: services.name })
    .from(appointments)
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(services, eq(services.id, appointments.serviceId));
  const upcoming = await base
    .where(
      and(
        eq(appointments.customerId, row.customer.id),
        gte(appointments.startsAt, now),
        inArray(appointments.status, ["scheduled", "confirmed"]),
      ),
    )
    .orderBy(appointments.startsAt);
  const history = await db
    .select({ appt: appointments, barber: barbers.name, service: services.name })
    .from(appointments)
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(and(eq(appointments.customerId, row.customer.id), lt(appointments.startsAt, now)))
    .orderBy(desc(appointments.startsAt))
    .limit(20);
  return { ...row, upcoming, history };
}

/** Cancela um horário do próprio cliente. Retorna false se não for dele / já passou. */
export async function cancelFromPortal(db: Db, token: string, appointmentId: string, now = new Date()) {
  const [row] = await db
    .select({ appt: appointments, customer: customers })
    .from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .where(and(eq(appointments.id, appointmentId), eq(customers.portalToken, token), isNull(customers.deletedAt)));
  if (!row || row.appt.startsAt <= now) return false;
  await cancelAppointment(db, row.customer.organizationId, row.appt.id, { by: "customer", now });
  return true;
}

export async function setOffersConsent(db: Db, token: string, optedIn: boolean, now = new Date()) {
  const [customer] = await db
    .update(customers)
    .set(optedIn ? { optedIn: true, optedInAt: now, optedOutAt: null } : { optedIn: false, optedOutAt: now })
    .where(and(eq(customers.portalToken, token), isNull(customers.deletedAt)))
    .returning();
  if (customer) {
    await emit(db, customer.organizationId, optedIn ? "customer.opted_in" : "customer.opted_out", { customerId: customer.id, via: "portal" });
  }
}
