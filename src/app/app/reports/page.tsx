import { sql } from "drizzle-orm";
import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { Card, CardHeader, Empty, PageHeader, Table, Td, Th } from "@/components/ui";
import { db } from "@/db";
import { formatMoney, percent } from "@/lib/format";
import { monthRange } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { holdoutReport, MIN_EXPERIMENT_DAYS } from "@/modules/experiments/holdout";
import { networkRecoveryRate } from "@/modules/benchmark/service";
import { formatDayLabel } from "@/lib/time";

type Row = Record<string, string | number | null>;

const WEEKDAY_LABELS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const BLOCK_LABELS: Record<number, string> = { 1: "0h–6h", 2: "6h–12h", 3: "12h–18h", 4: "18h–24h" };

export default async function ReportsPage() {
  const { org } = await requireOwner();
  const now = new Date();
  const month = monthRange(now, org.timezone);
  const range = sql`${month.start.toISOString()}::timestamptz AND ${month.end.toISOString()}::timestamptz`;

  const [holdout, ownRecovery, network, byBarber, byOrigin, byWave, byDayHour] = await Promise.all([
    holdoutReport(db, org, now),
    db.execute(sql`
      SELECT count(*) FILTER (WHERE status = 'filled')::int AS filled,
             count(*) FILTER (WHERE status IN ('filled', 'expired'))::int AS total
      FROM open_slots WHERE organization_id = ${org.id} AND created_at BETWEEN ${range}
    `) as unknown as Promise<{ filled: number; total: number }[]>,
    networkRecoveryRate(db, month.start, month.end),
    db.execute(sql`
      SELECT b.name, b.commission_percent, b.monthly_goal_cents,
             count(*) FILTER (WHERE s.status = 'filled')::int AS filled,
             count(*) FILTER (WHERE s.status = 'expired')::int AS lost,
             coalesce(sum(s.price_cents) FILTER (WHERE s.status = 'filled'), 0)::int AS cents,
             (SELECT round(avg(rv.rating), 1) FROM reviews rv WHERE rv.barber_id = b.id AND rv.submitted_at IS NOT NULL AND rv.requested_at BETWEEN ${range}) AS avg_rating,
             (SELECT count(*) FROM reviews rv WHERE rv.barber_id = b.id AND rv.submitted_at IS NOT NULL AND rv.requested_at BETWEEN ${range})::int AS review_count
      FROM open_slots s JOIN barbers b ON b.id = s.barber_id
      WHERE s.organization_id = ${org.id} AND s.created_at BETWEEN ${range}
      GROUP BY b.id, b.name, b.commission_percent, b.monthly_goal_cents ORDER BY cents DESC`) as unknown as Promise<Row[]>,
    db.execute(sql`
      SELECT CASE
               WHEN s.origin = 'manual' THEN 'Vaga aberta manualmente'
               WHEN a.confirmation_requested_at IS NOT NULL THEN 'Desistência na confirmação'
               ELSE 'Cancelamento' END AS origin,
             count(*)::int AS slots,
             count(*) FILTER (WHERE s.status = 'filled')::int AS filled,
             coalesce(sum(s.price_cents) FILTER (WHERE s.status = 'filled'), 0)::int AS cents
      FROM open_slots s LEFT JOIN appointments a ON a.id = s.source_appointment_id
      WHERE s.organization_id = ${org.id} AND s.created_at BETWEEN ${range}
      GROUP BY 1 ORDER BY cents DESC`) as unknown as Promise<Row[]>,
    db.execute(sql`
      SELECT wave, count(*)::int AS sent, count(*) FILTER (WHERE status = 'accepted')::int AS accepted
      FROM offers WHERE organization_id = ${org.id} AND sent_at BETWEEN ${range}
      GROUP BY wave ORDER BY wave`) as unknown as Promise<Row[]>,
    db.execute(sql`
      SELECT extract(dow FROM s.starts_at AT TIME ZONE ${org.timezone})::int AS dow,
             width_bucket(extract(hour FROM s.starts_at AT TIME ZONE ${org.timezone}), 0, 24, 4) AS block,
             count(*)::int AS slots,
             count(*) FILTER (WHERE s.status = 'filled')::int AS filled
      FROM open_slots s
      WHERE s.organization_id = ${org.id} AND s.created_at BETWEEN ${range}
      GROUP BY 1, 2 HAVING count(*) >= 3 ORDER BY (count(*) FILTER (WHERE s.status = 'filled'))::numeric / count(*) DESC LIMIT 3`) as unknown as Promise<Row[]>,
  ]);

  return (
    <>
      <PageHeader
        title="Relatórios"
        description="Mês atual. O grupo de controle é medido desde que foi ligado."
        action={
          <Link href="/app/reports/export" className="text-sm font-medium text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline">
            Exportar CSV
          </Link>
        }
      />

      <Card className="mb-6">
        <CardHeader
          title="Efeito real (grupo de controle)"
          subtitle="Clientes do grupo de controle nunca recebem ofertas. A diferença de receita por cliente é o que o VagaCheia gera de verdade."
        />
        {org.holdoutPercent === 0 ? (
          <div className="flex items-start gap-3 p-5 text-sm text-slate-600">
            <FlaskConical className="mt-0.5 size-5 shrink-0 text-slate-400" />
            <p>
              Grupo de controle desligado. Para medir a receita incremental, reserve 10% dos clientes em{" "}
              <Link href="/app/settings" className="font-medium text-slate-900 underline">Configurações</Link>. Recomendado durante o piloto.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
            {[
              { label: "Receita/cliente (recebem ofertas)", value: formatMoney(Math.round(holdout.treated.revenuePerCustomer)), hint: `${holdout.treated.customers} clientes` },
              { label: "Receita/cliente (controle)", value: formatMoney(Math.round(holdout.control.revenuePerCustomer)), hint: `${holdout.control.customers} clientes` },
              { label: "Diferença", value: holdout.lift === null ? "—" : `${holdout.lift >= 0 ? "+" : ""}${percent(holdout.lift)}`, hint: "por cliente" },
              { label: "Receita incremental estimada", value: holdout.incrementalCents === null ? "—" : formatMoney(holdout.incrementalCents), hint: `em ${holdout.days} ${holdout.days === 1 ? "dia" : "dias"}` },
            ].map((k) => (
              <div key={k.label}>
                <p className="text-xs text-slate-500">{k.label}</p>
                <p className="tabular mt-1 text-2xl font-semibold">{k.value}</p>
                <p className="text-xs text-slate-500">{k.hint}</p>
              </div>
            ))}
            {!holdout.reliable && (
              <p className="text-xs text-amber-700 sm:col-span-4">
                Experimento em andamento desde {formatDayLabel(holdout.since, org.timezone, now)} ({holdout.days} de {MIN_EXPERIMENT_DAYS} dias,{" "}
                {holdout.control.customers} de 30 clientes no controle). Até lá a diferença ainda é ruído — não tire conclusões.
              </p>
            )}
          </div>
        )}
      </Card>

      {network && (
        <Card className="mb-6">
          <CardHeader
            title="Comparação com a rede"
            subtitle={`Média agregada de ${network.sampleSize} vagas em todas as contas do VagaCheia neste mês — nunca por barbearia individual`}
          />
          <div className="grid grid-cols-2 gap-4 p-5">
            <div>
              <p className="text-xs text-slate-500">Sua taxa de recuperação</p>
              <p className="tabular mt-1 text-2xl font-semibold">
                {ownRecovery[0]?.total ? percent(ownRecovery[0].filled / ownRecovery[0].total) : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Média da rede</p>
              <p className="tabular mt-1 text-2xl font-semibold text-slate-500">{percent(network.rate)}</p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Por barbeiro" subtitle="Comissão e meta sobre a receita recuperada" />
          {byBarber.length === 0 ? <Empty>Sem vagas neste mês.</Empty> : (
            <Table>
              <thead><tr><Th>Barbeiro</Th><Th>Preenchidas</Th><Th>Recuperado</Th><Th>Avaliação</Th></tr></thead>
              <tbody>
                {byBarber.map((r) => {
                  const cents = Number(r.cents);
                  const commissionPercent = Number(r.commission_percent ?? 0);
                  const goalCents = r.monthly_goal_cents === null ? null : Number(r.monthly_goal_cents);
                  const reviewCount = Number(r.review_count ?? 0);
                  return (
                    <tr key={String(r.name)}>
                      <Td className="font-medium">{r.name}</Td>
                      <Td className="tabular">{r.filled} <span className="text-xs text-slate-400">/ {Number(r.filled) + Number(r.lost)}</span></Td>
                      <Td className="tabular">
                        {formatMoney(cents)}
                        {commissionPercent > 0 && (
                          <span className="ml-1 text-xs text-slate-400">· comissão {formatMoney(Math.round((cents * commissionPercent) / 100))}</span>
                        )}
                        {goalCents !== null && goalCents > 0 && (
                          <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-100">
                            <div className="h-1.5 rounded-full bg-slate-800" style={{ width: `${Math.min(100, (cents / goalCents) * 100)}%` }} />
                          </div>
                        )}
                        {goalCents !== null && goalCents > 0 && (
                          <span className="text-xs text-slate-400">meta {formatMoney(goalCents)}</span>
                        )}
                      </Td>
                      <Td className="tabular text-xs">
                        {reviewCount > 0 ? `${r.avg_rating} ★ (${reviewCount})` : "—"}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Por origem da vaga" />
          {byOrigin.length === 0 ? <Empty>Sem vagas neste mês.</Empty> : (
            <Table>
              <thead><tr><Th>Origem</Th><Th>Taxa</Th><Th>Recuperado</Th></tr></thead>
              <tbody>
                {byOrigin.map((r) => (
                  <tr key={String(r.origin)}>
                    <Td>{r.origin}</Td>
                    <Td className="tabular">{Number(r.slots) ? percent(Number(r.filled) / Number(r.slots)) : "—"}</Td>
                    <Td className="tabular">{formatMoney(Number(r.cents))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Conversão por onda" subtitle="Ajuda a calibrar o tamanho das ondas" />
          {byWave.length === 0 ? <Empty>Sem ofertas neste mês.</Empty> : (
            <Table>
              <thead><tr><Th>Onda</Th><Th>Enviadas</Th><Th>Reservaram</Th></tr></thead>
              <tbody>
                {byWave.map((r) => (
                  <tr key={String(r.wave)}>
                    <Td className="tabular">{r.wave}</Td>
                    <Td className="tabular">{r.sent}</Td>
                    <Td className="tabular">{r.accepted} <span className="text-xs text-slate-400">({Number(r.sent) ? percent(Number(r.accepted) / Number(r.sent)) : "—"})</span></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Melhor dia/hora para abrir vaga"
          subtitle="Combinações com mais preenchimento neste mês (mínimo 3 vagas na combinação)"
        />
        {byDayHour.length === 0 ? (
          <Empty>Ainda sem dados suficientes neste mês.</Empty>
        ) : (
          <Table>
            <thead><tr><Th>Dia</Th><Th>Horário</Th><Th>Taxa de preenchimento</Th></tr></thead>
            <tbody>
              {byDayHour.map((r, i) => (
                <tr key={i}>
                  <Td className="font-medium">{WEEKDAY_LABELS[Number(r.dow)]}</Td>
                  <Td>{BLOCK_LABELS[Number(r.block)] ?? "—"}</Td>
                  <Td className="tabular">{percent(Number(r.filled) / Number(r.slots))} <span className="text-xs text-slate-400">({r.filled}/{r.slots})</span></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
