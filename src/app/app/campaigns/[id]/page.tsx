import { and, asc, desc, eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { CampaignStatus, OfferStatus, RecoveryKindBadge } from "@/components/status";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Card, CardHeader, Empty, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { campaigns, customers, events, offers } from "@/db/schema";
import { formatMoney, formatPhone, isUuid, percent } from "@/lib/format";
import { formatDayLabel, formatTime } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { COMPONENT_LABELS, type ScoreComponent } from "@/modules/ranking/score";
import { getSlotContext } from "@/modules/slots";
import { reopenCampaignAction } from "../actions";

const EVENT_LABELS: Record<string, string> = {
  "slot.opened": "Vaga aberta",
  "campaign.created": "Campanha criada",
  "campaign.wave_sent": "Onda enviada",
  "offer.clicked": "Cliente abriu a oferta",
  "offer.declined": "Cliente recusou",
  "offer.lost": "Cliente chegou tarde",
  "booking.created": "Reserva criada",
  "slot.filled": "Vaga preenchida",
  "revenue.recovered": "Receita recuperada",
  "campaign.ended": "Campanha encerrada",
  "slot.expired": "Vaga expirou",
};

export default async function CampaignPage({ params }: PageProps<"/app/campaigns/[id]">) {
  const { org } = await requireOwner();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [campaign] = await db.select().from(campaigns).where(and(eq(campaigns.id, id), eq(campaigns.organizationId, org.id)));
  if (!campaign) notFound();
  const ctx = (await getSlotContext(db, campaign.openSlotId))!;
  const tz = org.timezone;

  const offerRows = await db
    .select({ offer: offers, customer: customers })
    .from(offers)
    .innerJoin(customers, eq(customers.id, offers.customerId))
    .where(eq(offers.campaignId, campaign.id))
    .orderBy(asc(offers.wave), desc(offers.score));

  // Trilha: cancelamento → campanha → mensagem → clique → reserva → receita.
  const trail = await db
    .select()
    .from(events)
    .where(
      and(
        eq(events.organizationId, org.id),
        sql`(${events.data}->>'campaignId' = ${campaign.id} OR ${events.data}->>'slotId' = ${ctx.slot.id})`,
      ),
    )
    .orderBy(asc(events.id));

  const funnel = {
    sent: offerRows.length,
    clicked: offerRows.filter((o) => o.offer.clickedAt || o.offer.status === "accepted").length,
    accepted: offerRows.filter((o) => o.offer.status === "accepted").length,
  };
  const canReopen = campaign.status === "exhausted" && ctx.slot.status === "open";

  return (
    <>
      <PageHeader
        title={`${formatTime(ctx.slot.startsAt, tz)} · ${ctx.service.name} com ${ctx.barber.name}`}
        description={`${formatDayLabel(ctx.slot.startsAt, tz)} · ${formatMoney(ctx.slot.priceCents)} · ${ctx.slot.origin === "cancellation" ? "vaga de cancelamento" : "vaga aberta manualmente"}`}
        action={
          <div className="flex items-center gap-3">
            <CampaignStatus status={campaign.status} />
            {canReopen && (
              <form action={reopenCampaignAction}>
                <input type="hidden" name="id" value={campaign.id} />
                <SubmitButton size="sm" variant="secondary" pendingText="Reabrindo…">Reabrir campanha</SubmitButton>
              </form>
            )}
          </div>
        }
      />
      {funnel.sent > 0 && (
        <Card className="mb-6 p-5">
          <p className="mb-3 text-sm font-medium text-slate-900">Funil desta campanha</p>
          <div className="grid grid-cols-3 gap-4 text-center text-sm">
            {[
              { label: "Avisados", value: funnel.sent },
              { label: "Abriram", value: funnel.clicked },
              { label: "Reservaram", value: funnel.accepted },
            ].map((s) => (
              <div key={s.label}>
                <p className="tabular text-2xl font-semibold">{s.value}</p>
                <p className="text-xs text-slate-500">{s.label}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Candidatos" subtitle="Ordem de envio e por que cada cliente foi escolhido" />
          {offerRows.length === 0 ? (
            <Empty>Nenhum cliente elegível ainda (opt-in, sem horário marcado, fora do cooldown).</Empty>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Onda</Th>
                  <Th>Cliente</Th>
                  <Th>Score</Th>
                  <Th>Principais motivos</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {offerRows.map(({ offer, customer }) => {
                  const top = (Object.entries(offer.scoreBreakdown) as [ScoreComponent, number][])
                    .filter(([k]) => k !== "incremental")
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 2);
                  return (
                    <tr key={offer.id}>
                      <Td className="tabular">{offer.wave}</Td>
                      <Td>
                        <p className="font-medium text-slate-900">{customer.name}</p>
                        <p className="text-xs text-slate-500">{formatPhone(customer.phone)}</p>
                      </Td>
                      <Td className="tabular font-medium">{percent(offer.score)}</Td>
                      <Td className="text-xs">
                        <div className="flex flex-wrap gap-1">
                          {offer.fromWaitlist && <Badge tone="violet">Lista de espera</Badge>}
                          <RecoveryKindBadge kind={offer.recoveryKind} />
                          {top.map(([k]) => <Badge key={k}>{COMPONENT_LABELS[k] ?? k}</Badge>)}
                        </div>
                      </Td>
                      <Td><OfferStatus status={offer.status} /></Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Linha do tempo" />
          <ol className="space-y-3 p-5">
            {trail.map((e) => (
              <li key={e.id} className="flex gap-3 text-sm">
                <span className="tabular w-12 shrink-0 text-xs text-slate-400">{formatTime(e.createdAt, tz)}</span>
                <span className="text-slate-700">
                  {EVENT_LABELS[e.type] ?? e.type}
                  {e.type === "campaign.wave_sent" && ` ${e.data.wave} (${e.data.offers} clientes)`}
                  {e.type === "revenue.recovered" && ` · ${formatMoney(Number(e.data.priceCents))} em ${e.data.minutesToFill} min`}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}
