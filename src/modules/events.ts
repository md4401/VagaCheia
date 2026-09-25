import type { DbOrTx } from "@/db";
import { events } from "@/db/schema";

export type EventType =
  | "appointment.created"
  | "appointment.cancelled"
  | "appointment.confirmed"
  | "appointment.completed"
  | "appointment.no_show"
  | "slot.opened"
  | "slot.filled"
  | "slot.expired"
  | "campaign.created"
  | "campaign.wave_sent"
  | "campaign.ended"
  | "offer.clicked"
  | "offer.declined"
  | "offer.lost"
  | "booking.created"
  | "revenue.recovered"
  | "customer.opted_out"
  | "customer.opted_in";

export async function emit(db: DbOrTx, organizationId: string, type: EventType, data: Record<string, unknown> = {}) {
  await db.insert(events).values({ organizationId, type, data });
}
