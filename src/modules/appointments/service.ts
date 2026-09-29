import { and, eq, gt, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import type { Db } from "@/db";
import { appointments, barbers, customers, openSlots, organizations, services } from "@/db/schema";
import { nextSendTime } from "@/lib/send-window";
import { addMinutes } from "@/lib/time";
import { orgIsEntitled } from "@/modules/billing/service";
import { isOverlapViolation } from "@/modules/bookings/claim";
import { startCampaign } from "@/modules/campaigns/engine";
import { emit } from "@/modules/events";
import { sendMessage } from "@/modules/messaging";
import { confirmationRequestMessage } from "@/modules/messaging/copy";
import { MIN_LEAD_MIN } from "@/modules/ranking/waves";
import { resolveServicePrice } from "@/modules/appointments/pricing";
import { extendEndsAt, extendPrice, resolveAddon } from "@/modules/appointments/addon";
import { portalUrl } from "@/lib/urls";
import { requestReview } from "@/modules/reviews/service";
import { consumePackageCredit } from "@/modules/packages/service";
import { hasConflict } from "@/modules/slots";

export class DomainError extends Error {}

async function getService(db: Db, organizationId: string, serviceId: string) {
  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.organizationId, organizationId)));
  if (!service) throw new DomainError("Serviço não encontrado");
  return service;
}

async function assertBarber(db: Db, organizationId: string, barberId: string) {
  const [barber] = await db
    .select({ id: barbers.id })
    .from(barbers)
    .where(and(eq(barbers.id, barberId), eq(barbers.organizationId, organizationId)));
  if (!barber) throw new DomainError("Barbeiro não encontrado");
}

async function getTimezone(db: Db, organizationId: string) {
  const [org] = await db.select({ timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return org?.timezone ?? "America/Sao_Paulo";
}

export async function createAppointment(
  db: Db,
  organizationId: string,
  input: {
    barberId: string;
    serviceId: string;
    customerId: string | null;
    startsAt: Date;
    status?: "scheduled" | "completed";
    addonServiceId?: string | null;
  },
) {
  await assertBarber(db, organizationId, input.barberId);
  const service = await getService(db, organizationId, input.serviceId);
  if (input.customerId) {
    const [c] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, input.customerId), eq(customers.organizationId, organizationId)));
    if (!c) throw new DomainError("Cliente não encontrado");
  }
  const addon = await resolveAddon(db, organizationId, input.addonServiceId);
  const endsAt = extendEndsAt(addMinutes(input.startsAt, service.durationMin), addon);
  const priceCents = extendPrice(resolveServicePrice(service, input.startsAt, await getTimezone(db, organizationId)), addon);
  try {
    return await db.transaction(async (tx) => {
      // Marcar por fora um horário que estava em campanha fecha a vaga.
      const overlapping = await tx
        .select({ id: openSlots.id })
        .from(openSlots)
        .where(
          and(
            eq(openSlots.organizationId, organizationId),
            eq(openSlots.barberId, input.barberId),
            eq(openSlots.status, "open"),
            lt(openSlots.startsAt, endsAt),
            gt(openSlots.endsAt, input.startsAt),
          ),
        );
      for (const s of overlapping) {
        await tx.update(openSlots).set({ status: "closed" }).where(eq(openSlots.id, s.id));
      }
      const [appointment] = await tx
        .insert(appointments)
        .values({
          organizationId,
          barberId: input.barberId,
          serviceId: service.id,
          customerId: input.customerId,
          startsAt: input.startsAt,
          endsAt,
          priceCents,
          bufferMin: service.bufferMin,
          addonServiceId: addon?.addonServiceId ?? null,
          addonPriceCents: addon?.addonPriceCents ?? null,
          addonDurationMin: addon?.addonDurationMin ?? null,
          status: input.status ?? "scheduled",
        })
        .returning();
      await emit(tx, organizationId, "appointment.created", { appointmentId: appointment.id });
      return appointment;
    });
  } catch (err) {
    if (isOverlapViolation(err)) throw new DomainError("Esse barbeiro já tem atendimento nesse horário");
    throw err;
  }
}

/**
 * Cancela o atendimento. Se ainda houver tempo, a vaga vira uma campanha de
 * recuperação automaticamente — é o coração do produto.
 */
