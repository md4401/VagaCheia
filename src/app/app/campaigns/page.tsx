import { desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { CampaignStatus } from "@/components/status";
import { Card, Empty, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { appointments, barbers, campaigns, openSlots, services } from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { formatDayLabel, formatTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";

export default async function CampaignsPage() {
  const { org } = await requireOwner();
  const now = new Date();
  const rows = await db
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
    .where(eq(campaigns.organizationId, org.id))
    .orderBy(desc(campaigns.createdAt))
    .limit(100);

  return (
    <>
      <PageHeader title="Campanhas" description="Cada vaga aberta vira uma campanha em ondas pelo WhatsApp." />
      <Card>
        {rows.length === 0 ? (
          <Empty>Nenhuma campanha ainda. Cancele um horário ou abra uma vaga na agenda.</Empty>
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
      </Card>
    </>
  );
}
