import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { appointments, barbers, openSlots, organizations, services } from "@/db/schema";

/** Vaga + dados de exibição (barbeiro, serviço, barbearia). */
export async function getSlotContext(db: DbOrTx, slotId: string) {
  const [row] = await db
    .select({ slot: openSlots, barber: barbers, service: services, org: organizations })
    .from(openSlots)
    .innerJoin(barbers, eq(barbers.id, openSlots.barberId))
    .innerJoin(services, eq(services.id, openSlots.serviceId))
    .innerJoin(organizations, eq(organizations.id, openSlots.organizationId))
    .where(eq(openSlots.id, slotId));
  return row ?? null;
}

export type SlotContext = NonNullable<Awaited<ReturnType<typeof getSlotContext>>>;

/**
 * Há atendimento ativo ou vaga aberta sobrepondo esse intervalo?
 * `bufferMin` é o buffer de limpeza do serviço sendo agendado: o intervalo
 * ocupado por ele passa a incluir esse tempo depois do fim (mesma lógica da
 * exclusion constraint `appointments_no_overlap`). O buffer de atendimentos
 * já existentes também é respeitado (coluna `appointments.buffer_min`).
 */
export async function hasConflict(
  db: DbOrTx,
  organizationId: string,
  barberId: string,
  startsAt: Date,
  endsAt: Date,
  bufferMin = 0,
) {
  const paddedEndsAt = new Date(endsAt.getTime() + bufferMin * 60_000);
  const [appt] = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.organizationId, organizationId),
        eq(appointments.barberId, barberId),
        inArray(appointments.status, ["scheduled", "confirmed", "completed"]),
        lt(appointments.startsAt, paddedEndsAt),
        sql`${appointments.endsAt} + (${appointments.bufferMin} * interval '1 minute') > ${startsAt.toISOString()}::timestamptz`,
      ),
    )
    .limit(1);
  if (appt) return "appointment" as const;
  const [slot] = await db
    .select({ id: openSlots.id })
    .from(openSlots)
    .where(
      and(
        eq(openSlots.organizationId, organizationId),
        eq(openSlots.barberId, barberId),
        eq(openSlots.status, "open"),
        lt(openSlots.startsAt, endsAt),
        gt(openSlots.endsAt, startsAt),
      ),
    )
    .limit(1);
  return slot ? ("open_slot" as const) : null;
}
