"use client";

import { Megaphone, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CampaignStatus } from "@/components/status";
import { Input, Select, cn } from "@/components/ui";
import { SubmitButton, SubmitLink } from "@/components/submit-button";
import { hexToRgba } from "@/lib/barber-colors";
import { formatMoney } from "@/lib/format";
import { formatTime } from "@/lib/time";

export type BarberInfo = {
  id: string;
  name: string;
  color: string;
  textColor: "white" | "dark";
  photoUrl: string | null;
  worksToday: boolean;
  openMs: number;
  closeMs: number;
};

function Avatar({ barber, size = "size-5" }: { barber: BarberInfo; size?: string }) {
  if (barber.photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={barber.photoUrl} alt="" className={cn(size, "shrink-0 rounded-full object-cover")} />;
  }
  return (
    <span
      className={cn(size, "flex shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-white")}
      style={{ backgroundColor: barber.color }}
    >
      {barber.name.charAt(0).toUpperCase()}
    </span>
  );
}

export type CalItem =
  | { kind: "gap"; barberId: string; startMs: number; endMs: number; waiting: string[] }
  | {
      kind: "slot";
      id: string;
      barberId: string;
      startMs: number;
      endMs: number;
      service: string;
      priceCents: number;
      slotStatus: "open" | "expired";
      campaignId: string | null;
      campaignStatus: string | null;
      currentWave: number | null;
      offers: number;
    }
  | {
      kind: "appt";
      id: string;
      barberId: string;
      startMs: number;
      endMs: number;
      customer: string | null;
      customerId: string | null;
      service: string;
      priceCents: number;
      status: string;
      recovered: boolean;
    };

type FormAction = (formData: FormData) => void | Promise<void>;

