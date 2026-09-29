// Visão do barbeiro: a própria agenda, o próximo atendimento, o resumo do dia
// e os horários recuperados — e um jeito rápido de avisar uma vaga livre.
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { CheckCircle2, ChevronLeft, ChevronRight, Megaphone, Sparkles } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppointmentStatus, CampaignStatus } from "@/components/status";
import { CopyButton } from "@/components/copy-button";
import { SubmitLink } from "@/components/submit-button";
import { Alert, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Select, cn } from "@/components/ui";
import { db } from "@/db";
import { appointments, barbers, campaigns, customers, openSlots, services } from "@/db/schema";
import { firstName, formatMoney } from "@/lib/format";
import { DAY_MS, dateKey, dayRange, formatDayLabel, formatLongDate, formatTime, monthRange, parseDateKey, zonedParts, zonedTime } from "@/lib/time";
import { calendarFeedUrl } from "@/lib/urls";
import { requireUser } from "@/modules/auth/session";
import { barberOpenSlotAction, barberOutcomeAction } from "./actions";

export default async function BarberHomePage({ searchParams }: PageProps<"/app/me">) {
  const { user, org } = await requireUser();
  if (!user.barberId) redirect("/app");
  const [barber] = await db.select().from(barbers).where(eq(barbers.id, user.barberId));
  const sp = await searchParams;
  const tz = org.timezone;
  const now = new Date();
  const parsed = parseDateKey(typeof sp.date === "string" ? sp.date : null);
  const day = parsed ? zonedTime(parsed.year, parsed.month, parsed.day, 12, 0, tz) : now;
  const key = dateKey(day, tz);
  const p = zonedParts(day, tz);
  const shift = (n: number) => dateKey(zonedTime(p.year, p.month, p.day + n, 12, 0, tz), tz);
  const { start, end } = dayRange(day, tz);

  const month = monthRange(now, tz);
  const [items, slots, serviceRows, recovered, [monthStats]] = await Promise.all([
    db
      .select({ appt: appointments, customer: customers.name, service: services.name })
      .from(appointments)
      .leftJoin(customers, eq(customers.id, appointments.customerId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(
        and(
          eq(appointments.barberId, barber.id),
          gte(appointments.startsAt, start),
          lt(appointments.startsAt, end),
          inArray(appointments.status, ["scheduled", "confirmed", "completed", "no_show"]),
        ),
      )
      .orderBy(asc(appointments.startsAt)),
    db
      .select({ slot: openSlots, service: services.name, campaign: campaigns })
      .from(openSlots)
      .innerJoin(services, eq(services.id, openSlots.serviceId))
      .leftJoin(campaigns, eq(campaigns.openSlotId, openSlots.id))
      .where(and(eq(openSlots.barberId, barber.id), eq(openSlots.status, "open"), gte(openSlots.startsAt, start), lt(openSlots.startsAt, end))),
    db.select().from(services).where(and(eq(services.organizationId, org.id), eq(services.active, true))).orderBy(asc(services.name)),
    // Notificações: recuperações das últimas 48h para este barbeiro.
    db
      .select({ appt: appointments, customer: customers.name })
      .from(appointments)
      .leftJoin(customers, eq(customers.id, appointments.customerId))
      .where(
        and(
          eq(appointments.barberId, barber.id),
          inArray(appointments.source, ["recovery", "waitlist"]),
          gte(appointments.createdAt, new Date(now.getTime() - 2 * DAY_MS)),
        ),
      )
      .orderBy(desc(appointments.createdAt))
      .limit(5),
    db
      .select({ cents: sql<number>`coalesce(sum(${appointments.priceCents}), 0)::int` })
      .from(appointments)
      .where(
        and(
          eq(appointments.barberId, barber.id),
          eq(appointments.status, "completed"),
          gte(appointments.startsAt, month.start),
          lt(appointments.startsAt, month.end),
        ),
      ),
  ]);

  const active = items.filter((i) => i.appt.status !== "no_show");
  const next = items.find((i) => i.appt.startsAt > now && ["scheduled", "confirmed"].includes(i.appt.status));
  const recoveredToday = items.filter((i) => i.appt.source !== "manual");
  const revenue = active.reduce((sum, i) => sum + i.appt.priceCents, 0);
  const timeline = [
    ...items.map((i) => ({ kind: "appt" as const, at: i.appt.startsAt, i })),
    ...slots.map((s) => ({ kind: "slot" as const, at: s.slot.startsAt, s })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  return (
    <>
      <PageHeader
        title="Minha agenda"
        description={`${barber.name} · ${formatLongDate(day, tz)}`}
        action={
          <div className="flex items-center gap-2">
            <Link href={`/app/me?date=${shift(-1)}`} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50" aria-label="Dia anterior"><ChevronLeft className="size-4" /></Link>
            <Link href="/app/me" className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">Hoje</Link>
            <Link href={`/app/me?date=${shift(1)}`} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50" aria-label="Próximo dia"><ChevronRight className="size-4" /></Link>
          </div>
        }
      />
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      {sp.opened && <div className="mb-4"><Alert tone="green">Vaga aberta! Os clientes com mais chance já estão sendo avisados.</Alert></div>}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          {timeline.length === 0 ? (
            <Empty>Nenhum atendimento neste dia.</Empty>
          ) : (
            <ul className="space-y-2 p-3">
              {timeline.map((t) =>
                t.kind === "slot" ? (
                  <li key={t.s.slot.id} className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
                    <span><span className="tabular font-semibold">{formatTime(t.s.slot.startsAt, tz)}</span> · Vaga aberta · {t.s.service}</span>
                    {t.s.campaign && <CampaignStatus status={t.s.campaign.status} />}
                  </li>
                ) : (
                  <li
                    key={t.i.appt.id}
                    className={cn(
                      "rounded-lg border px-4 py-3 text-sm",
                      t.i.appt.source !== "manual" ? "border-green-200 bg-green-50" : "border-slate-200 bg-slate-50",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        <span className="tabular font-semibold">{formatTime(t.i.appt.startsAt, tz)}</span>
                        <span className="ml-3 font-medium">{t.i.customer ?? "Avulso"}</span>
                        <span className="ml-2 text-slate-500">{t.i.service}</span>
                      </span>
                      <span className="flex items-center gap-1.5">
                        {t.i.appt.source !== "manual" && <span className="flex items-center gap-1 text-xs font-medium text-green-700"><Sparkles className="size-3" /> Recuperado</span>}
                        <AppointmentStatus status={t.i.appt.status} />
                      </span>
                    </div>
                    {["scheduled", "confirmed"].includes(t.i.appt.status) && (
                      <div className="mt-2 flex gap-4 text-xs">
                        {(t.i.appt.startsAt > now ? [["cancel", "Cliente desmarcou → recuperar vaga", "text-red-600"]] : [["completed", "Concluir", "text-green-700"], ["no_show", "Não veio", "text-slate-500"]]).map(
                          ([outcome, label, color]) => (
                            <form key={outcome} action={barberOutcomeAction}>
                              <input type="hidden" name="id" value={t.i.appt.id} />
                              <input type="hidden" name="date" value={key} />
                              <input type="hidden" name="outcome" value={outcome} />
                              <SubmitLink
                                className={cn("font-medium hover:underline", color)}
                                confirm={
                                  outcome === "cancel"
                                    ? "Cancelar este horário e oferecer a vaga para outros clientes?"
                                    : outcome === "no_show"
                                      ? "Marcar que o cliente não veio?"
                                      : undefined
                                }
                                pendingText={outcome === "cancel" ? "Cancelando…" : outcome === "no_show" ? "Marcando…" : "Concluindo…"}
                              >
                                {label}
                              </SubmitLink>
                            </form>
                          ),
                        )}
                      </div>
                    )}
                  </li>
                ),
              )}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Próximo atendimento" />
            {next ? (
              <div className="p-5">
                <p className="text-lg font-semibold">{next.customer ?? "Avulso"}</p>
                <p className="text-sm text-slate-500">
                  {next.service} · {formatDayLabel(next.appt.startsAt, tz, now)}, {formatTime(next.appt.startsAt, tz)}–{formatTime(next.appt.endsAt, tz)}
                </p>
              </div>
            ) : (
              <Empty>Sem próximos atendimentos neste dia.</Empty>
            )}
          </Card>

          <Card>
            <CardHeader title="Resumo do dia" />
            <div className="grid grid-cols-3 gap-2 p-5 text-center">
              <div><p className="tabular text-2xl font-semibold">{active.length}</p><p className="text-xs text-slate-500">Atendimentos</p></div>
              <div><p className="tabular text-2xl font-semibold text-green-700">{recoveredToday.length}</p><p className="text-xs text-slate-500">Recuperados</p></div>
              <div><p className="tabular text-2xl font-semibold">{formatMoney(revenue)}</p><p className="text-xs text-slate-500">Faturamento</p></div>
            </div>
          </Card>

          {(barber.commissionPercent > 0 || barber.monthlyGoalCents) && (
            <Card>
              <CardHeader title="Comissão do mês" subtitle="Sobre atendimentos concluídos" />
              <div className="p-5">
                <p className="tabular text-2xl font-semibold text-green-700">
                  {formatMoney(Math.round((monthStats.cents * barber.commissionPercent) / 100))}
                </p>
                <p className="text-xs text-slate-500">
                  {barber.commissionPercent}% de {formatMoney(monthStats.cents)} faturados
                </p>
                {barber.monthlyGoalCents !== null && barber.monthlyGoalCents > 0 && (
                  <>
                    <div className="mt-3 h-2 rounded-full bg-slate-100">
                      <div
                        className="h-2 rounded-full bg-slate-800"
                        style={{ width: `${Math.min(100, (monthStats.cents / barber.monthlyGoalCents) * 100)}%` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Meta: {formatMoney(barber.monthlyGoalCents)} ({Math.round((monthStats.cents / barber.monthlyGoalCents) * 100)}%)
                    </p>
                  </>
                )}
              </div>
            </Card>
          )}

          {recovered.length > 0 && (
            <Card>
              <CardHeader title="Horários recuperados" subtitle="Últimas 48h" />
              <ul className="divide-y divide-slate-100">
                {recovered.map((r) => (
                  <li key={r.appt.id} className="flex gap-3 px-5 py-3 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" />
                    <span>
                      <b>{firstName(r.customer ?? "Cliente")}</b> confirmou {formatDayLabel(r.appt.startsAt, tz, now)} às {formatTime(r.appt.startsAt, tz)}.
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Avisar vaga livre" subtitle={barber.phone ? "Ou mande “vagou 16h” no WhatsApp da barbearia" : undefined} />
            <form action={barberOpenSlotAction} className="grid grid-cols-2 gap-3 p-5">
              <input type="hidden" name="date" value={key} />
              <Field label="Horário"><Input name="time" type="time" required step={900} /></Field>
              <Field label="Serviço">
                <Select name="serviceId">
                  {serviceRows.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
              <div className="col-span-2"><Button variant="success" className="w-full"><Megaphone className="size-4" /> Buscar cliente</Button></div>
            </form>
          </Card>

          <Card>
            <CardHeader title="Assinar sua agenda" subtitle="Google/Apple Calendar — link só de leitura" />
            <div className="p-5">
              <p className="text-xs text-slate-500">Cole esse link em &quot;Adicionar calendário por URL&quot; no seu app de calendário pessoal.</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-slate-50 px-2 py-1 font-mono text-xs">{calendarFeedUrl(barber.calendarToken)}</code>
                <CopyButton value={calendarFeedUrl(barber.calendarToken)} />
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
