import { and, asc, desc, eq, gte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { SubmitButton } from "@/components/submit-button";
import { StopPropagation } from "@/components/stop-propagation";
import { Alert, Badge, Button, Card, CardHeader, Empty, Field, Input, PageHeader, Select, Table, Th } from "@/components/ui";
import { db } from "@/db";
import { barbers, customers, waitlistEntries } from "@/db/schema";
import { formatPhone } from "@/lib/format";
import { dateKey, formatDayLabel, formatTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { addWaitlistAction, cancelWaitlistAction, editWaitlistAction } from "./actions";

export default async function WaitlistPage({ searchParams }: PageProps<"/app/waitlist">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const now = new Date();
  const b = alias(barbers, "b");
  const rows = await db
    .select({ entry: waitlistEntries, customer: customers, barber: b.name })
    .from(waitlistEntries)
    .innerJoin(customers, eq(customers.id, waitlistEntries.customerId))
    .leftJoin(b, eq(b.id, waitlistEntries.barberId))
    .where(and(eq(waitlistEntries.organizationId, org.id), gte(waitlistEntries.windowEnd, now)))
    .orderBy(desc(waitlistEntries.status), asc(waitlistEntries.windowStart));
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
                {rows.map(({ entry, customer, barber }) => (
                  <tr key={entry.id}>
                    <td colSpan={5} className="p-0">
                      <details>
                        <summary className="grid cursor-pointer grid-cols-[1fr_auto_auto_auto_auto] items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm marker:content-none sm:px-5 [&::-webkit-details-marker]:hidden">
                          <span>
                            <span className="font-medium text-slate-900">{customer.name}</span>
                            <span className="ml-2 text-xs text-slate-500">{formatPhone(customer.phone)}</span>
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
                        </summary>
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
                      </details>
                    </td>
                  </tr>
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
