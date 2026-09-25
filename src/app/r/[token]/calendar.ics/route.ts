import { db } from "@/db";
import { getOfferByToken } from "@/modules/bookings/claim";

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export async function GET(_req: Request, ctx: RouteContext<"/r/[token]/calendar.ics">) {
  const { token } = await ctx.params;
  const data = await getOfferByToken(db, token);
  if (!data || data.offer.status !== "accepted") return new Response("Não encontrado", { status: 404 });
  const { slot, barber, service, org } = data;
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//VagaCheia//PT-BR",
    "BEGIN:VEVENT",
    `UID:${data.offer.id}@vagacheia`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(slot.startsAt)}`,
    `DTEND:${icsDate(slot.endsAt)}`,
    `SUMMARY:${service.name} com ${barber.name} — ${org.name}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  return new Response(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="horario.ics"' },
  });
}
