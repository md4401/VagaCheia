import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { barbers, services, type Organization } from "@/db/schema";
import { formatDayLabel, formatTime, zonedParts, zonedTime } from "@/lib/time";
import { DomainError, openManualSlot } from "@/modules/appointments/service";
import { sendMessage } from "@/modules/messaging";
import { barberCommandErrorMessage, barberSlotOpenedMessage } from "@/modules/messaging/copy";
import { parseSlotCommand } from "./parse";

export async function findBarberByPhone(db: Db, organizationId: string, phone: string) {
  const [barber] = await db
    .select()
    .from(barbers)
    .where(and(eq(barbers.organizationId, organizationId), eq(barbers.phone, phone), eq(barbers.active, true)));
  return barber ?? null;
}

/** Mensagem de um barbeiro: tenta interpretar como aviso de vaga. */
export async function handleBarberMessage(
  db: Db,
  org: Organization,
  barber: { id: string; phone: string | null },
  text: string,
  now = new Date(),
): Promise<"slot_opened" | "invalid" | "ignored"> {
  const serviceRows = await db
    .select()
    .from(services)
    .where(and(eq(services.organizationId, org.id), eq(services.active, true)));
  const command = parseSlotCommand(text, serviceRows);
  if (!command) return "ignored";
  const reply = (message: ReturnType<typeof barberSlotOpenedMessage>) =>
    sendMessage(db, {
      organizationId: org.id,
      customerId: null,
      kind: "barber_reply",
      message: { ...message, fromPhoneNumberId: org.whatsappPhoneNumberId },
    });

  const today = zonedParts(now, org.timezone);
  const startsAt = zonedTime(today.year, today.month, today.day + command.dayOffset, command.hour, command.minute, org.timezone);
  const service = serviceRows.find((s) => s.id === command.serviceId) ?? serviceRows.find((s) => s.name === "Corte") ?? serviceRows[0];
  if (!service) return "ignored";
  try {
    await openManualSlot(db, org.id, { barberId: barber.id, serviceId: service.id, startsAt }, now);
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    await reply(barberCommandErrorMessage(barber.phone!, err.message.toLowerCase()));
    return "invalid";
  }
  await reply(
    barberSlotOpenedMessage(barber.phone!, {
      day: formatDayLabel(startsAt, org.timezone, now),
      time: formatTime(startsAt, org.timezone),
      serviceName: service.name,
    }),
  );
  return "slot_opened";
}
