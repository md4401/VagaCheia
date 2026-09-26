// Candidate Engine: quem pode receber a oferta de uma vaga, já ranqueado.
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { appointments, type RecoveryKind } from "@/db/schema";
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

  const cooldownSince = new Date(now.getTime() - OFFER_COOLDOWN_HOURS * 3_600_000).toISOString();
  const nowIso = now.toISOString();
  const excludeIds = [...exclude];
  // Elegibilidade inteira no banco (escala para bases grandes): opt-in, não
  // excluído, sem horário futuro marcado e fora do cooldown — exceto quem está
  // na lista de espera para esta vaga, que sempre passa pelo cooldown.
  const eligible = (await db.execute(sql`
    SELECT c.id, c.name, c.phone,
           w.id AS waitlist_entry_id,
           coalesce(o.sent, 0)::int AS sent,
           coalesce(o.accepted, 0)::int AS accepted
    FROM customers c
    LEFT JOIN LATERAL (
      SELECT we.id FROM waitlist_entries we
      WHERE we.customer_id = c.id AND we.status = 'active'
        AND we.window_start <= ${slot.startsAt.toISOString()}::timestamptz
        AND we.window_end >= ${slot.endsAt.toISOString()}::timestamptz
        AND (we.barber_id IS NULL OR we.barber_id = ${slot.barberId})
        AND (we.service_id IS NULL OR we.service_id = ${slot.serviceId})
      ORDER BY we.created_at LIMIT 1
    ) w ON true
    LEFT JOIN LATERAL (
      SELECT count(*) AS sent,
             count(*) FILTER (WHERE f.status = 'accepted') AS accepted,
             count(*) FILTER (WHERE f.sent_at >= ${cooldownSince}::timestamptz) AS recent
      FROM offers f
      WHERE f.customer_id = c.id AND f.status <> 'failed'
    ) o ON true
    WHERE c.organization_id = ${slot.organizationId}
      AND c.opted_in AND c.opted_out_at IS NULL AND c.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM appointments a
        WHERE a.customer_id = c.id AND a.starts_at >= ${nowIso}::timestamptz
          AND a.status IN ('scheduled', 'confirmed')
      )
      AND (w.id IS NOT NULL OR coalesce(o.recent, 0) = 0)
      ${excludeIds.length ? sql`AND c.id NOT IN (${sql.join(excludeIds.map((id) => sql`${id}`), sql`, `)})` : sql``}
  `)) as unknown as { id: string; name: string; phone: string; waitlist_entry_id: string | null; sent: number; accepted: number }[];
  // Grupo de controle nunca recebe ofertas (nem da lista de espera: seria viés).
  const pool = eligible.filter((c) => !isHoldout(c.id, opts.holdoutPercent ?? 0));
  if (pool.length === 0) return [];
  const ids = pool.map((c) => c.id);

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
  for (const customer of pool) {
    const waitlistEntryId = customer.waitlist_entry_id;
    const result = scoreCandidate({
      visits: visitsByCustomer.get(customer.id) ?? [],
      offers: { sent: customer.sent, accepted: customer.accepted },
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
