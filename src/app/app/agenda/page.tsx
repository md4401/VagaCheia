import { and, asc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { ChevronLeft, ChevronRight, Megaphone, Sparkles } from "lucide-react";
import Link from "next/link";
import { AppointmentStatus, CampaignStatus } from "@/components/status";
import { Alert, Card, CardHeader, Field, Input, PageHeader, Select, cn } from "@/components/ui";
import { db } from "@/db";
import { appointments, barbers, campaigns, customers, openSlots, services } from "@/db/schema";
import { formatMoney, formatPhone } from "@/lib/format";
import { addMinutes, dateKey, dayRange, formatLongDate, formatTime, parseDateKey, zonedParts, zonedTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { MIN_LEAD_MIN } from "@/modules/ranking/waves";
import {
  cancelAppointmentAction,
  closeSlotAction,
  createAppointmentAction,
  openSlotAction,
  outcomeAction,
  rescheduleAction,
} from "./actions";
import { SubmitButton, SubmitLink } from "@/components/submit-button";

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

  const [barberRows, serviceRows, apptRows, slotRows, customerRows] = await Promise.all([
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
  ]);

  const worksToday = org.workDays.includes(p.weekday);
  const dayOpen = zonedTime(p.year, p.month, p.day, org.openHour, 0, tz);
  const dayClose = zonedTime(p.year, p.month, p.day, org.closeHour, 0, tz);

  function itemsFor(barberId: string): Item[] {
    const items: Item[] = [
      ...apptRows
        .filter((r) => r.appt.barberId === barberId)
        .map((r) => ({ kind: "appt" as const, start: r.appt.startsAt, end: r.appt.endsAt, data: r.appt, customer: r.customer, service: r.service })),
      ...slotRows
        .filter((r) => r.slot.barberId === barberId)
        .map((r) => ({ kind: "slot" as const, start: r.slot.startsAt, end: r.slot.endsAt, data: r.slot, service: r.service, campaign: r.campaign })),
    ].sort((a, b) => a.start.getTime() - b.start.getTime());
    if (!worksToday) return items;
    // Buracos de 30+ minutos no expediente viram sugestões de vaga.
    const gaps: Item[] = [];
    let cursor = dayOpen;
    for (const it of [...items, { start: dayClose, end: dayClose }]) {
      const gapStart = cursor < now ? new Date(Math.ceil(addMinutes(now, MIN_LEAD_MIN).getTime() / 1_800_000) * 1_800_000) : cursor;
      if (it.start.getTime() - gapStart.getTime() >= 30 * 60_000) gaps.push({ kind: "gap", start: gapStart, end: it.start });
      if (it.end > cursor) cursor = it.end;
    }
    return [...items, ...gaps].sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  const defaultService = serviceRows.find((s) => s.name === "Corte") ?? serviceRows[0];
  const error = typeof sp.error === "string" ? sp.error : null;
  const moved = Boolean(sp.moved);

  return (
    <>
      <PageHeader
        title="Agenda"
        description={`${formatLongDate(day, tz)}${worksToday ? ` · ${org.openHour}h às ${org.closeHour}h` : " · fechado"}`}
        action={
          <div className="flex items-center gap-2">
            <Link href={`/app/agenda?date=${shift(-1)}`} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50" aria-label="Dia anterior">
              <ChevronLeft className="size-4" />
            </Link>
            <Link href="/app/agenda" className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">Hoje</Link>
            <Link href={`/app/agenda?date=${shift(1)}`} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50" aria-label="Próximo dia">
              <ChevronRight className="size-4" />
            </Link>
          </div>
        }
      />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {moved && <div className="mb-4"><Alert tone="green">Atendimento remarcado. Se o horário antigo ainda dava tempo, ele já está sendo oferecido.</Alert></div>}

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {barberRows.map((barber) => (
          <Card key={barber.id}>
            <CardHeader title={barber.name} subtitle={`${apptRows.filter((r) => r.appt.barberId === barber.id).length} atendimentos`} />
            <ul className="space-y-2 p-3">
              {itemsFor(barber.id).map((it) => {
                const time = `${formatTime(it.start, tz)}–${formatTime(it.end, tz)}`;
                if (it.kind === "gap") {
                  return (
                    <li key={`gap-${it.start.toISOString()}`} className="flex items-center justify-between rounded-lg border border-dashed border-slate-200 px-3 py-2 text-sm text-slate-500">
                      <span className="tabular">{time} · livre</span>
                      {defaultService && (
                        <form action={openSlotAction}>
                          <input type="hidden" name="date" value={key} />
                          <input type="hidden" name="time" value={formatTime(it.start, tz)} />
                          <input type="hidden" name="barberId" value={barber.id} />
                          <input type="hidden" name="serviceId" value={defaultService.id} />
                          <SubmitButton size="sm" variant="ghost" pendingText="Abrindo…" title={`Oferecer ${formatTime(it.start, tz)} (${defaultService.name}) aos clientes`}>
                            <Megaphone className="size-3.5" /> Oferecer {formatTime(it.start, tz)}
                          </SubmitButton>
                        </form>
                      )}
                    </li>
                  );
                }
                if (it.kind === "slot") {
                  return (
                    <li key={it.data.id} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="tabular font-medium">{time}</span>
                        {it.campaign ? <CampaignStatus status={it.campaign.status} /> : null}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Vaga aberta · {it.service} · {formatMoney(it.data.priceCents)}
                        {it.campaign && ` · onda ${it.campaign.currentWave}`}
                      </p>
                      {it.data.status === "open" && (
                        <div className="mt-2 flex gap-2">
                          {it.campaign && (
                            <Link href={`/app/campaigns/${it.campaign.id}`} className="text-xs font-medium text-blue-700 hover:underline">
                              Ver candidatos
                            </Link>
                          )}
                          <form action={closeSlotAction}>
                            <input type="hidden" name="id" value={it.data.id} />
                            <input type="hidden" name="date" value={key} />
                            <SubmitLink className="text-xs text-slate-500 hover:text-slate-900" confirm="Fechar esta vaga? Os clientes deixam de receber a oferta.">
                              Fechar vaga
                            </SubmitLink>
                          </form>
                        </div>
                      )}
                    </li>
                  );
                }
                const a = it.data;
                const active = a.status === "scheduled" || a.status === "confirmed";
                const recovered = a.source !== "manual";
                return (
                  <li
                    key={a.id}
                    data-recovered={recovered}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm",
                      recovered ? "border-green-200 bg-green-50" : "border-slate-200 bg-slate-50",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="tabular font-medium">{time}</span>
                      <span className="flex items-center gap-1.5">
                        {recovered && (
                          <span className="flex items-center gap-1 text-xs font-medium text-green-700">
                            <Sparkles className="size-3" /> Recuperado
                          </span>
                        )}
                        <AppointmentStatus status={a.status} />
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-700">
                      {a.customerId ? (
                        <Link href={`/app/customers/${a.customerId}`} className="hover:underline" data-testid="customer-link">
                          {it.customer}
                        </Link>
                      ) : (
                        "Avulso"
                      )}
                    </p>
                    <p className="text-xs text-slate-500">{it.service} · {formatMoney(a.priceCents)}</p>
                    {active && (
                      <div className="mt-2 flex flex-wrap gap-3 text-xs">
                        {a.startsAt > now ? (
                          <form action={cancelAppointmentAction}>
                            <input type="hidden" name="id" value={a.id} />
                            <input type="hidden" name="date" value={key} />
                            <SubmitLink
                              className="font-medium text-red-600 hover:underline"
                              title="Cancela e oferece a vaga automaticamente"
                              confirm="Cancelar este atendimento e oferecer a vaga para outros clientes?"
                              pendingText="Cancelando…"
                            >
                              Cancelar e recuperar vaga
                            </SubmitLink>
                          </form>
                        ) : null}
                        {a.startsAt > now ? (
                          <details className="w-full">
                            <summary className="cursor-pointer text-slate-600 hover:text-slate-900">Remarcar</summary>
                            <form action={rescheduleAction} className="mt-2 grid grid-cols-2 gap-2">
                              <input type="hidden" name="id" value={a.id} />
                              <input type="hidden" name="date" value={key} />
                              <Input name="newDate" type="date" defaultValue={key} required aria-label="Nova data" className="h-8" />
                              <Input name="time" type="time" step={900} required aria-label="Novo horário" className="h-8" />
                              <Select name="barberId" defaultValue={a.barberId} aria-label="Barbeiro" className="h-8">
                                {barberRows.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                              </Select>
                              <SubmitButton size="sm" variant="secondary" pendingText="Remarcando…">Remarcar</SubmitButton>
                              <p className="col-span-2 text-[11px] text-slate-500">O horário antigo vira vaga e é oferecido aos clientes.</p>
                            </form>
                          </details>
                        ) : (
                          <>
                            <form action={outcomeAction}>
                              <input type="hidden" name="id" value={a.id} />
                              <input type="hidden" name="date" value={key} />
                              <input type="hidden" name="outcome" value="completed" />
                              <SubmitLink className="font-medium text-green-700 hover:underline">Concluir</SubmitLink>
                            </form>
                            <form action={outcomeAction}>
                              <input type="hidden" name="id" value={a.id} />
                              <input type="hidden" name="date" value={key} />
                              <input type="hidden" name="outcome" value="no_show" />
                              <SubmitLink className="text-slate-500 hover:underline" confirm="Marcar que o cliente não veio?">Não veio</SubmitLink>
                            </form>
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
              {!worksToday && itemsFor(barber.id).length === 0 && <li className="px-2 py-6 text-center text-sm text-slate-400">Fechado</li>}
            </ul>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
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
            <div className="sm:col-span-2"><SubmitButton pendingText="Agendando…">Agendar</SubmitButton></div>
          </form>
          <datalist id="customer-list">
            {customerRows.map((c) => <option key={c.phone} value={formatPhone(c.phone)}>{c.name}</option>)}
          </datalist>
        </Card>

        <Card>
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
