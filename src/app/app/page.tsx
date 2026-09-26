import { ArrowUpRight, CalendarCheck, Clock, Megaphone, Sparkles, TrendingUp } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RecoveredChart } from "@/components/dashboard/recovered-chart";
import { CampaignStatus, RecoveryKindBadge } from "@/components/status";
import { Card, CardHeader, Empty, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { formatMoney, percent } from "@/lib/format";
import { formatDayLabel, formatLongDate, formatTime } from "@/lib/time";
import { requireUser } from "@/modules/auth/session";
import { redirect } from "next/navigation";
import { getDashboard } from "@/modules/revenue/metrics";

function Kpi({ label, value, hint, icon, highlight }: { label: string; value: ReactNode; hint: ReactNode; icon: ReactNode; highlight?: boolean }) {
  return (
    <Card className={highlight ? "border-green-200 bg-green-50/60 p-5" : "p-5"}>
      <div className="flex items-center justify-between text-sm text-slate-500">
        {label}
        <span className={highlight ? "text-green-600" : "text-slate-400"}>{icon}</span>
      </div>
      <p className="tabular mt-2 text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </Card>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/app">) {
  const { org, user } = await requireUser();
  if (user.role === "barber") redirect("/app/me");
  const { welcome } = await searchParams;
  const now = new Date();
  const d = await getDashboard(db, org, now);
  const tz = org.timezone;
  const incrementalShare = d.recoveredMonth.cents ? d.recoveredMonth.incrementalCents / d.recoveredMonth.cents : 0;

  return (
    <>
      <PageHeader title="Dashboard" description={`${formatLongDate(now, tz)} · ${org.name}`} />

      {welcome && (
        <Card className="mb-6 border-blue-200 bg-blue-50 p-5 text-sm text-blue-900">
          <p className="font-medium">Bem-vindo! Três passos para a primeira vaga recuperada:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li><Link className="underline" href="/app/barbers">Cadastre seus barbeiros</Link> e confira os <Link className="underline" href="/app/services">serviços</Link>.</li>
            <li><Link className="underline" href="/app/customers">Importe seus clientes</Link> (colar uma lista já funciona).</li>
            <li>Na <Link className="underline" href="/app/agenda">agenda</Link>, cancele um horário ou marque uma vaga livre — o resto é automático.</li>
          </ol>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Agenda ocupada hoje"
          value={d.occupancy === null ? "—" : percent(d.occupancy)}
          hint={d.occupancy === null ? "Barbearia fechada hoje" : `${d.appointmentsToday} atendimentos`}
          icon={<CalendarCheck className="size-4" />}
        />
        <Kpi
          label="Recuperado hoje"
          value={formatMoney(d.recoveredToday.cents)}
          hint={`${d.recoveredToday.count} ${d.recoveredToday.count === 1 ? "horário preenchido" : "horários preenchidos"}`}
          icon={<Sparkles className="size-4" />}
          highlight
        />
        <Kpi
          label="Recuperado este mês"
          value={formatMoney(d.recoveredMonth.cents)}
          hint={
            <>
              <span className="font-medium text-green-700">{formatMoney(d.recoveredMonth.incrementalCents)} receita nova</span>
              {" · "}
              {d.recoveredMonth.count} horários
            </>
          }
          icon={<TrendingUp className="size-4" />}
          highlight
        />
        <Kpi
          label="Taxa de recuperação"
          value={d.recoveryRate === null ? "—" : percent(d.recoveryRate)}
          hint={`${d.slotsFilled} preenchidas · ${d.slotsLost} perdidas no mês`}
          icon={<ArrowUpRight className="size-4" />}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader
            title="Receita recuperada"
            subtitle={`Últimos 6 meses · ${percent(incrementalShare)} do mês atual é receita nova`}
          />
          <div className="p-5">
            <RecoveredChart data={d.series} />
          </div>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Funil do mês" subtitle="Do WhatsApp à cadeira" />
          <div className="space-y-4 p-5">
            {[
              { label: "Ofertas enviadas", value: d.funnel.sent },
              { label: "Abriram a oferta", value: d.funnel.clicked },
              { label: "Reservaram", value: d.funnel.accepted },
            ].map((step) => (
              <div key={step.label}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-slate-600">{step.label}</span>
                  <span className="tabular font-medium">{step.value}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className="h-2 rounded-full bg-slate-800"
                    style={{ width: `${d.funnel.sent ? Math.max(2, (step.value / d.funnel.sent) * 100) : 0}%` }}
                  />
                </div>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Tempo médio p/ preencher</p>
                <p className="tabular mt-0.5 font-semibold">{d.avgMinutesToFill === null ? "—" : `${d.avgMinutesToFill} min`}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Avisos antecipados pela confirmação</p>
                <p className="tabular mt-0.5 font-semibold">{d.earlyCancellations}</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Vagas abertas agora"
            subtitle="O sistema está oferecendo esses horários"
            action={<Link href="/app/agenda" className="text-xs font-medium text-blue-600 hover:underline">Abrir vaga</Link>}
          />
          {d.open.length === 0 ? (
            <Empty>Nenhuma vaga aberta. 🎉</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.open.map((s) => (
                <li key={s.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="tabular w-24 text-sm font-semibold">
                    {formatTime(new Date(s.starts_at), tz)}
                    <p className="text-xs font-normal text-slate-500">{formatDayLabel(new Date(s.starts_at), tz, now)}</p>
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{s.service} · {s.barber}</p>
                    <p className="text-xs text-slate-500">
                      <Megaphone className="mr-1 inline size-3" />
                      Onda {s.current_wave ?? 0} · {s.offers} clientes avisados
                    </p>
                  </div>
                  <span className="tabular text-sm">{formatMoney(s.price_cents)}</span>
                  {s.campaign_status && <CampaignStatus status={s.campaign_status} />}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Horários recuperados"
            subtitle="Últimas reservas vindas das campanhas"
            action={<Link href="/app/campaigns" className="text-xs font-medium text-blue-600 hover:underline">Ver todas</Link>}
          />
          {d.recent.length === 0 ? (
            <Empty>Quando um horário for recuperado, ele aparece aqui.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {d.recent.map((r) => (
                <li key={r.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="tabular w-24 text-sm font-semibold">
                    {formatTime(new Date(r.starts_at), tz)}
                    <p className="text-xs font-normal text-slate-500">{formatDayLabel(new Date(r.starts_at), tz, now)}</p>
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="truncate font-medium">{r.customer ?? "Cliente"}</p>
                    <p className="text-xs text-slate-500">
                      {r.service} · {r.barber}
                      {r.source === "waitlist" && <><Clock className="mx-1 inline size-3" />lista de espera</>}
                    </p>
                  </div>
                  <span className="tabular text-sm">{formatMoney(r.price_cents)}</span>
                  <RecoveryKindBadge kind={r.recovery_kind} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
