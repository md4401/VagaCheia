import { MapPin, Phone, Scissors } from "lucide-react";
import { notFound } from "next/navigation";
import { SubmitButton, SubmitLink } from "@/components/submit-button";
import { Alert, Badge, type BadgeTone } from "@/components/ui";
import { db } from "@/db";
import { firstName, formatMoney, formatPhone } from "@/lib/format";
import { formatDayLabel, formatTime } from "@/lib/time";
import { getPortal } from "@/modules/portal/service";
import { portalCancelAction, portalConsentAction, portalJoinWaitlistAction, portalRescheduleAction } from "./actions";
import { dateKey } from "@/lib/time";

export const metadata = { title: "Meus horários", robots: { index: false } };

const STATUS: Record<string, [string, BadgeTone]> = {
  scheduled: ["Agendado", "slate"],
  confirmed: ["Confirmado", "green"],
  completed: ["Realizado", "slate"],
  cancelled: ["Cancelado", "red"],
  no_show: ["Não compareceu", "amber"],
};

export default async function PortalPage({ params, searchParams }: PageProps<"/c/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const tab = sp.tab === "historico" ? "historico" : "proximos";
  const now = new Date();
  const data = await getPortal(db, token, now);
  if (!data) notFound();
  const { customer, org, upcoming, history, onWaitlist, activePackage } = data;
  const tz = org.timezone;
  const list = tab === "proximos" ? upcoming : history;

  return (
    <main className="flex min-h-screen justify-center bg-white px-5 py-8">
      <div className="w-full max-w-sm">
        <p className="mb-6 flex items-center justify-center gap-2 font-semibold"><Scissors className="size-4" /> {org.name}</p>
        <h1 className="text-xl font-semibold">Meus horários</h1>
        <p className="mb-5 text-sm text-slate-500">Olá, {firstName(customer.name)}!</p>

        <div className="mb-4 space-y-2">
          {sp.cancelled && <Alert tone="green">Horário cancelado. Obrigado por avisar!</Alert>}
          {sp.rescheduled && <Alert tone="green">Horário remarcado!</Alert>}
          {typeof sp.error === "string" && sp.error !== "1" && <Alert>{sp.error}</Alert>}
          {sp.error === "1" && <Alert>Não foi possível concluir. Fale com a barbearia.</Alert>}
          {sp.consent && <Alert tone="green">Preferência de avisos atualizada.</Alert>}
          {sp.waitlisted && <Alert tone="green">Combinado! Você tem prioridade se abrir uma vaga nos próximos 7 dias.</Alert>}
        </div>

        {activePackage && (
          <div className="mb-5 rounded-xl border border-slate-200 p-4 text-sm">
            <p className="font-semibold text-slate-900">
              {activePackage.totalCuts - activePackage.usedCuts} de {activePackage.totalCuts} cortes restantes
            </p>
            {activePackage.expiresAt && (
              <p className="mt-0.5 text-xs text-slate-500">Vale até {formatDayLabel(activePackage.expiresAt, tz, now)}</p>
            )}
          </div>
        )}

        {(org.contactPhone || org.address) && (
          <div className="mb-5 space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            {org.contactPhone && (
              <p className="flex items-center gap-2"><Phone className="size-4 shrink-0 text-slate-400" /> {formatPhone(org.contactPhone)}</p>
            )}
            {org.address && <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-slate-400" /> {org.address}</p>}
          </div>
        )}

        <nav className="mb-4 grid grid-cols-2 border-b border-slate-200 text-center text-sm" aria-label="Horários">
          {[
            ["proximos", "Próximos"],
            ["historico", "Histórico"],
          ].map(([key, label]) => (
            <a
              key={key}
              href={`?tab=${key}`}
              aria-current={tab === key ? "page" : undefined}
              className={tab === key ? "border-b-2 border-slate-900 pb-2 font-semibold" : "pb-2 text-slate-500"}
            >
              {label}
            </a>
          ))}
        </nav>

        {list.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            {tab === "proximos" ? "Nenhum horário marcado." : "Nenhum atendimento ainda."}
          </p>
        ) : (
          <ul className="space-y-3">
            {list.map(({ appt, barber, service }) => {
              const [label, tone] = STATUS[appt.status] ?? [appt.status, "slate"];
              return (
                <li key={appt.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm text-slate-500 first-letter:uppercase">{formatDayLabel(appt.startsAt, tz, now)}</p>
                      <p className="font-semibold">
                        {formatTime(appt.startsAt, tz)} · {service}
                      </p>
                      <p className="text-sm text-slate-500">com {firstName(barber)} · {formatMoney(appt.priceCents)}</p>
                    </div>
                    <Badge tone={tone}>{label}</Badge>
                  </div>
                  {tab === "proximos" && (
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                      <details>
                        <summary className="cursor-pointer text-sm font-medium text-slate-700">Remarcar</summary>
                        <form action={portalRescheduleAction} className="mt-2 grid grid-cols-2 gap-2">
                          <input type="hidden" name="token" value={token} />
                          <input type="hidden" name="id" value={appt.id} />
                          <input type="date" name="date" required defaultValue={dateKey(appt.startsAt, tz)} className="col-span-2 h-9 rounded-lg border border-slate-200 px-3 text-sm" />
                          <input type="time" name="time" step={900} required defaultValue={formatTime(appt.startsAt, tz)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm" />
                          <SubmitButton size="sm" variant="secondary" pendingText="Remarcando…">Confirmar</SubmitButton>
                        </form>
                      </details>
                      <form action={portalCancelAction}>
                        <input type="hidden" name="token" value={token} />
                        <input type="hidden" name="id" value={appt.id} />
                        <SubmitLink
                          className="text-sm font-medium text-red-600"
                          confirm="Cancelar este horário? A vaga será oferecida para outro cliente."
                          pendingText="Cancelando…"
                        >
                          Não vou conseguir ir — cancelar
                        </SubmitLink>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!onWaitlist && (
          <form action={portalJoinWaitlistAction} className="mt-10 rounded-xl border border-slate-200 p-4 text-sm">
            <input type="hidden" name="token" value={token} />
            <p className="mb-3 text-slate-600">Quer ser avisado se abrir um horário antes do previsto?</p>
            <SubmitButton size="sm" variant="secondary" pendingText="Entrando…">
              Entrar na lista de espera
            </SubmitButton>
          </form>
        )}

        <form action={portalConsentAction} className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="value" value={customer.optedIn ? "off" : "on"} />
          <p className="mb-3 text-slate-600">
            {customer.optedIn
              ? "Você recebe avisos quando abre um horário na barbearia."
              : "Você não recebe avisos de horários vagos."}
          </p>
          <SubmitButton size="sm" variant="secondary" pendingText="Salvando…">
            {customer.optedIn ? "Parar de receber avisos" : "Quero receber avisos de vagas"}
          </SubmitButton>
        </form>
      </div>
    </main>
  );
}
