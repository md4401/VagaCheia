import { Check } from "lucide-react";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Badge, Button, Card, PageHeader, cn } from "@/components/ui";
import { db } from "@/db";
import type { Plan } from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { formatLongDate, monthRange } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";
import { mercadoPagoEnabled } from "@/modules/billing/mercadopago";
import { isEntitled, PLANS, trialDaysLeft } from "@/modules/billing/plans";
import { getSubscription } from "@/modules/billing/service";
import { recoveredBetween } from "@/modules/revenue/metrics";
import { cancelSubscriptionAction, subscribeAction } from "./actions";

const STATUS: Record<string, [string, "green" | "blue" | "amber" | "red" | "slate"]> = {
  trialing: ["Em teste", "blue"],
  pending: ["Aguardando pagamento", "amber"],
  active: ["Ativa", "green"],
  past_due: ["Pagamento pendente", "red"],
  cancelled: ["Cancelada", "slate"],
};

export default async function BillingPage({ searchParams }: PageProps<"/app/billing">) {
  const { org } = await requireOwner();
  const sp = await searchParams;
  const sub = (await getSubscription(db, org.id))!;
  const now = new Date();
  const month = monthRange(now, org.timezone);
  const recovered = await recoveredBetween(db, org.id, month.start, month.end);
  const [label, tone] = STATUS[sub.status];
  const entitled = isEntitled(sub, now);
  const currentPrice = PLANS[sub.plan].priceCents;

  return (
    <>
      <PageHeader title="Assinatura" description="Planos mensais, sem fidelidade. Cancele quando quiser." />
      <div className="mb-6 max-w-4xl space-y-3">
        {typeof sp.error === "string" && <Alert>{sp.error}</Alert>}
        {sp.activated && <Alert tone="green">Plano ativado (modo de desenvolvimento: sem cobrança real).</Alert>}
        {sp.return && <Alert tone="green">Recebemos seu retorno do Mercado Pago. A confirmação do pagamento pode levar alguns minutos.</Alert>}
        {!mercadoPagoEnabled() && (
          <p className="text-xs text-slate-500">Mercado Pago não configurado (MP_ACCESS_TOKEN): assinar ativa o plano direto, para teste.</p>
        )}
      </div>

      <Card className="mb-6 max-w-4xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">Plano atual</p>
            <p className="mt-1 text-xl font-semibold">
              {PLANS[sub.plan].name} <span className="ml-2 align-middle"><Badge tone={tone}>{label}</Badge></span>
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {sub.status === "trialing" || (sub.status === "pending" && sub.trialEndsAt > now)
                ? `${trialDaysLeft(sub, now)} dias de teste restantes (até ${formatLongDate(sub.trialEndsAt, org.timezone)})`
                : sub.currentPeriodEnd
                  ? `Próxima cobrança: ${formatLongDate(sub.currentPeriodEnd, org.timezone)}`
                  : null}
            </p>
            {!entitled && <p className="mt-2 text-sm font-medium text-red-600">Campanhas pausadas: escolha um plano para voltar a recuperar horários.</p>}
          </div>
          <div className="text-right">
            <p className="text-sm text-slate-500">Recuperado este mês</p>
            <p className="tabular text-2xl font-semibold text-green-700">{formatMoney(recovered.cents)}</p>
            {recovered.cents > 0 && (
              <span className="mt-1 inline-flex items-center rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">
                {(recovered.cents / currentPrice).toFixed(1)}x o valor do plano
              </span>
            )}
          </div>
        </div>
      </Card>

      <div className="grid max-w-4xl gap-4 md:grid-cols-3">
        {(Object.entries(PLANS) as [Plan, (typeof PLANS)[Plan]][]).map(([key, plan]) => {
          const current = key === sub.plan && sub.status === "active";
          return (
            <Card key={key} className={cn("flex flex-col p-5", key === "pro" && "border-slate-900")}>
              <p className="font-semibold">{plan.name}</p>
              <p className="tabular mt-2 text-3xl font-semibold">{formatMoney(plan.priceCents)}<span className="text-sm font-normal text-slate-500">/mês</span></p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-600">
                {[plan.description, "Campanhas ilimitadas pelo WhatsApp", "Lista de espera e confirmação", "Relatório semanal de receita"].map((f) => (
                  <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-green-600" />{f}</li>
                ))}
              </ul>
              <form action={subscribeAction} className="mt-5">
                <input type="hidden" name="plan" value={key} />
                <Button className="w-full" variant={key === "pro" ? "primary" : "secondary"} disabled={current}>
                  {current ? "Plano atual" : "Assinar"}
                </Button>
              </form>
            </Card>
          );
        })}
      </div>

      {sub.status === "active" && (
        <form action={cancelSubscriptionAction} className="mt-6">
          <SubmitButton variant="ghost" size="sm" confirm="Cancelar a assinatura? As campanhas param ao fim do período pago." pendingText="Cancelando…">
            Cancelar assinatura
          </SubmitButton>
        </form>
      )}
    </>
  );
}
