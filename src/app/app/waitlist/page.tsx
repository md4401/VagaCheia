import { and, asc, eq, sql } from "drizzle-orm";
import { SubmitButton } from "@/components/submit-button";
import { StopPropagation } from "@/components/stop-propagation";
import { Alert, Badge, Button, Card, CardHeader, Empty, ExpandableRow, Field, Input, PageHeader, Select, Table, Th } from "@/components/ui";
import { db } from "@/db";
import { barbers, customers } from "@/db/schema";
import { formatPhone } from "@/lib/format";
import { dateKey, formatDayLabel, formatTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { classifyRecovery } from "@/modules/ranking/score";
import { addWaitlistAction, cancelWaitlistAction, editWaitlistAction } from "./actions";

type WaitlistRow = {
  id: string;
  customer_id: string;
  barber_id: string | null;
  service_id: string | null;
  window_start: Date;
  window_end: Date;
  status: "active" | "fulfilled" | "cancelled" | "expired";
  customer_name: string;
  customer_phone: string;
  barber_name: string | null;
  visits: number;
  days_since_last: number | null;
  median_gap: number | null;
};

export default async function WaitlistPage({ searchParams }: PageProps<"/app/waitlist">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const now = new Date();
  const allRows = (await db.execute(sql`
    WITH visits AS (
      SELECT customer_id, starts_at,
             extract(epoch FROM starts_at - lag(starts_at) OVER (PARTITION BY customer_id ORDER BY starts_at)) / 86400 AS gap
      FROM appointments
      WHERE organization_id = ${org.id} AND status = 'completed' AND customer_id IS NOT NULL
    )
    SELECT w.id, w.customer_id, w.barber_id, w.service_id, w.window_start, w.window_end, w.status,
           c.name AS customer_name, c.phone AS customer_phone, b.name AS barber_name,
           (SELECT count(*) FROM visits v WHERE v.customer_id = c.id)::int AS visits,
           extract(epoch FROM ${now.toISOString()}::timestamptz - (SELECT max(starts_at) FROM visits v WHERE v.customer_id = c.id)) / 86400 AS days_since_last,
           (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY gap) FROM visits v WHERE v.customer_id = c.id AND gap IS NOT NULL) AS median_gap
    FROM waitlist_entries w
    JOIN customers c ON c.id = w.customer_id
    LEFT JOIN barbers b ON b.id = w.barber_id
    WHERE w.organization_id = ${org.id} AND w.window_end >= ${now.toISOString()}::timestamptz
  `)) as unknown as WaitlistRow[];

  // Prioridade real (não fabricada): quem está mais atrasado no ciclo de corte
  // entra na frente — mesma lógica usada para escolher quem recebe a oferta
  // quando a vaga realmente abre (ver rankCandidates).
  const priorityRank = (r: WaitlistRow) => {
    const kind = classifyRecovery({ visits: r.visits, avgIntervalDays: r.median_gap, daysSinceLast: r.days_since_last });
    if (r.visits === 0) return 1;
    return kind === "reactivation" ? 2 : 0;
  };
  const rows = allRows
    .map((r) => ({
      entry: { id: r.id, barberId: r.barber_id, windowStart: r.window_start, windowEnd: r.window_end, status: r.status },
      customer: { name: r.customer_name, phone: r.customer_phone },
      barber: r.barber_name,
      priority: priorityRank(r),
    }))
    .sort((a, b) => {
      if (a.entry.status !== b.entry.status) return a.entry.status === "active" ? -1 : 1;
      if (a.priority !== b.priority) return b.priority - a.priority;
      return a.entry.windowStart.getTime() - b.entry.windowStart.getTime();
    });
  const barberRows = await db.select().from(barbers).where(and(eq(barbers.organizationId, org.id), eq(barbers.active, true)));
  const customerRows = await db.select({ name: customers.name, phone: customers.phone }).from(customers).where(eq(customers.organizationId, org.id)).orderBy(asc(customers.name));
  const tz = org.timezone;

  return (
    <>
      <PageHeader
        title="Lista de espera"
        description="“Se abrir algo com o Lucas amanhã depois das 18h, me avise.” Quem está aqui recebe a vaga antes de todo mundo."
      />
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          {rows.length === 0 ? (
            <Empty>Ninguém na lista de espera. Clientes que perdem uma vaga podem entrar com um toque no WhatsApp.</Empty>
          ) : (
            <Table>
              <thead><tr><Th>Cliente</Th><Th>Quando</Th><Th>Barbeiro</Th><Th>Status</Th><Th /></tr></thead>
              <tbody>
                {rows.map(({ entry, customer, barber, priority }) => (
                  <ExpandableRow
                    key={entry.id}
                    colSpan={5}
                    summaryClassName="grid cursor-pointer grid-cols-[1fr_auto_auto_auto_auto] items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm marker:content-none sm:px-5 [&::-webkit-details-marker]:hidden"
                    summary={
                      <>
                        <span>
                          <span className="font-medium text-slate-900">{customer.name}</span>
                          <span className="ml-2 text-xs text-slate-500">{formatPhone(customer.phone)}</span>
                          {entry.status === "active" && priority === 2 && (
                            <span className="ml-1.5" title="Cliente atrasado no ciclo de corte — mesma prioridade que teria numa oferta real">
                              <Badge tone="amber">Prioridade alta</Badge>
                            </span>
                          )}
                        </span>
                        <span className="tabular hidden text-xs text-slate-600 sm:inline">
                          {dateKey(entry.windowStart, tz) === dateKey(entry.windowEnd, tz)
                            ? `${formatDayLabel(entry.windowStart, tz, now)}, ${formatTime(entry.windowStart, tz)}–${formatTime(entry.windowEnd, tz)}`
                            : `até ${formatDayLabel(entry.windowEnd, tz, now)}`}
                          {entry.status === "active" && (
                            <span className="ml-1.5 text-slate-400">
                              ·{" "}
                              {(() => {
                                const hoursLeft = (entry.windowEnd.getTime() - now.getTime()) / 3_600_000;
                                if (hoursLeft <= 0) return "expirando";
                                if (hoursLeft < 24) return `expira em ${Math.round(hoursLeft)}h`;
                                return `expira em ${Math.round(hoursLeft / 24)}d`;
                              })()}
                            </span>
                          )}
                        </span>
                        <span className="hidden text-xs text-slate-600 sm:inline">{barber ?? "Qualquer um"}</span>
                        <span>
                          {entry.status === "active" ? <Badge tone="violet">Aguardando</Badge> : entry.status === "fulfilled" ? <Badge tone="green">Atendido</Badge> : <Badge>Cancelado</Badge>}
                        </span>
                        <span className="text-right">
                          {entry.status === "active" && (
                            <StopPropagation>
                              <form action={cancelWaitlistAction}>
                                <input type="hidden" name="id" value={entry.id} />
                                <SubmitButton size="sm" variant="ghost" confirm="Remover este pedido da lista de espera?" pendingText="Removendo…">
                                  Remover
                                </SubmitButton>
                              </form>
                            </StopPropagation>
                          )}
                        </span>
                      </>
                    }
                  >
                    {entry.status === "active" && (
                      <div className="border-b border-slate-100 bg-slate-50 px-4 py-4 sm:px-5">
                        <form action={editWaitlistAction} className="flex flex-wrap items-end gap-3">
                          <input type="hidden" name="id" value={entry.id} />
                          <Field label="Dia"><Input name="date" type="date" required defaultValue={dateKey(entry.windowStart, tz)} className="w-auto" /></Field>
                          <Field label="A partir de"><Input name="from" type="time" required defaultValue={formatTime(entry.windowStart, tz)} className="w-auto" /></Field>
                          <Field label="Até"><Input name="to" type="time" required defaultValue={formatTime(entry.windowEnd, tz)} className="w-auto" /></Field>
                          <Field label="Barbeiro">
                            <Select name="barberId" defaultValue={entry.barberId ?? ""} className="w-auto">
                              <option value="">Qualquer um</option>
                              {barberRows.map((br) => <option key={br.id} value={br.id}>{br.name}</option>)}
                            </Select>
                          </Field>
                          <SubmitButton size="sm" variant="secondary" pendingText="Salvando…">Salvar alterações</SubmitButton>
                        </form>
                      </div>
                    )}
                  </ExpandableRow>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Adicionar pedido" />
          <form action={addWaitlistAction} className="space-y-3 p-5">
            <Field label="Cliente"><Input name="customer" list="wl-customers" required placeholder="Nome ou telefone" /></Field>
            <Field label="Dia"><Input name="date" type="date" required defaultValue={dateKey(now, tz)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="A partir de"><Input name="from" type="time" required defaultValue="18:00" /></Field>
              <Field label="Até"><Input name="to" type="time" required defaultValue={`${org.closeHour}:00`} /></Field>
            </div>
            <Field label="Barbeiro">
              <Select name="barberId">
                <option value="">Qualquer um</option>
                {barberRows.map((br) => <option key={br.id} value={br.id}>{br.name}</option>)}
              </Select>
            </Field>
            <Button>Adicionar</Button>
          </form>
          <datalist id="wl-customers">
            {customerRows.map((c) => <option key={c.phone} value={formatPhone(c.phone)}>{c.name}</option>)}
          </datalist>
        </Card>
      </div>
    </>
  );
}
