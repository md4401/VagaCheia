import { and, asc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { ChevronLeft, ChevronRight, Megaphone } from "lucide-react";
import Link from "next/link";
import { AgendaCalendar, type CalItem } from "@/components/agenda-calendar";
import { barberColor } from "@/lib/barber-colors";
import { PrintButton } from "@/components/print-button";
import { Alert, Card, CardHeader, Field, Input, PageHeader, Select } from "@/components/ui";
import { db } from "@/db";
import { appointments, barbers, campaigns, customers, openSlots, services, waitlistEntries } from "@/db/schema";
import { formatMoney, formatPhone } from "@/lib/format";
import { addMinutes, dateKey, dayRange, formatLongDate, parseDateKey, zonedParts, zonedTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { listLocations } from "@/modules/locations/service";
import { MIN_LEAD_MIN } from "@/modules/ranking/waves";
import {
  cancelAppointmentAction,
  closeSlotAction,
  createAppointmentAction,
  openSlotAction,
  outcomeAction,
  rescheduleAction,
} from "./actions";
import { SubmitButton } from "@/components/submit-button";

type Item =
  | { kind: "appt"; start: Date; end: Date; data: typeof appointments.$inferSelect; customer: string | null; service: string }
  | { kind: "slot"; start: Date; end: Date; data: typeof openSlots.$inferSelect; service: string; campaign: typeof campaigns.$inferSelect | null }
  | { kind: "gap"; start: Date; end: Date };

export default async function AgendaPage({ searchParams }: PageProps<"/app/agenda">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const tz = org.timezone;
  const now = new Date();
  const parsed = parseDateKey(typeof sp.date === "string" ? sp.date : null);
  const day = parsed ? zonedTime(parsed.year, parsed.month, parsed.day, 12, 0, tz) : now;
  const key = dateKey(day, tz);
  const { start, end } = dayRange(day, tz);
  const p = zonedParts(day, tz);
  const shift = (n: number) => dateKey(zonedTime(p.year, p.month, p.day + n, 12, 0, tz), tz);

  const orgLocations = await listLocations(db, org.id);
  const multiLocation = orgLocations.length > 1;
  const filterLocation = typeof sp.location === "string" ? sp.location : "";

  const [allBarberRows, serviceRows, apptRows, slotRows, customerRows, waitlistRows] = await Promise.all([
    db.select().from(barbers).where(and(eq(barbers.organizationId, org.id), eq(barbers.active, true))).orderBy(asc(barbers.name)),
    db.select().from(services).where(and(eq(services.organizationId, org.id), eq(services.active, true))).orderBy(asc(services.name)),
    db
      .select({ appt: appointments, customer: customers.name, service: services.name })
      .from(appointments)
      .leftJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(
        and(
          eq(appointments.organizationId, org.id),
          gte(appointments.startsAt, start),
          lt(appointments.startsAt, end),
          inArray(appointments.status, ["scheduled", "confirmed", "completed", "no_show"]),
        ),
      ),
    db
      .select({ slot: openSlots, service: services.name, campaign: campaigns })
      .from(openSlots)
      .innerJoin(services, eq(services.id, openSlots.serviceId))
      .leftJoin(campaigns, eq(campaigns.openSlotId, openSlots.id))
      .where(and(eq(openSlots.organizationId, org.id), gte(openSlots.startsAt, start), lt(openSlots.startsAt, end), inArray(openSlots.status, ["open", "expired"]))),
    db
      .select({ name: customers.name, phone: customers.phone })
      .from(customers)
      .where(and(eq(customers.organizationId, org.id), isNull(customers.deletedAt)))
      .orderBy(asc(customers.name)),
    db
      .select({ entry: waitlistEntries, customer: customers.name })
      .from(waitlistEntries)
      .innerJoin(customers, eq(customers.id, waitlistEntries.customerId))
      .where(
        and(
          eq(waitlistEntries.organizationId, org.id),
          eq(waitlistEntries.status, "active"),
          lt(waitlistEntries.windowStart, end),
          gte(waitlistEntries.windowEnd, start),
        ),
      ),
  ]);
  const barberRows = filterLocation ? allBarberRows.filter((b) => b.locationId === filterLocation) : allBarberRows;

  // Cada barbeiro pode ter expediente próprio; em branco, herda o da barbearia.
  function barberHours(b: (typeof barberRows)[number]) {
    const workDays = b.workDays ?? org.workDays;
    const openHour = b.openHour ?? org.openHour;
    const closeHour = b.closeHour ?? org.closeHour;
    return {
      worksToday: workDays.includes(p.weekday),
      dayOpen: zonedTime(p.year, p.month, p.day, openHour, 0, tz),
      dayClose: zonedTime(p.year, p.month, p.day, closeHour, 0, tz),
    };
  }
  const hoursByBarber = new Map(barberRows.map((b) => [b.id, barberHours(b)] as const));
  const working = barberRows.filter((b) => hoursByBarber.get(b.id)!.worksToday);
  const worksToday = working.length > 0;
  const dayOpen = working.length
    ? new Date(Math.min(...working.map((b) => hoursByBarber.get(b.id)!.dayOpen.getTime())))
    : zonedTime(p.year, p.month, p.day, org.openHour, 0, tz);
  const dayClose = working.length
    ? new Date(Math.max(...working.map((b) => hoursByBarber.get(b.id)!.dayClose.getTime())))
    : zonedTime(p.year, p.month, p.day, org.closeHour, 0, tz);

  function itemsFor(barberId: string): Item[] {
    const hours = hoursByBarber.get(barberId)!;
    const items: Item[] = [
      ...apptRows
        .filter((r) => r.appt.barberId === barberId)
        .map((r) => ({ kind: "appt" as const, start: r.appt.startsAt, end: r.appt.endsAt, data: r.appt, customer: r.customer, service: r.service })),
      ...slotRows
        .filter((r) => r.slot.barberId === barberId)
        .map((r) => ({ kind: "slot" as const, start: r.slot.startsAt, end: r.slot.endsAt, data: r.slot, service: r.service, campaign: r.campaign })),
    ].sort((a, b) => a.start.getTime() - b.start.getTime());
    if (!hours.worksToday) return items;
    // Buracos de 30+ minutos no expediente viram sugestões de vaga.
    const gaps: Item[] = [];
    let cursor = hours.dayOpen;
    for (const it of [...items, { start: hours.dayClose, end: hours.dayClose }]) {
      const gapStart = cursor < now ? new Date(Math.ceil(addMinutes(now, MIN_LEAD_MIN).getTime() / 1_800_000) * 1_800_000) : cursor;
      if (it.start.getTime() - gapStart.getTime() >= 30 * 60_000) gaps.push({ kind: "gap", start: gapStart, end: it.start });
      if (it.end > cursor) cursor = it.end;
    }
    return [...items, ...gaps].sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  const defaultService = serviceRows.find((s) => s.name === "Corte") ?? serviceRows[0];
  const error = typeof sp.error === "string" ? sp.error : null;
  const moved = Boolean(sp.moved);

  const barberInfos = barberRows.map((b, i) => {
    const c = barberColor(i);
    const hours = hoursByBarber.get(b.id)!;
    return {
      id: b.id,
      name: b.name,
      color: c.bg,
      textColor: c.text,
      photoUrl: b.photoUrl,
      worksToday: hours.worksToday,
      openMs: hours.dayOpen.getTime(),
      closeMs: hours.dayClose.getTime(),
    };
  });

  const calItems: CalItem[] = barberRows.flatMap((barber) =>
    itemsFor(barber.id).map((it): CalItem => {
      if (it.kind === "gap") {
        const waiting = waitlistRows
          .filter((w) => (w.entry.barberId === null || w.entry.barberId === barber.id) && w.entry.windowStart < it.end && w.entry.windowEnd > it.start)
          .map((w) => w.customer);
        return { kind: "gap", barberId: barber.id, startMs: it.start.getTime(), endMs: it.end.getTime(), waiting };
      }
      if (it.kind === "slot") {
        return {
          kind: "slot",
          id: it.data.id,
          barberId: barber.id,
          startMs: it.start.getTime(),
          endMs: it.end.getTime(),
          service: it.service,
          priceCents: it.data.priceCents,
          slotStatus: it.data.status as "open" | "expired",
          campaignId: it.campaign?.id ?? null,
          campaignStatus: it.campaign?.status ?? null,
          currentWave: it.campaign?.currentWave ?? null,
          offers: 0,
        };
      }
      return {
        kind: "appt",
        id: it.data.id,
        barberId: barber.id,
        startMs: it.start.getTime(),
        endMs: it.end.getTime(),
        customer: it.customer,
        customerId: it.data.customerId,
        service: it.service,
        priceCents: it.data.priceCents,
        status: it.data.status,
        recovered: it.data.source !== "manual",
      };
    }),
  );

  return (
    <>
      <PageHeader
        title="Agenda"
        description={`${formatLongDate(day, tz)}${worksToday ? ` · ${zonedParts(dayOpen, tz).hour}h às ${zonedParts(dayClose, tz).hour}h` : " · fechado"}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/app/agenda?date=${shift(-1)}`} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50" aria-label="Dia anterior">
              <ChevronLeft className="size-4" />
            </Link>
            <Link href="/app/agenda" className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">Hoje</Link>
            <Link href={`/app/agenda?date=${shift(1)}`} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50" aria-label="Próximo dia">
              <ChevronRight className="size-4" />
            </Link>
            <div className="print:hidden"><PrintButton /></div>
          </div>
        }
      />
      {multiLocation && (
        <form className="mb-4 flex items-center gap-2 text-sm">
          <input type="hidden" name="date" value={key} />
          <label htmlFor="location" className="text-slate-500">Unidade</label>
          <select id="location" name="location" defaultValue={filterLocation} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
            <option value="">Todas</option>
            {orgLocations.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <SubmitButton size="sm" variant="secondary">Filtrar</SubmitButton>
        </form>
      )}
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {moved && <div className="mb-4"><Alert tone="green">Atendimento remarcado. Se o horário antigo ainda dava tempo, ele já está sendo oferecido.</Alert></div>}

      <Card>
        <AgendaCalendar
          barbers={barberInfos}
          items={calItems}
          dayOpenMs={dayOpen.getTime()}
          dayCloseMs={dayClose.getTime()}
          nowMs={now.getTime()}
          tz={tz}
          dateKey={key}
          worksToday={worksToday}
          defaultServiceId={defaultService?.id}
          barberOptions={barberRows.map((b) => ({ id: b.id, name: b.name }))}
          cancelAppointmentAction={cancelAppointmentAction}
          closeSlotAction={closeSlotAction}
          outcomeAction={outcomeAction}
          rescheduleAction={rescheduleAction}
          openSlotAction={openSlotAction}
        />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 print:hidden">
        <Card>
          <CardHeader title="Novo atendimento" />
          <form action={createAppointmentAction} className="grid gap-3 p-5 sm:grid-cols-2">
            <input type="hidden" name="date" value={key} />
            <Field label="Cliente" hint="Digite para buscar; em branco = avulso">
              <Input name="customer" list="customer-list" placeholder="Nome ou telefone" />
            </Field>
            <Field label="Horário">
              <Input name="time" type="time" required step={900} />
            </Field>
            <Field label="Barbeiro">
              <Select name="barberId" required>
                {barberRows.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            <Field label="Serviço">
              <Select name="serviceId" required>
                {serviceRows.map((s) => <option key={s.id} value={s.id}>{s.name} · {formatMoney(s.priceCents)}</option>)}
              </Select>
            </Field>
            <Field label="Adicional" hint="Opcional — soma preço e duração">
              <Select name="addonServiceId" defaultValue="">
                <option value="">Nenhum</option>
                {serviceRows.map((s) => <option key={s.id} value={s.id}>{s.name} · +{formatMoney(s.priceCents)}</option>)}
              </Select>
            </Field>
            <div className="sm:col-span-2"><SubmitButton pendingText="Agendando…">Agendar</SubmitButton></div>
          </form>
          <datalist id="customer-list">
            {customerRows.map((c) => <option key={c.phone} value={formatPhone(c.phone)}>{c.name}</option>)}
          </datalist>
        </Card>

        <Card id="abrir-vaga" className="scroll-mt-6">
          <CardHeader title="Abrir vaga" subtitle="Horário livre que você quer preencher agora" />
          <form action={openSlotAction} className="grid gap-3 p-5 sm:grid-cols-2">
            <input type="hidden" name="date" value={key} />
            <Field label="Horário">
              <Input name="time" type="time" required step={900} />
            </Field>
            <Field label="Barbeiro">
              <Select name="barberId" required>
                {barberRows.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            <Field label="Serviço">
              <Select name="serviceId" required defaultValue={defaultService?.id}>
                {serviceRows.map((s) => <option key={s.id} value={s.id}>{s.name} · {formatMoney(s.priceCents)}</option>)}
              </Select>
            </Field>
            <div className="flex items-end"><SubmitButton variant="success" pendingText="Abrindo vaga…"><Megaphone className="size-4" /> Buscar cliente</SubmitButton></div>
          </form>
        </Card>
      </div>
    </>
  );
}