export async function cancelAppointment(
  db: Db,
  organizationId: string,
  appointmentId: string,
  opts: { by: "shop" | "customer"; now?: Date; recover?: boolean } = { by: "shop" },
) {
  const now = opts.now ?? new Date();
  const slotId = await db.transaction(async (tx) => {
    const [appt] = await tx
      .select()
      .from(appointments)
      .where(and(eq(appointments.id, appointmentId), eq(appointments.organizationId, organizationId)))
      .for("update");
    if (!appt || !["scheduled", "confirmed"].includes(appt.status)) return null;
    await tx.update(appointments).set({ status: "cancelled", cancelledAt: now }).where(eq(appointments.id, appt.id));
    await emit(tx, organizationId, "appointment.cancelled", { appointmentId: appt.id, by: opts.by });

    const leadMin = (appt.startsAt.getTime() - now.getTime()) / 60_000;
    if (opts.recover === false || leadMin < MIN_LEAD_MIN) return null;
    const [slot] = await tx
      .insert(openSlots)
      .values({
        organizationId,
        barberId: appt.barberId,
        serviceId: appt.serviceId,
        startsAt: appt.startsAt,
        endsAt: appt.endsAt,
        priceCents: appt.priceCents,
        origin: "cancellation",
        sourceAppointmentId: appt.id,
      })
      .returning();
    await emit(tx, organizationId, "slot.opened", { slotId: slot.id, appointmentId: appt.id, origin: "cancellation" });
    return slot.id;
  });
  if (slotId) await startCampaign(db, slotId, now);
  return slotId;
}

/** Dono marca um horário livre para o sistema tentar preencher. */
export async function openManualSlot(
  db: Db,
  organizationId: string,
  input: { barberId: string; serviceId: string; startsAt: Date },
  now = new Date(),
) {
  await assertBarber(db, organizationId, input.barberId);
  const service = await getService(db, organizationId, input.serviceId);
  const endsAt = addMinutes(input.startsAt, service.durationMin);
  if ((input.startsAt.getTime() - now.getTime()) / 60_000 < MIN_LEAD_MIN) {
    throw new DomainError(`A vaga precisa começar daqui a pelo menos ${MIN_LEAD_MIN} minutos`);
  }
  if (await hasConflict(db, organizationId, input.barberId, input.startsAt, endsAt, service.bufferMin)) {
    throw new DomainError("Já existe atendimento ou vaga aberta nesse horário");
  }
  const priceCents = resolveServicePrice(service, input.startsAt, await getTimezone(db, organizationId));
  const [slot] = await db
    .insert(openSlots)
    .values({
      organizationId,
      barberId: input.barberId,
      serviceId: service.id,
      startsAt: input.startsAt,
      endsAt,
      priceCents,
      origin: "manual",
    })
    .returning();
  await emit(db, organizationId, "slot.opened", { slotId: slot.id, origin: "manual" });
  await startCampaign(db, slot.id, now);
  return slot;
}

export async function setAppointmentOutcome(
  db: Db,
  organizationId: string,
  appointmentId: string,
  outcome: "completed" | "no_show",
) {
  const [appt] = await db
    .update(appointments)
    .set({ status: outcome })
    .where(
      and(
        eq(appointments.id, appointmentId),
        eq(appointments.organizationId, organizationId),
        inArray(appointments.status, ["scheduled", "confirmed"]),
      ),
    )
    .returning();
  if (appt) {
    await emit(db, organizationId, outcome === "completed" ? "appointment.completed" : "appointment.no_show", { appointmentId });
    if (outcome === "completed" && appt.customerId) {
      await requestReview(db, organizationId, appt.id);
      await consumePackageCredit(db, appt.customerId);
    }
  }
  return appt ?? null;
}

export async function confirmAppointment(db: Db, organizationId: string, appointmentId: string, now = new Date()) {
  const [appt] = await db
    .update(appointments)
    .set({ status: "confirmed", confirmedAt: now })
    .where(
      and(
        eq(appointments.id, appointmentId),
        eq(appointments.organizationId, organizationId),
        eq(appointments.status, "scheduled"),
      ),
    )
    .returning();
  if (appt) await emit(db, organizationId, "appointment.confirmed", { appointmentId });
  return appt ?? null;
}

/** Pede confirmação entre 2h e 3h antes: transforma no-show em cancelamento com antecedência. */
export const CONFIRM_WINDOW_MIN = { from: 120, to: 180 } as const;

