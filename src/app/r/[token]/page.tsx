// Link da oferta: sem cadastro, senha ou app. Um toque para confirmar.
import { CalendarPlus, Check, Clock, Scissors, User } from "lucide-react";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { firstName, formatMoney } from "@/lib/format";
import { addMinutes, formatDayLabel, formatTime } from "@/lib/time";
import { getOfferByToken, MIN_MINUTES_TO_BOOK } from "@/modules/bookings/claim";
import { confirmBookingAction, joinWaitlistAction } from "./actions";

export const metadata = { robots: { index: false } };

export default async function OfferPage({ params, searchParams }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const { status } = await searchParams;
  const data = await getOfferByToken(db, token);
  if (!data) notFound();
  const { slot, barber, service, org, offer, campaign } = data;
  const tz = org.timezone;
  const now = new Date();
  const day = formatDayLabel(slot.startsAt, tz, now);
  const time = `${formatTime(slot.startsAt, tz)} - ${formatTime(slot.endsAt, tz)}`;
  const latestBookBy = addMinutes(slot.startsAt, -MIN_MINUTES_TO_BOOK);
  const deadline = campaign.nextWaveAt && campaign.nextWaveAt.getTime() < latestBookBy.getTime() ? campaign.nextWaveAt : latestBookBy;
  const minutesLeft = (deadline.getTime() - now.getTime()) / 60_000;

  const addonOptions = await db
    .select({ id: services.id, name: services.name, priceCents: services.priceCents })
    .from(services)
    .where(and(eq(services.organizationId, org.id), eq(services.active, true), ne(services.id, service.id)))
    .orderBy(asc(services.name))
    .limit(5);

  const booked = status === "ok" || offer.status === "accepted";
  const unavailable =
    !booked &&
    (status === "taken" || status === "conflict" || status === "expired" || slot.status !== "open" ||
      addMinutes(now, MIN_MINUTES_TO_BOOK) > slot.startsAt);

  const details = (
    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      <div className="flex items-center gap-3 p-4">
        <span className="flex size-10 items-center justify-center rounded-full bg-slate-100"><User className="size-5 text-slate-500" /></span>
        <div>
          <p className="font-semibold">{firstName(barber.name)}</p>
          <p className="text-xs text-slate-500">Barbeiro</p>
        </div>
      </div>
      <div className="flex items-center gap-3 p-4 text-sm">
        <Clock className="size-4 text-slate-500" />
        <span><span className="capitalize">{day}</span>, {time}</span>
      </div>
      <div className="flex items-center gap-3 p-4 text-sm">
        <Scissors className="size-4 text-slate-500" />
        <span>{service.name} · {formatMoney(slot.priceCents)}</span>
      </div>
    </div>
  );

  return (
    <main className="flex min-h-screen justify-center bg-white px-5 py-8">
      <div className="w-full max-w-sm">
        <p className="mb-8 flex items-center justify-center gap-2 font-semibold"><Scissors className="size-4" /> {org.name}</p>

        {booked ? (
          <div className="text-center">
            <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-green-600 text-white"><Check className="size-8" /></span>
            <h1 className="text-2xl font-semibold">Horário reservado!</h1>
            <p className="mt-1 mb-6 text-sm text-slate-500">Você também recebeu a confirmação no WhatsApp.</p>
            <div className="text-left">{details}</div>
            <a
              href={`/r/${token}/calendar.ics`}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 text-sm font-medium hover:bg-slate-50"
            >
              <CalendarPlus className="size-4" /> Adicionar ao calendário
            </a>
          </div>
        ) : unavailable ? (
          <div className="text-center">
            <h1 className="text-2xl font-semibold">{status === "waitlisted" ? "Combinado!" : "Esse horário já foi preenchido"}</h1>
            <p className="mt-2 mb-6 text-sm text-slate-500">
              {status === "waitlisted"
                ? `Você tem prioridade na próxima vaga com o ${firstName(barber.name)}. Vamos avisar pelo WhatsApp.`
                : "Alguém foi mais rápido desta vez. Quer ter prioridade na próxima vaga?"}
            </p>
            {status !== "waitlisted" && (
              <form action={joinWaitlistAction}>
                <input type="hidden" name="token" value={token} />
                <SubmitButton size="lg" className="w-full" pendingText="Salvando…">Me avise da próxima vaga</SubmitButton>
              </form>
            )}
          </div>
        ) : (
          <>
            <h1 className="mb-4 text-xl font-semibold">Confirmar horário</h1>
            {details}
            <form action={confirmBookingAction} className="mt-6">
              <input type="hidden" name="token" value={token} />
              {addonOptions.length > 0 && (
                <label className="mb-4 block text-sm">
                  <span className="mb-1 block text-slate-600">Quer aproveitar e adicionar algo? (opcional)</span>
                  <select name="addonServiceId" defaultValue="" className="h-11 w-full rounded-lg border border-slate-200 px-3 text-sm">
                    <option value="">Não, só {service.name.toLowerCase()}</option>
                    {addonOptions.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} (+{formatMoney(s.priceCents)})</option>
                    ))}
                  </select>
                </label>
              )}
              <SubmitButton size="lg" className="w-full" pendingText="Reservando…">Confirmar horário</SubmitButton>
            </form>
            {minutesLeft > 0 && (
              <p className="mt-3 text-center text-xs font-medium text-amber-700">
                {minutesLeft < 60
                  ? `Essa oferta vale por mais ${Math.max(1, Math.round(minutesLeft))} minutos`
                  : `Confirme até ${formatTime(deadline, tz)}${formatDayLabel(deadline, tz, now) !== day ? ` de ${formatDayLabel(deadline, tz, now)}` : ""}`}
                {" "}— depois ela pode passar para outro cliente.
              </p>
            )}
            <p className="mt-4 text-center text-xs text-slate-500">
              Sem cadastro e sem senha. Você recebe a confirmação no WhatsApp.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