export function AgendaCalendar({
  barbers,
  items,
  dayOpenMs,
  dayCloseMs,
  nowMs,
  tz,
  dateKey,
  worksToday,
  defaultServiceId,
  barberOptions,
  cancelAppointmentAction,
  closeSlotAction,
  outcomeAction,
  rescheduleAction,
  openSlotAction,
}: {
  barbers: BarberInfo[];
  items: CalItem[];
  dayOpenMs: number;
  dayCloseMs: number;
  nowMs: number;
  tz: string;
  dateKey: string;
  worksToday: boolean;
  defaultServiceId?: string;
  barberOptions: { id: string; name: string }[];
  cancelAppointmentAction: FormAction;
  closeSlotAction: FormAction;
  outcomeAction: FormAction;
  rescheduleAction: FormAction;
  openSlotAction: FormAction;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (!worksToday) {
    return <div className="px-5 py-16 text-center text-sm text-slate-400">Fechado neste dia.</div>;
  }

  const PX_PER_MIN = 1.6;
  const totalMin = Math.max(1, (dayCloseMs - dayOpenMs) / 60_000);
  const height = totalMin * PX_PER_MIN;
  const top = (ms: number) => Math.max(0, (ms - dayOpenMs) / 60_000) * PX_PER_MIN;
  // Recorta para o expediente: evita blocos "vazando" de itens fora do horário de funcionamento.
  const blockHeight = (start: number, end: number) => {
    const clippedStart = Math.max(start, dayOpenMs);
    const clippedEnd = Math.min(end, dayCloseMs);
    return Math.max(22, ((clippedEnd - clippedStart) / 60_000) * PX_PER_MIN);
  };

  const hours: number[] = [];
  for (let ms = dayOpenMs; ms < dayCloseMs; ms += 60 * 60_000) hours.push(ms);

  const selected = selectedId ? items.find((it) => "id" in it && it.id === selectedId) : null;
  const selectedBarber = selected ? barbers.find((b) => b.id === (selected as { barberId: string }).barberId) : null;

  return (
    <div>
      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-100 px-4 py-3 text-xs text-slate-600 sm:px-5">
        {barbers.map((b) => (
          <span key={b.id} className="flex items-center gap-1.5">
            <Avatar barber={b} size="size-4" />
            {b.name}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border border-dashed border-slate-400 bg-slate-100" />
          Vago
        </span>
      </div>

      <div className="flex overflow-x-auto">
        {/* Eixo de horários */}
        <div className="sticky left-0 z-10 w-14 shrink-0 bg-white">
          <div className="h-6" />
          <div className="relative" style={{ height }}>
            {hours.map((ms) => (
              <div key={ms} className="absolute right-2 -translate-y-2 text-right text-[11px] text-slate-400" style={{ top: top(ms) }}>
                {formatTime(new Date(ms), tz)}
              </div>
            ))}
          </div>
        </div>

        {/* Colunas dos barbeiros */}
        <div className="flex flex-1">
          {barbers.map((barber) => {
            const barberItems = items.filter(
              (it) => it.barberId === barber.id && it.endMs > dayOpenMs && it.startMs < dayCloseMs,
            );
            return (
              <div key={barber.id} className="min-w-[160px] flex-1 border-l border-slate-100">
                <div className="flex h-6 items-center gap-1.5 px-2 text-xs font-medium text-slate-700">
                  <Avatar barber={barber} size="size-4" />
                  <span className="truncate">{barber.name}</span>
                </div>
                <div
                  className="relative mx-1 mb-1 rounded-md bg-slate-50"
                  style={{
                    height,
                    backgroundImage: "repeating-linear-gradient(to bottom, transparent, transparent 59px, rgba(15,23,42,0.05) 60px)",
                    backgroundSize: `100% ${PX_PER_MIN * 60}px`,
                  }}
                >
                  {!barber.worksToday && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center rounded-md bg-slate-100/90 text-[11px] text-slate-400">
                      Fechado
                    </div>
                  )}
                  {barber.worksToday && barber.openMs > dayOpenMs && (
                    <div
                      className="absolute inset-x-0 top-0 z-10 bg-slate-100/80"
                      style={{ height: top(barber.openMs) }}
                    />
                  )}
                  {barber.worksToday && barber.closeMs < dayCloseMs && (
                    <div
                      className="absolute inset-x-0 bottom-0 z-10 bg-slate-100/80"
                      style={{ height: height - top(barber.closeMs) }}
                    />
                  )}

                  {nowMs >= dayOpenMs && nowMs <= dayCloseMs && (
                    <div className="absolute inset-x-0 z-10 border-t-2 border-red-500" style={{ top: top(nowMs) }} />
                  )}

                  {barberItems.map((it) => {
                    if (it.kind === "gap") {
                      const short = blockHeight(it.startMs, it.endMs) < 34;
                      return (
                        <form
                          key={`gap-${barber.id}-${it.startMs}`}
                          action={openSlotAction}
                          className="absolute inset-x-1"
                          style={{ top: top(it.startMs), height: blockHeight(it.startMs, it.endMs) }}
                        >
                          <input type="hidden" name="date" value={dateKey} />
                          <input type="hidden" name="time" value={formatTime(new Date(it.startMs), tz)} />
                          <input type="hidden" name="barberId" value={barber.id} />
                          <input type="hidden" name="serviceId" value={defaultServiceId ?? ""} />
                          <button
                            type="submit"
                            title={
                              it.waiting.length
                                ? `Na lista de espera: ${it.waiting.join(", ")} — oferecer ${formatTime(new Date(it.startMs), tz)}?`
                                : `Oferecer ${formatTime(new Date(it.startMs), tz)} aos clientes`
                            }
                            className={cn(
                              "group flex size-full items-center justify-center overflow-hidden rounded border border-dashed text-[11px] transition-colors hover:border-accent/40 hover:bg-accent-soft hover:text-accent",
                              it.waiting.length ? "border-violet-300 bg-violet-50 text-violet-600" : "border-slate-300 text-slate-400",
                            )}
                          >
                            {!short && (
                              <span>
                                {formatTime(new Date(it.startMs), tz)} · livre
                                {it.waiting.length > 0 && ` · 🔔 ${it.waiting.length}`}
                                <Megaphone className="ml-1 inline size-3 opacity-0 group-hover:opacity-100" />
                              </span>
                            )}
                          </button>
                        </form>
                      );
                    }

                    if (it.kind === "slot") {
                      const h = blockHeight(it.startMs, it.endMs);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          data-testid="agenda-slot"
                          onClick={() => setSelectedId(it.id)}
                          className={cn(
                            "absolute inset-x-1 overflow-hidden rounded-md border-l-4 p-1.5 text-left text-[11px] shadow-sm transition-shadow hover:shadow-md",
                            selectedId === it.id && "ring-2 ring-accent",
                          )}
                          style={{ top: top(it.startMs), height: h, borderLeftColor: barber.color, backgroundColor: hexToRgba(barber.color, 0.12) }}
                        >
                          <p className="truncate font-medium text-slate-800">
                            {formatTime(new Date(it.startMs), tz)} · Vaga
                          </p>
                          {h > 36 && <p className="truncate text-slate-600">{it.service}</p>}
                        </button>
                      );
                    }

                    const h = blockHeight(it.startMs, it.endMs);
                    return (
                      <button
                        key={it.id}
                        type="button"
                        data-testid="agenda-appt"
                        data-recovered={it.recovered}
                        onClick={() => setSelectedId(it.id)}
                        className={cn(
                          "absolute inset-x-1 overflow-hidden rounded-md p-1.5 text-left text-[11px] shadow-sm transition-shadow hover:shadow-md",
                          selectedId === it.id && "ring-2 ring-offset-1 ring-accent",
                        )}
                        style={{
                          top: top(it.startMs),
                          height: h,
                          backgroundColor: barber.color,
                          color: barber.textColor === "white" ? "#fff" : "#0f172a",
                        }}
                      >
                        <p className="flex items-center gap-1 truncate font-medium">
                          {it.recovered && <Sparkles className="size-3 shrink-0" />}
                          {formatTime(new Date(it.startMs), tz)} {it.customer ?? "Avulso"}
                        </p>
                        {h > 36 && <p className="truncate opacity-90">{it.service}</p>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Painel de detalhes do item selecionado */}
      {selected && selectedBarber && (
        <div className="border-t border-slate-100 p-4 sm:p-5" data-testid="agenda-detail">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
              <Avatar barber={selectedBarber} size="size-5" />
              {selectedBarber.name} · {formatTime(new Date(selected.startMs), tz)}–{formatTime(new Date(selected.endMs), tz)}
            </div>
            <button onClick={() => setSelectedId(null)} aria-label="Fechar" className="text-slate-400 hover:text-slate-700">
              <X className="size-4" />
            </button>
          </div>

          {selected.kind === "slot" && (
            <div className="space-y-3 text-sm">
              <p className="text-slate-600">
                Vaga aberta · {selected.service} · {formatMoney(selected.priceCents)}
                {selected.campaignStatus && (
                  <>
                    {" "}· onda {selected.currentWave} · {selected.offers} clientes avisados
                  </>
                )}
              </p>
              {selected.campaignStatus && <CampaignStatus status={selected.campaignStatus} />}
              {selected.slotStatus === "open" && (
                <div className="flex flex-wrap items-center gap-3">
                  {selected.campaignId && (
                    <Link href={`/app/campaigns/${selected.campaignId}`} className="text-xs font-medium text-accent hover:underline">
                      Ver candidatos
                    </Link>
                  )}
                  <form action={closeSlotAction}>
                    <input type="hidden" name="id" value={selected.id} />
                    <input type="hidden" name="date" value={dateKey} />
                    <SubmitLink className="text-xs text-slate-500 hover:text-slate-900" confirm="Fechar esta vaga? Os clientes deixam de receber a oferta.">
                      Fechar vaga
                    </SubmitLink>
                  </form>
                </div>
              )}
            </div>
          )}

          {selected.kind === "appt" && (
            <div className="space-y-3 text-sm">
              <p className="text-slate-700">
                {selected.customerId ? (
                  <Link href={`/app/customers/${selected.customerId}`} data-testid="customer-link" className="font-medium hover:underline">
                    {selected.customer}
                  </Link>
                ) : (
                  "Avulso"
                )}
                {" · "}
                {selected.service} · {formatMoney(selected.priceCents)}
              </p>
              {(selected.status === "scheduled" || selected.status === "confirmed") && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {selected.startMs > nowMs ? (
                    <>
                      <form action={cancelAppointmentAction}>
                        <input type="hidden" name="id" value={selected.id} />
                        <input type="hidden" name="date" value={dateKey} />
                        <SubmitLink
                          className="font-medium text-red-600 hover:underline"
                          title="Cancela e oferece a vaga automaticamente"
                          confirm="Cancelar este atendimento e oferecer a vaga para outros clientes?"
                          pendingText="Cancelando…"
                        >
                          Cancelar e recuperar vaga
                        </SubmitLink>
                      </form>
                      <details className="w-full">
                        <summary className="cursor-pointer text-slate-600 hover:text-slate-900">Remarcar</summary>
                        <form action={rescheduleAction} className="mt-2 grid grid-cols-2 gap-2 sm:max-w-md">
                          <input type="hidden" name="id" value={selected.id} />
                          <input type="hidden" name="date" value={dateKey} />
                          <Input name="newDate" type="date" defaultValue={dateKey} required aria-label="Nova data" className="h-8" />
                          <Input name="time" type="time" step={900} required aria-label="Novo horário" className="h-8" />
                          <Select name="barberId" defaultValue={selectedBarber.id} aria-label="Barbeiro" className="h-8">
                            {barberOptions.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                          </Select>
                          <SubmitButton size="sm" variant="secondary" pendingText="Remarcando…">Remarcar</SubmitButton>
                          <p className="col-span-2 text-[11px] text-slate-500">O horário antigo vira vaga e é oferecido aos clientes.</p>
                        </form>
                      </details>
                    </>
                  ) : (
                    <>
                      <form action={outcomeAction}>
                        <input type="hidden" name="id" value={selected.id} />
                        <input type="hidden" name="date" value={dateKey} />
                        <input type="hidden" name="outcome" value="completed" />
                        <SubmitLink className="font-medium text-green-700 hover:underline">Concluir</SubmitLink>
                      </form>
                      <form action={outcomeAction}>
                        <input type="hidden" name="id" value={selected.id} />
                        <input type="hidden" name="date" value={dateKey} />
                        <input type="hidden" name="outcome" value="no_show" />
                        <SubmitLink className="text-slate-500 hover:underline" confirm="Marcar que o cliente não veio?">Não veio</SubmitLink>
                      </form>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
