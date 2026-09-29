// Feed iCal somente-leitura da agenda de um barbeiro (Google Calendar/Apple
// Calendar podem assinar essa URL). Protegido só pelo token — sem login,
// então nunca deve incluir dados de outro barbeiro nem link de ação.
import { and, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appointments, barbers, customers, organizations, services } from "@/db/schema";
import { DAY_MS } from "@/lib/time";

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsEscape = (s: string) => s.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");

export async function GET(_req: Request, ctx: RouteContext<"/api/calendar/[token]/agenda.ics">) {
  const { token } = await ctx.params;
  const [barber] = await db.select().from(barbers).where(eq(barbers.calendarToken, token));
  if (!barber) return new Response("Não encontrado", { status: 404 });
  const [org] = await db.select().from(organizations).where(eq(organizations.id, barber.organizationId));

  const since = new Date(Date.now() - 7 * DAY_MS);
  const rows = await db
    .select({ appt: appointments, customer: customers.name, service: services.name })
    .from(appointments)
    .leftJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        eq(appointments.barberId, barber.id),
        gte(appointments.startsAt, since),
        inArray(appointments.status, ["scheduled", "confirmed", "completed"]),
      ),
    );

  const events = rows.map(
    (r) =>
      `BEGIN:VEVENT\r
UID:${r.appt.id}@vagacheia\r
DTSTAMP:${icsDate(new Date())}\r
DTSTART:${icsDate(r.appt.startsAt)}\r
DTEND:${icsDate(r.appt.endsAt)}\r
SUMMARY:${icsEscape(`${r.service} — ${r.customer ?? "Avulso"}`)}\r
END:VEVENT`,
  );

  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//VagaCheia//PT-BR", `X-WR-CALNAME:${icsEscape(`Agenda ${org?.name ?? ""} — ${barber.name}`)}`, ...events, "END:VCALENDAR"].join(
    "\r\n",
  );
  return new Response(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="agenda.ics"' },
  });
}
