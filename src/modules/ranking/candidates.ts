// Candidate Engine: quem pode receber a oferta de uma vaga, já ranqueado.
import { and, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { appointments, customers, offers, waitlistEntries, type RecoveryKind } from "@/db/schema";
import { isHoldout } from "@/modules/experiments/holdout";
import { MIN_CYCLE_RATIO, scoreCandidate, type ScoreComponent, type Visit } from "./score";
import { OFFER_COOLDOWN_HOURS } from "./waves";

export type SlotForRanking = {
  id: string;
  organizationId: string;
  barberId: string;
  serviceId: string;
  startsAt: Date;
  endsAt: Date;
};

export type Candidate = {
  customerId: string;
  name: string;
  phone: string;
  score: number;
  breakdown: Record<ScoreComponent, number>;
  recoveryKind: RecoveryKind;
  fromWaitlist: boolean;
  waitlistEntryId: string | null;
  daysSinceLast: number | null;
  avgIntervalDays: number | null;
};

const HISTORY_DAYS = 540;

export async function rankCandidates(
  db: DbOrTx,
  slot: SlotForRanking,
  opts: { now: Date; timezone: string; holdoutPercent?: number; excludeCustomerIds?: string[] },
): Promise<Candidate[]> {
  const { now, timezone } = opts;
  const exclude = new Set(opts.excludeCustomerIds ?? []);

  const eligible = await db
    .select({ id: customers.id, name: customers.name, phone: customers.phone })
    .from(customers)
    .where(and(eq(customers.organizationId, slot.organizationId), eq(customers.optedIn, true), isNull(customers.optedOutAt)));
  if (eligible.length === 0) return [];
  const ids = eligible.map((c) => c.id);

  // Quem já tem horário marcado no futuro não precisa (e não deve) ser incomodado.
  const upcoming = await db
    .select({ customerId: appointments.customerId })
    .from(appointments)
    .where(
      and(
        eq(appointments.organizationId, slot.organizationId),
        inArray(appointments.customerId, ids),
        gte(appointments.startsAt, now),
        inArray(appointments.status, ["scheduled", "confirmed"]),
      ),
    );
  for (const row of upcoming) if (row.customerId) exclude.add(row.customerId);

  const waitlist = await db
    .select()
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.organizationId, slot.organizationId),
        eq(waitlistEntries.status, "active"),
        lte(waitlistEntries.windowStart, slot.startsAt),
        gte(waitlistEntries.windowEnd, slot.endsAt),
        or(isNull(waitlistEntries.barberId), eq(waitlistEntries.barberId, slot.barberId)),
        or(isNull(waitlistEntries.serviceId), eq(waitlistEntries.serviceId, slot.serviceId)),
      ),
    );
  const waitlistByCustomer = new Map(waitlist.map((w) => [w.customerId, w.id]));

  const cooldownSince = new Date(now.getTime() - OFFER_COOLDOWN_HOURS * 3_600_000);
  const offerRows = await db
    .select({
      customerId: offers.customerId,
      sent: sql<number>`count(*)::int`,
      accepted: sql<number>`count(*) filter (where ${offers.status} = 'accepted')::int`,
      recent: sql<number>`count(*) filter (where ${offers.sentAt} >= ${cooldownSince.toISOString()}::timestamptz)::int`,
    })
    .from(offers)
    .where(and(eq(offers.organizationId, slot.organizationId), inArray(offers.customerId, ids)))
    .groupBy(offers.customerId);
  const offerStats = new Map(offerRows.map((r) => [r.customerId, r]));

  const historySince = new Date(now.getTime() - HISTORY_DAYS * 86_400_000);
  const visitRows = await db
    .select({
      customerId: appointments.customerId,
      startsAt: appointments.startsAt,
      barberId: appointments.barberId,
      serviceId: appointments.serviceId,
    })
    .from(appointments)
    .where(
      and(
        eq(appointments.organizationId, slot.organizationId),
        inArray(appointments.customerId, ids),
        eq(appointments.status, "completed"),
        gte(appointments.startsAt, historySince),
      ),
    );
  const visitsByCustomer = new Map<string, Visit[]>();
  for (const v of visitRows) {
    if (!v.customerId) continue;
    const list = visitsByCustomer.get(v.customerId) ?? [];
    list.push({ startsAt: v.startsAt, barberId: v.barberId, serviceId: v.serviceId });
    visitsByCustomer.set(v.customerId, list);
  }

  const candidates: Candidate[] = [];
  for (const customer of eligible) {
    if (exclude.has(customer.id)) continue;
    // Grupo de controle nunca recebe ofertas (nem da lista de espera: seria viés).
    if (isHoldout(customer.id, opts.holdoutPercent ?? 0)) continue;
    const stats = offerStats.get(customer.id);
    const waitlistEntryId = waitlistByCustomer.get(customer.id) ?? null;
    // Cooldown anti-spam; quem pediu para ser avisado (lista de espera) passa.
    if (!waitlistEntryId && stats && stats.recent > 0) continue;
    const result = scoreCandidate({
      visits: visitsByCustomer.get(customer.id) ?? [],
      offers: { sent: stats?.sent ?? 0, accepted: stats?.accepted ?? 0 },
      slot,
      now,
      timezone,
    });
    // Cortou há pouco: não incomoda (a menos que tenha pedido para ser avisado).
    if (!waitlistEntryId && result.cycleRatio !== null && result.cycleRatio < MIN_CYCLE_RATIO) continue;
    candidates.push({
      customerId: customer.id,
      name: customer.name,
      phone: customer.phone,
      score: result.score,
      breakdown: result.breakdown,
      recoveryKind: result.recoveryKind,
      fromWaitlist: waitlistEntryId !== null,
      waitlistEntryId,
      daysSinceLast: result.profile.daysSinceLast,
      avgIntervalDays: result.profile.avgIntervalDays,
    });
  }

  // Lista de espera sempre na frente; depois por score.
  return candidates.sort((a, b) => Number(b.fromWaitlist) - Number(a.fromWaitlist) || b.score - a.score);
}
