// Respostas do cliente (botões e texto), venham do webhook do WhatsApp ou do
// simulador /dev/inbox. É aqui que o cliente reserva com um toque.
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { appointments, customers, organizations } from "@/db/schema";
import { cancelAppointment, confirmAppointment } from "@/modules/appointments/service";
import { claimOffer, declineOffer, getOfferByToken, markOfferClicked } from "@/modules/bookings/claim";
import { emit } from "@/modules/events";
import { recordInbound, sendMessage } from "@/modules/messaging";
import { submitReviewFromText } from "@/modules/reviews/service";
import {
  OPT_IN_WORDS,
  OPT_OUT_WORDS,
  cancelledAckMessage,
  confirmedAckMessage,
  optInAckMessage,
  optOutAckMessage,
  passAckMessage,
  waitlistJoinedMessage,
} from "@/modules/messaging/copy";
import type { OutboundMessage } from "@/modules/messaging/provider";
import { addDefaultWaitlist } from "@/modules/waitlist/service";
import { findBarberByPhone, handleBarberMessage } from "@/modules/barber-commands/handle";

export type InboundInput = {
  organizationId: string;
  phone: string;
  /** id do botão de resposta rápida (payload), se houver */
  buttonId?: string | null;
  text?: string | null;
  provider: string;
  providerMessageId?: string;
  now?: Date;
};

export type InboundOutcome =
  | "booked"
  | "taken"
  | "declined"
  | "waitlisted"
  | "confirmed"
  | "cancelled"
  | "opted_out"
  | "opted_in"
  | "unknown_customer"
  | "barber_slot_opened"
  | "barber_invalid"
  | "review_submitted"
  | "ignored";

export async function handleInbound(db: Db, input: InboundInput): Promise<InboundOutcome> {
  const now = input.now ?? new Date();
  const [row] = await db
    .select({ customer: customers, org: organizations })
    .from(customers)
    .innerJoin(organizations, eq(organizations.id, customers.organizationId))
    .where(and(eq(customers.organizationId, input.organizationId), eq(customers.phone, input.phone)));

  await recordInbound(db, {
    organizationId: input.organizationId,
    customerId: row?.customer.id ?? null,
    phone: input.phone,
    body: input.text ?? input.buttonId ?? "",
    provider: input.provider,
    providerMessageId: input.providerMessageId,
  });

  // Barbeiro avisando vaga ("vagou 16h") — modo sem agenda.
  if (!input.buttonId && input.text) {
    const barber = await findBarberByPhone(db, input.organizationId, input.phone);
    if (barber) {
      const [org] = await db.select().from(organizations).where(eq(organizations.id, input.organizationId));
      const outcome = await handleBarberMessage(db, org, barber, input.text, now);
      if (outcome === "slot_opened") return "barber_slot_opened";
      if (outcome === "invalid") return "barber_invalid";
      if (!row) return "ignored";
    }
  }
  if (!row) return "unknown_customer";
  const { customer, org } = row;

  const reply = (kind: string, message: OutboundMessage) =>
    sendMessage(db, {
      organizationId: org.id,
      customerId: customer.id,
      kind,
      message: { ...message, fromPhoneNumberId: org.whatsappPhoneNumberId },
    });

  if (input.buttonId) {
    const [action, ref] = input.buttonId.split(":", 2);
    if (!ref) return "ignored";

    if (action === "book" || action === "pass" || action === "waitlist") {
      const offer = await getOfferByToken(db, ref);
      // O botão só vale para o próprio destinatário da oferta.
      if (!offer || offer.customer.id !== customer.id) return "ignored";
      if (action === "book") {
        await markOfferClicked(db, ref, now);
        const result = await claimOffer(db, ref, now); // já envia confirmação ou "vaga preenchida"
        return result.ok ? "booked" : "taken";
      }
      if (action === "pass") {
        await declineOffer(db, ref, now);
        await reply("reply", passAckMessage(customer.phone));
        return "declined";
      }
      await addDefaultWaitlist(db, org.id, { customerId: customer.id, barberId: offer.barber.id }, now);
      await reply("reply", waitlistJoinedMessage(customer.phone));
      return "waitlisted";
    }

    if (action === "confirm" || action === "cancel") {
      const [appt] = await db
        .select()
        .from(appointments)
        .where(and(eq(appointments.id, ref), eq(appointments.customerId, customer.id)));
      if (!appt) return "ignored";
      if (action === "confirm") {
        await confirmAppointment(db, org.id, appt.id, now);
        await reply("reply", confirmedAckMessage(customer.phone));
        return "confirmed";
      }
      await cancelAppointment(db, org.id, appt.id, { by: "customer", now });
      await reply("reply", cancelledAckMessage(customer.phone));
      return "cancelled";
    }
    return "ignored";
  }

  const text = (input.text ?? "").trim().toLowerCase();
  if (OPT_OUT_WORDS.includes(text)) {
    await db.update(customers).set({ optedIn: false, optedOutAt: now }).where(eq(customers.id, customer.id));
    await emit(db, org.id, "customer.opted_out", { customerId: customer.id });
    await reply("reply", optOutAckMessage(customer.phone));
    return "opted_out";
  }
  if (OPT_IN_WORDS.includes(text)) {
    await db
      .update(customers)
      .set({ optedIn: true, optedInAt: now, optedOutAt: null })
      .where(eq(customers.id, customer.id));
    await emit(db, org.id, "customer.opted_in", { customerId: customer.id });
    await reply("reply", optInAckMessage(customer.phone));
    return "opted_in";
  }
  if (input.text) {
    const review = await submitReviewFromText(db, org.id, customer.id, input.text, now);
    if (review) return "review_submitted";
  }
  // Texto livre: fica registrado para a barbearia responder manualmente.
  return "ignored";
}
