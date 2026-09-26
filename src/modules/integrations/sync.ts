// Sincroniza atendimentos vindos de outro sistema de agenda (ou de uma planilha).
// Idempotente por (source, external_id): reenviar o mesmo item não duplica.
// Um cancelamento sincronizado dispara a recuperação da vaga como qualquer outro.
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { appointments, barbers, customers, openSlots, services } from "@/db/schema";
import { normalizePhone } from "@/lib/format";
import { addMinutes } from "@/lib/time";
import { cancelAppointment, setAppointmentOutcome } from "@/modules/appointments/service";
import { isOverlapViolation } from "@/modules/bookings/claim";
import { checkBarberLimit } from "@/modules/billing/service";
import { closeSlot } from "@/modules/campaigns/engine";
import { emit } from "@/modules/events";

export const externalAppointmentSchema = z.object({
  source: z.string().min(1).max(40).default("api"),
  external_id: z.string().min(1).max(200),
  starts_at: z.coerce.date(),
  status: z.enum(["scheduled", "confirmed", "completed", "cancelled", "no_show"]).default("scheduled"),
  barber: z.object({ external_id: z.string().optional(), name: z.string().min(1) }),
  service: z.object({
    external_id: z.string().optional(),
    name: z.string().min(1),
    duration_min: z.number().int().positive().optional(),
    price_cents: z.number().int().nonnegative().optional(),
  }),
  customer: z
    .object({
      name: z.string().min(1),
      phone: z.string().min(8),
      /** Só envie true se o cliente consentiu receber mensagens (LGPD). */
      opted_in: z.boolean().optional(),
    })
    .optional(),
  price_cents: z.number().int().nonnegative().optional(),
});

export type ExternalAppointment = z.infer<typeof externalAppointmentSchema>;
export type SyncResult =
  | { external_id: string; ok: true; action: "created" | "updated" | "cancelled" | "unchanged"; appointment_id: string | null; recovery_slot_id?: string | null }
  | { external_id: string; ok: false; error: string };

async function resolveBarber(db: Db, orgId: string, b: ExternalAppointment["barber"]) {
  if (b.external_id) {
    const [found] = await db.select().from(barbers).where(and(eq(barbers.organizationId, orgId), eq(barbers.externalId, b.external_id)));
    if (found) return found;
  }
  const [byName] = await db.select().from(barbers).where(and(eq(barbers.organizationId, orgId), sql`lower(${barbers.name}) = lower(${b.name})`));
  if (byName) {
    if (b.external_id && !byName.externalId) await db.update(barbers).set({ externalId: b.external_id }).where(eq(barbers.id, byName.id));
    return byName;
  }
  // Barbeiro novo vindo da integração respeita o limite do plano, como no painel.
  const limit = await checkBarberLimit(db, orgId);
  if (limit) throw new Error(limit);
  const [created] = await db.insert(barbers).values({ organizationId: orgId, name: b.name, externalId: b.external_id ?? null }).returning();
  return created;
}

async function resolveService(db: Db, orgId: string, s: ExternalAppointment["service"]) {
  if (s.external_id) {
    const [found] = await db.select().from(services).where(and(eq(services.organizationId, orgId), eq(services.externalId, s.external_id)));
    if (found) return found;
  }
  const [byName] = await db.select().from(services).where(and(eq(services.organizationId, orgId), sql`lower(${services.name}) = lower(${s.name})`));
  if (byName) return byName;
  if (!s.duration_min || s.price_cents === undefined) throw new Error(`serviço "${s.name}" não existe: envie duration_min e price_cents para criá-lo`);
  const [created] = await db
    .insert(services)
    .values({ organizationId: orgId, name: s.name, durationMin: s.duration_min, priceCents: s.price_cents, externalId: s.external_id ?? null })
    .returning();
  return created;
}