export async function sendConfirmationRequests(db: Db, now = new Date(), scope: { organizationId?: string } = {}) {
  const rows = await db
    .select({ appt: appointments, customer: customers, barber: barbers, service: services, org: organizations })
    .from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(organizations, eq(organizations.id, appointments.organizationId))
    .where(
      and(
        eq(appointments.status, "scheduled"),
        isNull(appointments.confirmationRequestedAt),
        gte(appointments.startsAt, addMinutes(now, CONFIRM_WINDOW_MIN.from)),
        lte(appointments.startsAt, addMinutes(now, CONFIRM_WINDOW_MIN.to)),
        eq(customers.optedIn, true),
        isNull(customers.optedOutAt),
        scope.organizationId ? eq(appointments.organizationId, scope.organizationId) : undefined,
      ),
    )
    .limit(200);

  let sent = 0;
  for (const { appt, customer, barber, service, org } of rows) {
    if (nextSendTime(now, org) > now) continue;
    if (!(await orgIsEntitled(db, org.id, now))) continue;
    const [claimed] = await db
      .update(appointments)
      .set({ confirmationRequestedAt: now })
      .where(and(eq(appointments.id, appt.id), isNull(appointments.confirmationRequestedAt)))
      .returning({ id: appointments.id });
    if (!claimed) continue; // outro worker pegou
    await sendMessage(db, {
      organizationId: org.id,
      customerId: customer.id,
      kind: "confirmation_request",
      message: {
        ...confirmationRequestMessage(customer.phone, {
          appointmentId: appt.id,
          customerName: customer.name,
          barberName: barber.name,
          serviceName: service.name,
          priceCents: appt.priceCents,
          startsAt: appt.startsAt,
          timezone: org.timezone,
          shopName: org.name,
          portalLink: portalUrl(customer.portalToken),
        }),
        fromPhoneNumberId: org.whatsappPhoneNumberId,
      },
    });
    sent++;
  }
  return sent;
}

/**
 * Remarca um atendimento. Se o horário antigo ainda estiver no futuro (com
 * antecedência mínima), ele vira vaga e entra em recuperação automaticamente.
 */
export async function rescheduleAppointment(
  db: Db,
  organizationId: string,
  appointmentId: string,
  input: { startsAt: Date; barberId?: string },
  now = new Date(),
) {
  if (input.barberId) await assertBarber(db, organizationId, input.barberId);
  let freed: { barberId: string; serviceId: string; startsAt: Date; endsAt: Date; priceCents: number; bufferMin: number; id: string } | null = null;
  try {
    freed = await db.transaction(async (tx) => {
      const [appt] = await tx
        .select()
        .from(appointments)
        .where(and(eq(appointments.id, appointmentId), eq(appointments.organizationId, organizationId)))
        .for("update");
      if (!appt || !["scheduled", "confirmed"].includes(appt.status)) throw new DomainError("Esse atendimento não pode ser remarcado");
      if (input.startsAt <= now) throw new DomainError("Escolha um horário no futuro");
      const endsAt = addMinutes(input.startsAt, (appt.endsAt.getTime() - appt.startsAt.getTime()) / 60_000);
      const barberId = input.barberId ?? appt.barberId;
      await tx
        .update(appointments)
        .set({ startsAt: input.startsAt, endsAt, barberId, status: "scheduled", confirmationRequestedAt: null, confirmedAt: null })
        .where(eq(appointments.id, appt.id));
      await emit(tx, organizationId, "appointment.rescheduled", {
        appointmentId: appt.id,
        from: appt.startsAt.toISOString(),
        to: input.startsAt.toISOString(),
      });
      return appt;
    });
  } catch (err) {
    if (isOverlapViolation(err)) throw new DomainError("O barbeiro já tem atendimento no novo horário");
    throw err;
  }
  // Horário antigo liberado: tenta recuperar (se não colidir com o novo).
  if (freed && (freed.startsAt.getTime() - now.getTime()) / 60_000 >= MIN_LEAD_MIN) {
    const conflict = await hasConflict(db, organizationId, freed.barberId, freed.startsAt, freed.endsAt, freed.bufferMin);
    if (!conflict) {
      const [slot] = await db
        .insert(openSlots)
        .values({
          organizationId,
          barberId: freed.barberId,
          serviceId: freed.serviceId,
          startsAt: freed.startsAt,
          endsAt: freed.endsAt,
          priceCents: freed.priceCents,
          origin: "cancellation",
          sourceAppointmentId: freed.id,
        })
        .returning();
      await emit(db, organizationId, "slot.opened", { slotId: slot.id, appointmentId: freed.id, origin: "reschedule" });
      await startCampaign(db, slot.id, now);
      return { freedSlotId: slot.id };
    }
  }
  return { freedSlotId: null };
}
