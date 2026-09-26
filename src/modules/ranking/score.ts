// Ranking determinístico de candidatos para uma vaga.
//
// Pesos (somam 1):
//   25% ciclo       — o cliente está no momento de cortar (ou já passou dele)
//   25% barbeiro    — costuma cortar com o barbeiro da vaga
//   15% horário     — costuma vir nesse horário do dia
//   10% dia         — costuma vir nesse dia da semana
//   10% serviço     — costuma fazer esse serviço
//   10% resposta    — histórico de aceitar ofertas
//    5% incremental — cliente atrasado/sumido: receita realmente nova
//
// O peso "incremental" e a curva do ciclo existem para não virar só um
// "antecipador" de quem viria de qualquer jeito (ver README, "receita incremental").
import type { RecoveryKind } from "@/db/schema";
import { DAY_MS, zonedParts } from "@/lib/time";

export const WEIGHTS = {
  cycle: 0.25,
  barber: 0.25,
  hour: 0.15,
  weekday: 0.1,
  service: 0.1,
  response: 0.1,
  incremental: 0.05,
} as const;

export type ScoreComponent = keyof typeof WEIGHTS;

export const COMPONENT_LABELS: Record<ScoreComponent, string> = {
  cycle: "Momento do corte",
  barber: "Barbeiro preferido",
  hour: "Horário habitual",
  weekday: "Dia habitual",
  service: "Serviço habitual",
  response: "Histórico de respostas",
  incremental: "Cliente atrasado/sumido",
};

/** Intervalo assumido quando ainda não há histórico suficiente. */
export const DEFAULT_INTERVAL_DAYS = 30;
/** Abaixo disso do ciclo (ex.: cortou há 5 dias num ciclo de 28) não faz sentido oferecer. */
export const MIN_CYCLE_RATIO = 0.4;
/** A partir de quantos dias sem vir o cliente conta como "sumido". */
export const LAPSED_AFTER_DAYS = 45;

export type Visit = { startsAt: Date; barberId: string; serviceId: string };
export type OfferStats = { sent: number; accepted: number };
export type SlotTarget = { barberId: string; serviceId: string; startsAt: Date };

export type CustomerProfile = {
  visits: number;
  avgIntervalDays: number | null;
  daysSinceLast: number | null;
};

export type ScoreResult = {
  score: number;
  breakdown: Record<ScoreComponent, number>;
  recoveryKind: RecoveryKind;
  profile: CustomerProfile;
  /** dias desde a última visita ÷ intervalo habitual */
  cycleRatio: number | null;
};

export function buildProfile(visits: Visit[], now: Date): CustomerProfile {
  const past = visits.filter((v) => v.startsAt <= now).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (past.length === 0) return { visits: 0, avgIntervalDays: null, daysSinceLast: null };
  const last = past[past.length - 1].startsAt;
  let avgIntervalDays: number | null = null;
  if (past.length >= 2) {
    // Mediana dos intervalos: robusta a uma ausência longa (férias, etc).
    const gaps = past.slice(1).map((v, i) => (v.startsAt.getTime() - past[i].startsAt.getTime()) / DAY_MS);
    gaps.sort((a, b) => a - b);
    const mid = Math.floor(gaps.length / 2);
    avgIntervalDays = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
    avgIntervalDays = Math.max(7, avgIntervalDays);
  }
  return {
    visits: past.length,
    avgIntervalDays,
    daysSinceLast: (now.getTime() - last.getTime()) / DAY_MS,
  };
}

/** Curva do ciclo: baixo logo após cortar, máximo perto/depois do vencimento,
 * caindo devagar para clientes muito sumidos (ainda valem a tentativa). */
export function cycleScore(ratio: number | null) {
  if (ratio === null) return 0.4;
  if (ratio < 0.5) return 0.1;
  if (ratio < 0.85) return 0.1 + ((ratio - 0.5) / 0.35) * 0.7;
  if (ratio <= 1.5) return 1;
  if (ratio <= 3) return 1 - ((ratio - 1.5) / 1.5) * 0.3;
  return 0.6;
}

export function classifyRecovery(profile: CustomerProfile): RecoveryKind {
  if (profile.visits === 0 || profile.daysSinceLast === null) return "reactivation";
  if (profile.daysSinceLast >= LAPSED_AFTER_DAYS) return "reactivation";
  const interval = profile.avgIntervalDays ?? DEFAULT_INTERVAL_DAYS;
  return profile.daysSinceLast / interval >= 1.3 ? "reactivation" : "advance";
}

function share<T>(items: T[], match: (item: T) => boolean, neutral: number) {
  if (items.length === 0) return neutral;
  return items.filter(match).length / items.length;
}

export function scoreCandidate(input: {
  visits: Visit[];
  offers: OfferStats;
  slot: SlotTarget;
  now: Date;
  timezone: string;
}): ScoreResult {
  const { slot, now, timezone } = input;
  const past = input.visits.filter((v) => v.startsAt <= now);
  const profile = buildProfile(past, now);
  const interval = profile.avgIntervalDays ?? DEFAULT_INTERVAL_DAYS;
  // Mede o ciclo no momento da vaga, não no momento do envio.
  const daysAtSlot =
    profile.daysSinceLast === null ? null : profile.daysSinceLast + (slot.startsAt.getTime() - now.getTime()) / DAY_MS;
  const cycleRatio = daysAtSlot === null ? null : daysAtSlot / interval;

  const slotLocal = zonedParts(slot.startsAt, timezone);
  const slotMinutes = slotLocal.hour * 60 + slotLocal.minute;
  const local = past.map((v) => zonedParts(v.startsAt, timezone));
  const hourShare = share(local, (p) => Math.abs(p.hour * 60 + p.minute - slotMinutes) <= 90, 0.3);
  const weekdayShare = share(local, (p) => p.weekday === slotLocal.weekday, 1 / 7);
  const recoveryKind = classifyRecovery(profile);

  const breakdown: Record<ScoreComponent, number> = {
    cycle: cycleScore(cycleRatio),
    barber: share(past, (v) => v.barberId === slot.barberId, 0.3),
    // Uniforme seria ~1/7 dos dias e ~1/4 das faixas de horário: amplifica.
    hour: Math.min(1, hourShare * 1.5),
    weekday: Math.min(1, weekdayShare * 2.5),
    service: share(past, (v) => v.serviceId === slot.serviceId, 0.5),
    response: (input.offers.accepted + 1) / (input.offers.sent + 2),
    incremental: recoveryKind === "reactivation" ? 1 : 0,
  };

  let score = 0;
  for (const key of Object.keys(WEIGHTS) as ScoreComponent[]) score += WEIGHTS[key] * breakdown[key];

  return { score: Math.round(score * 1000) / 1000, breakdown, recoveryKind, profile, cycleRatio };
}