async function resolveCustomer(db: Db, orgId: string, c: ExternalAppointment["customer"]) {
  if (!c) return null;
  const phone = normalizePhone(c.phone);
  if (!phone) throw new Error(`telefone inválido: ${c.phone}`);
  const now = new Date();
  const [row] = await db
    .insert(customers)
    .values({ organizationId: orgId, name: c.name, phone, optedIn: c.opted_in ?? false, optedInAt: c.opted_in ? now : null })
    .onConflictDoUpdate({
      target: [customers.organizationId, customers.phone],
      // Nunca reativa quem pediu para sair; só registra opt-in novo.
      set: c.opted_in
        ? { optedIn: sql`${customers.optedOutAt} IS NULL`, optedInAt: sql`coalesce(${customers.optedInAt}, now())` }
        : { name: sql`${customers.name}` },
    })
    .returning({ id: customers.id });
  return row.id;
}

export async function syncAppointment(db: Db, orgId: string, input: ExternalAppointment, now = new Date()): Promise<SyncResult> {
  const base = { external_id: input.external_id };
  try {
    const barber = await resolveBarber(db, orgId, input.barber);
    const service = await resolveService(db, orgId, input.service);
    const customerId = await resolveCustomer(db, orgId, input.customer);
    const endsAt = addMinutes(input.starts_at, service.durationMin);

    const [existing] = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.organizationId, orgId),
          eq(appointments.externalSource, input.source),
          eq(appointments.externalId, input.external_id),
        ),
      );

    if (!existing) {
      if (input.status === "cancelled") return { ...base, ok: true, action: "unchanged", appointment_id: null };
      const [created] = await db
        .insert(appointments)
        .values({
          organizationId: orgId,
          barberId: barber.id,
          serviceId: service.id,
          customerId,
          startsAt: input.starts_at,
          endsAt,
          status: input.status,
          priceCents: input.price_cents ?? service.priceCents,
          externalSource: input.source,
          externalId: input.external_id,
        })
        .returning({ id: appointments.id });
      await emit(db, orgId, "integration.appointment_synced", { appointmentId: created.id, source: input.source, action: "created" });
      return { ...base, ok: true, action: "created", appointment_id: created.id };
    }

    // O sistema de origem "descancelou": reativa, desde que a vaga não tenha
    // sido preenchida por outro cliente nesse meio tempo.
    if (existing.status === "cancelled" && input.status !== "cancelled") {
      const [recovery] = await db
        .select()
        .from(openSlots)
        .where(and(eq(openSlots.organizationId, orgId), eq(openSlots.sourceAppointmentId, existing.id), eq(openSlots.status, "open")));
      if (recovery) await closeSlot(db, orgId, recovery.id, now);
      await db
        .update(appointments)
        .set({
          status: input.status,
          cancelledAt: null,
          startsAt: input.starts_at,
          endsAt,
          barberId: barber.id,
          serviceId: service.id,
          customerId,
        })
        .where(eq(appointments.id, existing.id));
      await emit(db, orgId, "integration.appointment_synced", { appointmentId: existing.id, source: input.source, action: "reactivated" });
      return { ...base, ok: true, action: "updated", appointment_id: existing.id };
    }

    if (input.status === "cancelled") {
      const slotId = await cancelAppointment(db, orgId, existing.id, { by: "customer", now });
      return { ...base, ok: true, action: "cancelled", appointment_id: existing.id, recovery_slot_id: slotId };
    }
    if ((input.status === "completed" || input.status === "no_show") && existing.status !== input.status) {
      await setAppointmentOutcome(db, orgId, existing.id, input.status);
      return { ...base, ok: true, action: "updated", appointment_id: existing.id };
    }
    const moved = existing.startsAt.getTime() !== input.starts_at.getTime() || existing.barberId !== barber.id || existing.serviceId !== service.id;
    if (moved && existing.status !== "cancelled") {
      await db
        .update(appointments)
        .set({ startsAt: input.starts_at, endsAt, barberId: barber.id, serviceId: service.id, customerId })
        .where(eq(appointments.id, existing.id));
      return { ...base, ok: true, action: "updated", appointment_id: existing.id };
    }
    return { ...base, ok: true, action: "unchanged", appointment_id: existing.id };
  } catch (err) {
    if (isOverlapViolation(err)) {
      return { ...base, ok: false, error: "conflito: o barbeiro já tem atendimento nesse horário (a vaga pode ter sido preenchida por outro cliente)" };
    }
    return { ...base, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
