// "Meus horários": o cliente vê e cancela os próprios horários por um link
// pessoal (sem cadastro/senha). Cancelar pelo link abre a vaga para recuperação.
import { and, desc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import type { Db } from "@/db";
import { appointments, barbers, customers, organizations, services, waitlistEntries } from "@/db/schema";
import { cancelAppointment, DomainError, rescheduleAppointment } from "@/modules/appointments/service";
import { emit } from "@/modules/events";
import { parseDateKey, zonedTime } from "@/lib/time";
import { addDefaultWaitlist } from "@/modules/waitlist/service";
import { packageSummary } from "@/modules/packages/service";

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
  const [onWaitlist] = await db
    .select({ id: waitlistEntries.id })
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.customerId, row.customer.id),
        eq(waitlistEntries.status, "active"),
        gte(waitlistEntries.windowEnd, now),
      ),
    )
    .limit(1);
  const pkg = await packageSummary(db, row.customer.id, now);
  return { ...row, upcoming, history, onWaitlist: Boolean(onWaitlist), activePackage: pkg.active };
}

/** Cliente pede para ser avisado se abrir qualquer horário nos próximos 7 dias. */
export async function joinWaitlistFromPortal(db: Db, token: string, now = new Date()) {
  const [customer] = await db.select().from(customers).where(and(eq(customers.portalToken, token), isNull(customers.deletedAt)));
  if (!customer) return false;
  await addDefaultWaitlist(db, customer.organizationId, { customerId: customer.id, barberId: null }, now);
  return true;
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

/** Remarca um horário do próprio cliente, mantendo o mesmo barbeiro. */
export async function rescheduleFromPortal(
  db: Db,
  token: string,
  appointmentId: string,
  input: { date: string; time: string },
  now = new Date(),
) {
  const [row] = await db
    .select({ appt: appointments, customer: customers, org: organizations })
    .from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(organizations, eq(organizations.id, customers.organizationId))
    .where(and(eq(appointments.id, appointmentId), eq(customers.portalToken, token), isNull(customers.deletedAt)));
  if (!row || row.appt.startsAt <= now) throw new DomainError("Esse horário não pode mais ser remarcado");
  const day = parseDateKey(input.date);
  const m = input.time.match(/^(\d{1,2}):(\d{2})$/);
  if (!day || !m) throw new DomainError("Data ou horário inválido");
  const startsAt = zonedTime(day.year, day.month, day.day, Number(m[1]), Number(m[2]), row.org.timezone);
  await rescheduleAppointment(db, row.customer.organizationId, row.appt.id, { startsAt }, now);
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
