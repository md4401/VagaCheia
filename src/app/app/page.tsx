import { AlertTriangle, ArrowUpRight, CalendarCheck, CheckCircle2, Circle, Clock, Megaphone, Sparkles, TrendingUp } from "lucide-react";
import Link from "next/link";
import { and, count, eq, isNotNull, isNull } from "drizzle-orm";
import { RecoveredChart } from "@/components/dashboard/recovered-chart";
import { CampaignStatus, RecoveryKindBadge } from "@/components/status";
import { Card, CardHeader, Empty, PageHeader, StatCard } from "@/components/ui";
import { db } from "@/db";
import { barbers, campaigns, customers } from "@/db/schema";
import { formatMoney, percent } from "@/lib/format";
import { formatDayLabel, formatLongDate, formatTime } from "@/lib/time";
import { requireUser } from "@/modules/auth/session";
import { redirect } from "next/navigation";
import { getDashboard } from "@/modules/revenue/metrics";

export default async function DashboardPage() {
  const { org, user } = await requireUser();
  if (user.role === "barber") redirect("/app/me");
  const now = new Date();
  const d = await getDashboard(db, org, now);
  const tz = org.timezone;
  const incrementalShare = d.recoveredMonth.cents ? d.recoveredMonth.incrementalCents / d.recoveredMonth.cents : 0;

  // Checklist de implantação: some quando os 4 passos estiverem feitos.
  const [barbersWithPhone] = await db
    .select({ count: count() })
    .from(barbers)
    .where(and(eq(barbers.organizationId, org.id), eq(barbers.active, true), isNotNull(barbers.phone)));

  const [customerCount] = await db
    .select({ count: count() })
    .from(customers)
    .where(and(eq(customers.organizationId, org.id), isNull(customers.deletedAt)));

  const [campaignCount] = await db
    .select({ count: count() })
    .from(campaigns)
    .where(eq(campaigns.organizationId, org.id));

  const [optedInCount] = await db
    .select({ count: count() })
    .from(customers)
    .where(and(eq(customers.organizationId, org.id), isNull(customers.deletedAt), eq(customers.optedIn, true)));
  const optInShare = customerCount.count > 0 ? optedInCount.count / customerCount.count : null;
  const lowOptIn = customerCount.count >= 10 && optInShare !== null && optInShare < 0.5;

  const steps = [
    { done: barbersWithPhone.count > 0, label: "Cadastre seus barbeiros com WhatsApp", href: "/app/barbers" },
    { done: customerCount.count >= 10, label: "Importe seus clientes", href: "/app/customers" },
    { done: org.whatsappPhoneNumberId !== null, label: "Conecte o WhatsApp da barbearia", href: "/app/settings" },
    { done: campaignCount.count > 0, label: "Recupere a primeira vaga", href: "/app/agenda" },
  ];

  const completed = steps.filter(s => s.done).length;
  const showChecklist = completed < steps.length;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${formatLongDate(now, tz)} · ${org.name}`}
        action={
          <Link
            href="/app/agenda#abrir-vaga"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white shadow-sm hover:bg-slate-800"
          >
            <Megaphone className="size-4" /> Abrir vaga agora
          </Link>
        }
      />

      {d.stuck.length > 0 && (
        <Card className="mb-6 border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="size-4 shrink-0" /> {d.stuck.length === 1 ? "1 vaga emperrada" : `${d.stuck.length} vagas emperradas`}
          </p>
          <p className="mt-1 text-amber-800">Todas as ondas já foram enviadas e ninguém aceitou. Feche a vaga ou reabra a campanha:</p>
          <div className="mt-3 space-y-1.5">
            {d.stuck.map((s) => (
              <Link key={s.id} href={`/app/campaigns/${s.campaign_id}`} className="flex items-center gap-2 hover:underline">
                <span className="tabular font-medium">{formatTime(new Date(s.starts_at), tz)}</span>
                {s.service} · {s.barber}
              </Link>
            ))}
          </div>
        </Card>
      )}

      {lowOptIn && (
        <Card className="mb-6 border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-medium">
            <AlertTriangle className="size-4 shrink-0" /> Só {percent(optInShare!)} dos clientes aceitam receber avisos de vaga
          </p>
          <p className="mt-1 text-amber-800">
            Sem opt-in, esses clientes nunca recebem oferta — o alcance das campanhas fica limitado.{" "}
            <Link href="/app/customers?filter=sem-optin" className="font-medium underline">Ver quem está sem opt-in →</Link>
          </p>
        </Card>
      )}

      {showChecklist && (
        <Card className="mb-6 border-blue-200 bg-blue-50 p-5 text-sm text-blue-900">
          <p className="font-medium">Bem-vindo! Prepare sua barbearia:</p>
          <div className="mt-3 space-y-2">
            {steps.map((step, i) => (
              <Link key={i} href={step.href} className="flex items-center gap-3 hover:opacity-75">
                <div className="flex-shrink-0">
                  {step.done ? (
                    <CheckCircle2 className="size-4 text-green-600" />
                  ) : (
                    <Circle className="size-4 text-slate-400" />
                  )}
                </div>
                <span className={step.done ? "text-green-700 line-through" : "text-blue-900"}>{step.label}</span>
              </Link>
            ))}
          </div>
          <p className="mt-3 text-xs font-medium text-blue-700">{completed} de {steps.length} concluídos</p>
        </Card>
      )}

      <div className="grid gap-3 grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Agenda ocupada hoje"
          value={d.occupancy === null ? "—" : percent(d.occupancy)}
          hint={d.occupancy === null ? "Barbearia fechada hoje" : `${d.appointmentsToday} atendimentos`}
          icon={<CalendarCheck className="size-4" />}
        />
        <StatCard
          label="Recuperado hoje"
          value={formatMoney(d.recoveredToday.cents)}
          hint={`${d.recoveredToday.count} ${d.recoveredToday.count === 1 ? "horário preenchido" : "horários preenchidos"}`}
          icon={<Sparkles className="size-4" />}
          highlight
        />
        <StatCard
          label="Recuperado este mês"
          value={formatMoney(d.recoveredMonth.cents)}
          hint={
            <>
              <span className="font-medium text-green-700">{formatMoney(d.recoveredMonth.incrementalCents)} receita nova</span>
              {" · "}
              {d.recoveredMonth.count} horários
              {d.prevRecoveredMonthCents > 0 && (
                <>
                  {" · "}
                  <span className={d.recoveredMonth.cents >= d.prevRecoveredMonthCents ? "text-green-700" : "text-red-600"}>
                    {d.recoveredMonth.cents >= d.prevRecoveredMonthCents ? "↑" : "↓"}
                    {percent(Math.abs(d.recoveredMonth.cents - d.prevRecoveredMonthCents) / d.prevRecoveredMonthCents)} vs mês passado
                  </span>
                </>
              )}
            </>
          }
          icon={<TrendingUp className="size-4" />}
          highlight
        />
        <StatCard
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
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-5">
                  <div className="tabular w-20 shrink-0 text-sm font-semibold sm:w-24">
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
                  <div className="ml-auto flex shrink-0 items-center gap-2 sm:ml-0">
                    <span className="tabular text-sm">{formatMoney(s.price_cents)}</span>
                    {s.campaign_status && <CampaignStatus status={s.campaign_status} />}
                  </div>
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
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-5">
                  <div className="tabular w-20 shrink-0 text-sm font-semibold sm:w-24">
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
                  <div className="ml-auto flex shrink-0 items-center gap-2 sm:ml-0">
                    <span className="tabular text-sm">{formatMoney(r.price_cents)}</span>
                    <RecoveryKindBadge kind={r.recovery_kind} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
