import { and, desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { CampaignStatus } from "@/components/status";
import { SubmitButton } from "@/components/submit-button";
import { Card, Empty, PageHeader, Select, StatCard, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { appointments, barbers, campaigns, openSlots, services } from "@/db/schema";
import { formatMoney, percent } from "@/lib/format";
import { formatDayLabel, formatTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { closeAllStuckAction } from "./actions";

const STATUS_LABELS: Record<string, string> = {
  running: "Em andamento",
  filled: "Preenchida",
  exhausted: "Sem candidatos",
  expired: "Expirada",
  cancelled: "Cancelada",
};

const PAGE_SIZE = 25;

export default async function CampaignsPage({ searchParams }: PageProps<"/app/campaigns">) {
  const { org } = await requireOwner();
  const now = new Date();
  const sp = await searchParams;
  const status = typeof sp.status === "string" ? sp.status : "";
  const barberId = typeof sp.barberId === "string" ? sp.barberId : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const barberRows = await db.select().from(barbers).where(eq(barbers.organizationId, org.id)).orderBy(barbers.name);

  const filters = [
    eq(campaigns.organizationId, org.id),
    ...(status ? [eq(campaigns.status, status as (typeof campaigns.$inferSelect)["status"])] : []),
    ...(barberId ? [eq(openSlots.barberId, barberId)] : []),
  ];

  const [rows, [summary], [{ total }], [{ stuckCount }]] = await Promise.all([
    db
      .select({
        campaign: campaigns,
        slot: openSlots,
        barber: barbers.name,
        service: services.name,
        recoveryKind: appointments.recoveryKind,
        offers: sql<number>`(select count(*) from offers o where o.campaign_id = ${campaigns.id})::int`,
      })
      .from(campaigns)
      .innerJoin(openSlots, eq(openSlots.id, campaigns.openSlotId))
      .innerJoin(barbers, eq(barbers.id, openSlots.barberId))
      .innerJoin(services, eq(services.id, openSlots.serviceId))
      .leftJoin(appointments, eq(appointments.id, openSlots.filledAppointmentId))
      .where(and(...filters))
      .orderBy(desc(campaigns.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({
        total: sql<number>`count(*)::int`,
        filled: sql<number>`count(*) filter (where ${campaigns.status} = 'filled')::int`,
        recoveredCents: sql<number>`coalesce(sum(${openSlots.priceCents}) filter (where ${campaigns.status} = 'filled'), 0)::int`,
      })
      .from(campaigns)
      .innerJoin(openSlots, eq(openSlots.id, campaigns.openSlotId))
      .where(and(eq(campaigns.organizationId, org.id))),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(campaigns)
      .innerJoin(openSlots, eq(openSlots.id, campaigns.openSlotId))
      .where(and(...filters)),
    db
      .select({ stuckCount: sql<number>`count(*)::int` })
      .from(campaigns)
      .innerJoin(openSlots, eq(openSlots.id, campaigns.openSlotId))
      .where(and(eq(campaigns.organizationId, org.id), eq(campaigns.status, "exhausted"), eq(openSlots.status, "open"))),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (overrides: Record<string, string>) => {
    const params = new URLSearchParams({ ...(status && { status }), ...(barberId && { barberId }) });
    for (const [k, v] of Object.entries(overrides)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    const str = params.toString();
    return str ? `?${str}` : "";
  };

  return (
    <>
      <PageHeader
        title="Campanhas"
        description="Cada vaga aberta vira uma campanha em ondas pelo WhatsApp."
        action={
          <div className="flex flex-wrap items-center gap-3">
            {stuckCount > 0 && (
              <form action={closeAllStuckAction}>
                <SubmitButton
                  size="sm"
                  variant="ghost"
                  confirm={`Encerrar ${stuckCount} ${stuckCount === 1 ? "campanha emperrada" : "campanhas emperradas"}? As vagas ficam fechadas e param de avisar.`}
                  pendingText="Encerrando…"
                >
                  Encerrar {stuckCount} emperrada{stuckCount === 1 ? "" : "s"}
                </SubmitButton>
              </form>
            )}
            <Link
              href={`/app/campaigns/export${qs({})}`}
              className="text-sm font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
            >
              Exportar CSV
            </Link>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <StatCard label="Campanhas (total)" value={summary.total} />
        <StatCard label="Taxa de recuperação" value={summary.total ? percent(summary.filled / summary.total) : "—"} hint={`${summary.filled} preenchidas`} />
        <StatCard label="Receita recuperada" value={formatMoney(summary.recoveredCents)} highlight />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
          <form action="/app/campaigns" className="flex flex-wrap items-center gap-2">
            <Select name="status" defaultValue={status} className="h-9 w-auto">
              <option value="">Todos os status</option>
              {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </Select>
            <Select name="barberId" defaultValue={barberId} className="h-9 w-auto">
              <option value="">Todos os barbeiros</option>
              {barberRows.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
            <button type="submit" className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm hover:bg-slate-50">Filtrar</button>
            {(status || barberId) && (
              <Link href="/app/campaigns" className="text-xs text-slate-500 hover:text-slate-900 hover:underline">Limpar filtros</Link>
            )}
          </form>
        </div>

        {rows.length === 0 ? (
          <Empty>Nenhuma campanha encontrada. Cancele um horário ou abra uma vaga na agenda.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Horário</Th>
                <Th>Serviço</Th>
                <Th>Origem</Th>
                <Th>Status</Th>
                <Th>Avisados</Th>
                <Th>Resultado</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.campaign.id} className="hover:bg-slate-50">
                  <Td>
                    <Link href={`/app/campaigns/${r.campaign.id}`} className="tabular font-medium text-slate-900 hover:underline">
                      {formatTime(r.slot.startsAt, org.timezone)}
                    </Link>
                    <span className="ml-2 text-xs text-slate-500">{formatDayLabel(r.slot.startsAt, org.timezone, now)}</span>
                  </Td>
                  <Td>{r.service} · {r.barber}</Td>
                  <Td className="text-xs">{r.slot.origin === "cancellation" ? "Cancelamento" : "Vaga manual"}</Td>
                  <Td><CampaignStatus status={r.campaign.status} /></Td>
                  <Td className="tabular">{r.offers} <span className="text-xs text-slate-400">({r.campaign.currentWave} ondas)</span></Td>
                  <Td className="text-xs">
                    {r.campaign.status === "filled" ? (
                      <span className="font-medium text-green-700">
                        +{formatMoney(r.slot.priceCents)} {r.recoveryKind === "reactivation" ? "(receita nova)" : ""}
                      </span>
                    ) : r.campaign.status === "running" ? (
                      "Aguardando respostas"
                    ) : (
                      "Sem reserva"
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm sm:px-5">
            <span className="text-xs text-slate-500">Página {page} de {totalPages}</span>
            <div className="flex gap-2">
              {page > 1 && <Link href={`/app/campaigns${qs({ page: String(page - 1) })}`} className="text-accent hover:underline">← Anterior</Link>}
              {page < totalPages && <Link href={`/app/campaigns${qs({ page: String(page + 1) })}`} className="text-accent hover:underline">Próxima →</Link>}
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
