import { zonedParts, zonedTime } from "./time";

type Window = { timezone: string; sendFromHour: number; sendUntilHour: number };

/** Retorna `now` se estiver na janela de envio, senão o próximo início da janela. */
export function nextSendTime(now: Date, org: Window): Date {
  const p = zonedParts(now, org.timezone);
  if (p.hour >= org.sendFromHour && p.hour < org.sendUntilHour) return now;
  const dayOffset = p.hour >= org.sendUntilHour ? 1 : 0;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + dayOffset));
  return zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), org.sendFromHour, 0, org.timezone);
}
