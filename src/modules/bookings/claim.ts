// Booking Engine: transforma o clique do cliente em atendimento, com garantia
// de que só uma pessoa fica com a vaga.
//
// Duas camadas:
//   1. SELECT ... FOR UPDATE na campanha/vaga serializa cliques simultâneos.
//   2. A exclusion constraint appointments_no_overlap impede sobreposição
//      mesmo que algo fure a camada 1 (ex.: atendimento criado manualmente).
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { appointments, campaigns, customers, offers, openSlots, waitlistEntries } from "@/db/schema";
import { emit } from "@/modules/events";
import { sendMessage } from "@/modules/messaging";
import { barberSlotFilledMessage, bookingConfirmedMessage, slotTakenMessage } from "@/modules/messaging/copy";
import { formatDayLabel, formatTime } from "@/lib/time";
import { portalUrl } from "@/lib/urls";
import { getSlotContext } from "@/modules/slots";
import { notifyBarberSlotFilled } from "@/modules/push/service";
import { extendEndsAt, extendPrice, resolveAddon } from "@/modules/appointments/addon";

/** Não aceita reserva em cima da hora (o cliente precisa conseguir chegar). */
export const MIN_MINUTES_TO_BOOK = 10;

export type ClaimResult =
  | { ok: true; appointmentId: string; alreadyBooked: boolean }
  | { ok: false; reason: "not_found" | "taken" | "expired" | "conflict" };

export function isOverlapViolation(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23P01" || e?.cause?.code === "23P01";
}

export async function getOfferByToken(db: Db, token: string) {
  const [row] = await db
    .select({ offer: offers, campaign: campaigns, customer: customers })
    .from(offers)
    .innerJoin(campaigns, eq(campaigns.id, offers.campaignId))
    .innerJoin(customers, eq(customers.id, offers.customerId))
    .where(eq(offers.token, token));
  if (!row) return null;
  const ctx = await getSlotContext(db, row.campaign.openSlotId);
  return ctx ? { ...row, ...ctx } : null;
}

/** Registra que o cliente abriu o link/tocou no botão. */
export async function markOfferClicked(db: Db, token: string, now = new Date()) {
  const [offer] = await db
    .update(offers)
    .set({ status: "clicked", clickedAt: now })
    .where(and(eq(offers.token, token), eq(offers.status, "sent")))
    .returning();
  if (offer) await emit(db, offer.organizationId, "offer.clicked", { offerId: offer.id, campaignId: offer.campaignId });
}

export async function claimOffer(db: Db, token: string, now = new Date(), addonServiceId?: string | null): Promise<ClaimResult> {
  const result = await db.transaction(async (tx): Promise<ClaimResult> => {
    // Ordem de locks fixa em todo o sistema: campanha → vaga → ofertas.
    // (Cliques simultâneos travando ofertas antes da vaga causavam deadlock.)
    const [ref] = await tx.select({ campaignId: offers.campaignId }).from(offers).where(eq(offers.token, token));
    if (!ref) return { ok: false, reason: "not_found" };
    const [campaign] = await tx.select().from(campaigns).where(eq(campaigns.id, ref.campaignId)).for("update");
    // Cliques concorrentes esperam aqui e depois veem a vaga como "filled".
    const [slot] = await tx.select().from(openSlots).where(eq(openSlots.id, campaign.openSlotId)).for("update");
    const [offer] = await tx.select().from(offers).where(eq(offers.token, token)).for("update");

    if (offer.status === "accepted" && slot.filledAppointmentId) {
      return { ok: true, appointmentId: slot.filledAppointmentId, alreadyBooked: true };
    }
    if (slot.status !== "open") {
      await tx.update(offers).set({ status: "lost", respondedAt: now }).where(eq(offers.id, offer.id));
      await emit(tx, offer.organizationId, "offer.lost", { offerId: offer.id });
      return { ok: false, reason: "taken" };
    }
    if (slot.startsAt.getTime() - now.getTime() < MIN_MINUTES_TO_BOOK * 60_000) {
      return { ok: false, reason: "expired" };
    }

    const addon = await resolveAddon(tx, offer.organizationId, addonServiceId);
    let appointmentId: string;
    try {
      // Savepoint: se a constraint disparar, a transação externa continua utilizável.
      const [appointment] = await tx.transaction((sp) =>
        sp
          .insert(appointments)
          .values({
            organizationId: offer.organizationId,
            barberId: slot.barberId,
            customerId: offer.customerId,
            serviceId: slot.serviceId,
            startsAt: slot.startsAt,
            endsAt: extendEndsAt(slot.endsAt, addon),
            status: "confirmed",
            confirmedAt: now,
            priceCents: extendPrice(slot.priceCents, addon),
            addonServiceId: addon?.addonServiceId ?? null,
            addonPriceCents: addon?.addonPriceCents ?? null,
            addonDurationMin: addon?.addonDurationMin ?? null,
            source: offer.fromWaitlist ? "waitlist" : "recovery",
            campaignId: campaign.id,
            recoveryKind: offer.recoveryKind,
          })
          .returning({ id: appointments.id }),
      );
      appointmentId = appointment.id;
    } catch (err) {
      if (!isOverlapViolation(err)) throw err;
      // Alguém marcou esse horário por fora: a vaga deixou de existir.
      await tx.update(openSlots).set({ status: "closed" }).where(eq(openSlots.id, slot.id));
      return { ok: false, reason: "conflict" };
    }

    await tx
      .update(openSlots)
      .set({ status: "filled", filledAppointmentId: appointmentId, filledAt: now })
      .where(eq(openSlots.id, slot.id));
    await tx.update(campaigns).set({ status: "filled", endedAt: now, nextWaveAt: null }).where(eq(campaigns.id, campaign.id));
    await tx
      .update(offers)
      .set({ status: "accepted", respondedAt: now, clickedAt: offer.clickedAt ?? now })
      .where(eq(offers.id, offer.id));
    // As demais ofertas da campanha deixam de valer.
    await tx
      .update(offers)
      .set({ status: "expired" })
      .where(and(eq(offers.campaignId, campaign.id), inArray(offers.status, ["sent", "clicked"])));
    if (offer.fromWaitlist) {
      await tx
        .update(waitlistEntries)
        .set({ status: "fulfilled" })
        .where(
          and(
            eq(waitlistEntries.organizationId, offer.organizationId),
            eq(waitlistEntries.customerId, offer.customerId),
            eq(waitlistEntries.status, "active"),
          ),
        );
    }

    const trail = { offerId: offer.id, campaignId: campaign.id, slotId: slot.id, appointmentId };
    await emit(tx, offer.organizationId, "booking.created", trail);
    await emit(tx, offer.organizationId, "slot.filled", trail);
    await emit(tx, offer.organizationId, "revenue.recovered", {
      ...trail,
      priceCents: slot.priceCents,
      recoveryKind: offer.recoveryKind,
      minutesToFill: Math.round((now.getTime() - slot.createdAt.getTime()) / 60_000),
    });
    return { ok: true, appointmentId, alreadyBooked: false };
  });

  await notifyClaimResult(db, token, result);
  return result;
}

