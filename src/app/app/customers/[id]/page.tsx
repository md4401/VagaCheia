import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/lib/format";
import { AppointmentStatus, OfferStatus } from "@/components/status";
import { Alert, Badge, Card, CardHeader, Empty, Field, Input, PageHeader, Table, Td, Textarea, Th } from "@/components/ui";
import { CopyButton } from "@/components/copy-button";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { appointments, barbers, customers, offers, services } from "@/db/schema";
import { formatPhone, percent } from "@/lib/format";
import { formatDayLabel, formatTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { packageSummary } from "@/modules/packages/service";
import { getPackageSubscription } from "@/modules/packages/billing";
import { mercadoPagoEnabled } from "@/modules/billing/mercadopago";
import {
  cancelPackageBillingAction,
  deleteCustomerAction,
  sellPackageAction,
  sendManualMessageAction,
  startPackageBillingAction,
  updateCustomerAction,
} from "./actions";

export default async function CustomerPage({ params, searchParams }: PageProps<"/app/customers/[id]">) {
  const { org } = await requireOwner();
  const { id } = await params;
  const sp = await searchParams;
  const tz = org.timezone;
  if (!isUuid(id)) notFound();

  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, id), eq(customers.organizationId, org.id)));
  if (!customer || customer.deletedAt) notFound();

  const [stats] = (await db.execute(sql`
    WITH visits AS (
      SELECT starts_at,
             extract(epoch FROM starts_at - lag(starts_at) OVER (ORDER BY starts_at)) / 86400 AS gap
      FROM appointments
      WHERE organization_id = ${org.id} AND customer_id = ${id} AND status = 'completed'
    )
    SELECT count(*)::int AS visits, max(starts_at) AS last_visit,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY gap) AS median_gap
    FROM visits`)) as unknown as { visits: number; last_visit: Date | null; median_gap: number | null }[];

  const now = new Date();
  const addonServices = alias(services, "addon_services");
  const upcoming = await db
    .select({ appointment: appointments, barber: barbers, service: services, addon: addonServices.name })
    .from(appointments)
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(addonServices, eq(addonServices.id, appointments.addonServiceId))
    .where(
      and(
        eq(appointments.organizationId, org.id),
        eq(appointments.customerId, id),
        sql`${appointments.status} IN ('scheduled', 'confirmed')`,
      ),
    )
    .orderBy(appointments.startsAt);

  const past = await db
    .select({ appointment: appointments, barber: barbers, service: services, addon: addonServices.name })
    .from(appointments)
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(addonServices, eq(addonServices.id, appointments.addonServiceId))
    .where(
      and(
        eq(appointments.organizationId, org.id),
        eq(appointments.customerId, id),
        sql`${appointments.status} NOT IN ('scheduled', 'confirmed')`,
      ),
    )
    .orderBy(desc(appointments.startsAt))
    .limit(20);

  const offerRows = await db
    .select()
    .from(offers)
    .where(and(eq(offers.organizationId, org.id), eq(offers.customerId, id)))
    .orderBy(desc(offers.sentAt))
    .limit(20);

  // Visitas concluídas por mês, últimos 6 meses — dá uma noção rápida de frequência.
  const monthlyVisits = (await db.execute(sql`
    SELECT to_char(date_trunc('month', starts_at), 'Mon') AS label, count(*)::int AS n
    FROM appointments
    WHERE organization_id = ${org.id} AND customer_id = ${id} AND status = 'completed'
      AND starts_at >= date_trunc('month', now()) - interval '5 months'
    GROUP BY 1, date_trunc('month', starts_at)
    ORDER BY date_trunc('month', starts_at)`)) as unknown as { label: string; n: number }[];
  const maxVisits = Math.max(1, ...monthlyVisits.map((m) => m.n));

  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const portalLink = `${appUrl}/c/${customer.portalToken}`;
  const pkg = await packageSummary(db, id, now);
  const packageSub = await getPackageSubscription(db, id);

  return (
    <>
      <PageHeader
        title={customer.name}
        description={formatPhone(customer.phone)}
        action={customer.optedIn ? <Badge tone="green">Aceita avisos</Badge> : <Badge tone={customer.optedOutAt ? "red" : "slate"}>{customer.optedOutAt ? "Pediu p/ sair" : "Sem opt-in"}</Badge>}
      />
      <div className="mb-4">
        <Link href="/app/customers" className="text-sm text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline">
          ← Voltar para clientes
        </Link>
      </div>
      {typeof sp.error === "string" && <div className="mb-4"><Alert>{sp.error}</Alert></div>}
      {typeof sp.saved === "string" && <div className="mb-4"><Alert tone="green">Cliente atualizado.</Alert></div>}
      {typeof sp.sent === "string" && <div className="mb-4"><Alert tone="green">Mensagem enviada.</Alert></div>}
      {typeof sp.packageSold === "string" && <div className="mb-4"><Alert tone="green">Pacote registrado.</Alert></div>}
      {typeof sp.billingActivated === "string" && (
        <div className="mb-4"><Alert tone="green">Cobrança automática ativada (modo de desenvolvimento: sem cobrança real).</Alert></div>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card>
            <CardHeader
              title="Resumo"
              subtitle={`${stats?.visits ?? 0} atendimentos concluídos${stats?.last_visit ? ` · última visita ${formatDayLabel(new Date(stats.last_visit), tz, now)}` : ""}${stats?.median_gap ? ` · ciclo de ${Math.round(stats.median_gap)} dias` : ""}`}
            />
            {monthlyVisits.some((m) => m.n > 0) && (
              <div className="flex items-end gap-3 px-5 py-4">
                {monthlyVisits.map((m) => (
                  <div key={m.label} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex h-16 w-full items-end">
                      <div className="w-full rounded-t bg-slate-800" style={{ height: `${(m.n / maxVisits) * 100}%` }} />
                    </div>
                    <span className="tabular text-xs font-medium text-slate-700">{m.n}</span>
                    <span className="text-[10px] text-slate-400">{m.label}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Próximos horários" />
            {upcoming.length === 0 ? (
              <Empty>Sem horários futuros.</Empty>
            ) : (
              <Table>
                <thead><tr><Th>Quando</Th><Th>Barbeiro</Th><Th>Serviço</Th><Th>Status</Th><Th /></tr></thead>
                <tbody>
                  {upcoming.map((r) => (
                    <tr key={r.appointment.id}>
                      <Td>{formatDayLabel(r.appointment.startsAt, tz, now)} · {formatTime(r.appointment.startsAt, tz)}</Td>
                      <Td>{r.barber.name}</Td>
                      <Td>{r.service.name}{r.addon && <span className="ml-1 text-xs text-slate-400">+ {r.addon}</span>}</Td>
                      <Td><AppointmentStatus status={r.appointment.status} /></Td>
                      <Td>{r.appointment.source !== "manual" && <Badge tone="green">Recuperado</Badge>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Últimos atendimentos" subtitle="Até 20 mais recentes" />
            {past.length === 0 ? (
              <Empty>Sem atendimentos anteriores.</Empty>
            ) : (
              <Table>
                <thead><tr><Th>Quando</Th><Th>Barbeiro</Th><Th>Serviço</Th><Th>Status</Th><Th /></tr></thead>
                <tbody>
                  {past.map((r) => (
                    <tr key={r.appointment.id}>
                      <Td>{formatDayLabel(r.appointment.startsAt, tz, now)} · {formatTime(r.appointment.startsAt, tz)}</Td>
                      <Td>{r.barber.name}</Td>
                      <Td>{r.service.name}{r.addon && <span className="ml-1 text-xs text-slate-400">+ {r.addon}</span>}</Td>
                      <Td><AppointmentStatus status={r.appointment.status} /></Td>
                      <Td>{r.appointment.source !== "manual" && <Badge tone="green">Recuperado</Badge>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Ofertas de vaga" subtitle="Até 20 mais recentes" />
            {offerRows.length === 0 ? (
              <Empty>Nenhuma oferta enviada ainda.</Empty>
            ) : (
              <Table>
                <thead><tr><Th>Campanha</Th><Th>Status</Th><Th>Score</Th></tr></thead>
                <tbody>
                  {offerRows.map((o) => (
                    <tr key={o.id}>
                      <Td>{formatDayLabel(o.sentAt, tz, now)} · {formatTime(o.sentAt, tz)}</Td>
                      <Td><OfferStatus status={o.status} /></Td>
                      <Td className="tabular">{percent(o.score)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Editar cliente" />
            <form action={updateCustomerAction} className="space-y-3 p-5">
              <input type="hidden" name="id" value={customer.id} />
              <Field label="Nome"><Input name="name" defaultValue={customer.name} required /></Field>
              <Field label="WhatsApp"><Input name="phone" defaultValue={formatPhone(customer.phone)} required /></Field>
              <Field label="Aniversário" hint="Opcional — usado para campanhas de data especial"><Input name="birthday" type="date" defaultValue={customer.birthday ?? ""} /></Field>
              <Field label="Notas"><Textarea name="notes" defaultValue={customer.notes ?? ""} rows={4} /></Field>
              <SubmitButton pendingText="Salvando…">Salvar</SubmitButton>
            </form>
          </Card>

          <Card>
            <CardHeader title="Enviar mensagem" subtitle="Vai pelo WhatsApp (ou aparece no simulador, se ainda não configurado)" />
            <form action={sendManualMessageAction} className="space-y-3 p-5">
              <input type="hidden" name="id" value={customer.id} />
              <Textarea name="text" required rows={3} placeholder="Escreva a mensagem…" />
              <SubmitButton size="sm" variant="secondary" pendingText="Enviando…">Enviar</SubmitButton>
            </form>
          </Card>

          <Card>
            <CardHeader
              title="Pacote de cortes"
              subtitle="Controle de uso só — a cobrança é feita por fora, como num atendimento avulso"
            />
            <div className="space-y-4 p-5">
              {pkg.active ? (
                <div>
                  <p className="text-2xl font-semibold">
                    <span className="tabular">{pkg.active.totalCuts - pkg.active.usedCuts}</span>
                    <span className="text-sm font-normal text-slate-500"> de {pkg.active.totalCuts} restantes</span>
                  </p>
                  {pkg.active.expiresAt && (
                    <p className="mt-1 text-xs text-slate-500">Vale até {formatDayLabel(pkg.active.expiresAt, tz, now)}</p>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">Sem pacote ativo no momento.</p>
              )}
              <form action={sellPackageAction} className="space-y-3 border-t border-slate-100 pt-4">
                <input type="hidden" name="id" value={customer.id} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Cortes"><Input name="totalCuts" type="number" min={1} defaultValue={4} required /></Field>
                  <Field label="Preço total (R$)"><Input name="price" inputMode="decimal" required /></Field>
                </div>
                <Field label="Válido até" hint="Opcional"><Input name="expiresAt" type="date" /></Field>
                <SubmitButton size="sm" variant="secondary" pendingText="Registrando…">Registrar novo pacote</SubmitButton>
              </form>
              {pkg.history.length > 0 && (
                <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
                  {pkg.history.length} {pkg.history.length === 1 ? "pacote registrado" : "pacotes registrados"} ao todo
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Cobrança automática"
              subtitle="Renova o pacote sozinho todo mês via Mercado Pago, cobrando o cliente direto"
            />
            <div className="space-y-4 p-5">
              {packageSub && packageSub.status !== "cancelled" ? (
                <div className="space-y-3">
                  <p className="text-sm">
                    {packageSub.totalCuts} cortes / mês · {formatPhone(customer.phone)}{" "}
                    <Badge tone={packageSub.status === "active" ? "green" : packageSub.status === "past_due" ? "red" : "amber"}>
                      {packageSub.status === "active" ? "Ativa" : packageSub.status === "past_due" ? "Pagamento pendente" : "Aguardando pagamento"}
                    </Badge>
                  </p>
                  <p className="text-xs text-slate-500">{packageSub.payerEmail}</p>
                  <form action={cancelPackageBillingAction}>
                    <input type="hidden" name="customerId" value={customer.id} />
                    <input type="hidden" name="subscriptionId" value={packageSub.id} />
                    <SubmitButton size="sm" variant="ghost" confirm="Cancelar a cobrança automática deste cliente?" pendingText="Cancelando…">
                      Cancelar cobrança automática
                    </SubmitButton>
                  </form>
                </div>
              ) : (
                <form action={startPackageBillingAction} className="space-y-3">
                  <input type="hidden" name="id" value={customer.id} />
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Cortes / mês"><Input name="totalCuts" type="number" min={1} defaultValue={4} required /></Field>
                    <Field label="Preço mensal (R$)"><Input name="price" inputMode="decimal" required /></Field>
                  </div>
                  <Field label="E-mail do cliente" hint="Usado só para a cobrança no Mercado Pago">
                    <Input name="payerEmail" type="email" required />
                  </Field>
                  {!mercadoPagoEnabled() && (
                    <p className="text-xs text-slate-500">Mercado Pago não configurado: ativar aqui já credita o pacote direto, para teste.</p>
                  )}
                  <SubmitButton size="sm" variant="secondary" pendingText="Ativando…">Ativar cobrança automática</SubmitButton>
                </form>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Link Meus horários" subtitle="Página onde o cliente vê e cancela os próprios horários" />
            <div className="space-y-2 p-5">
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">{portalLink}</code>
                <CopyButton value={portalLink} />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="LGPD" />
            <div className="space-y-3 p-5">
              <a
                href={`/app/customers/${customer.id}/export`}
                className="block text-sm font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
              >
                Exportar dados (JSON)
              </a>
              <form action={deleteCustomerAction}>
                <input type="hidden" name="id" value={customer.id} />
                <SubmitButton
                  variant="danger"
                  pendingText="Excluindo…"
                  confirm="Excluir os dados pessoais deste cliente? Isso não pode ser desfeito."
                >
                  Excluir dados do cliente
                </SubmitButton>
              </form>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