async function notifyClaimResult(db: Db, token: string, result: ClaimResult) {
  if (!result.ok && result.reason !== "taken" && result.reason !== "conflict") return;
  if (result.ok && result.alreadyBooked) return;
  const data = await getOfferByToken(db, token);
  if (!data) return;
  const info = {
    customerName: data.customer.name,
    barberName: data.barber.name,
    serviceName: data.service.name,
    priceCents: data.slot.priceCents,
    startsAt: data.slot.startsAt,
    timezone: data.org.timezone,
    shopName: data.org.name,
  };
  const message = result.ok
    ? bookingConfirmedMessage(data.customer.phone, { ...info, portalLink: portalUrl(data.customer.portalToken) })
    : slotTakenMessage(data.customer.phone, { customerName: data.customer.name, barberName: data.barber.name, token });
  await sendMessage(db, {
    organizationId: data.org.id,
    customerId: data.customer.id,
    kind: result.ok ? "booking_confirmed" : "slot_taken",
    message: { ...message, fromPhoneNumberId: data.org.whatsappPhoneNumberId },
  });
  if (result.ok && data.barber.phone) {
    await sendMessage(db, {
      organizationId: data.org.id,
      customerId: null,
      kind: "barber_notification",
      message: {
        ...barberSlotFilledMessage(data.barber.phone, {
          customerName: data.customer.name,
          day: formatDayLabel(data.slot.startsAt, data.org.timezone),
          time: formatTime(data.slot.startsAt, data.org.timezone),
          serviceName: data.service.name,
        }),
        fromPhoneNumberId: data.org.whatsappPhoneNumberId,
      },
    });
  }
  if (result.ok) {
    // Push é um canal independente do WhatsApp: vale mesmo sem telefone cadastrado.
    await notifyBarberSlotFilled(db, data.org.id, data.barber.id, {
      title: "Vaga preenchida!",
      body: `${data.customer.name} reservou ${data.service.name} às ${formatTime(data.slot.startsAt, data.org.timezone)}`,
      url: "/app/notifications",
    });
  }
}

/** Cliente respondeu "Agora não". */
export async function declineOffer(db: Db, token: string, now = new Date()) {
  const [offer] = await db
    .update(offers)
    .set({ status: "declined", respondedAt: now })
    .where(and(eq(offers.token, token), inArray(offers.status, ["sent", "clicked"])))
    .returning();
  if (offer) await emit(db, offer.organizationId, "offer.declined", { offerId: offer.id });
  return offer ?? null;
}
