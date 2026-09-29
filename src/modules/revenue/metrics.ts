// Revenue Attribution + números do dashboard. A métrica principal é receita
// recuperada, separada em incremental (clientes sumidos/novos) e antecipada.
import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import type { Organization } from "@/db/schema";
import { dayRange, monthRange, zonedParts, zonedTime } from "@/lib/time";

const iso = (d: Date) => d.toISOString();

type Row = Record<string, unknown>;
async function rows<T extends Row>(db: Db, query: ReturnType<typeof sql>) {
  return (await db.execute(query)) as unknown as T[];
}
const num = (v: unknown) => Number(v ?? 0);

export async function recoveredBetween(db: Db, orgId: string, start: Date, end: Date) {
  const [r] = await rows(
    db,
    sql`SELECT
          count(*) AS count,
          coalesce(sum(price_cents), 0) AS cents,
          coalesce(sum(price_cents) FILTER (WHERE recovery_kind = 'reactivation'), 0) AS incremental_cents,
          count(*) FILTER (WHERE recovery_kind = 'reactivation') AS incremental_count
        FROM appointments
        WHERE organization_id = ${orgId}
          AND source IN ('recovery', 'waitlist')
          AND status NOT IN ('cancelled', 'no_show')
          AND created_at >= ${iso(start)}::timestamptz AND created_at < ${iso(end)}::timestamptz`,
  );
  return {
    count: num(r.count),
    cents: num(r.cents),
    incrementalCents: num(r.incremental_cents),
    incrementalCount: num(r.incremental_count),
  };
}

export async function getDashboard(db: Db, org: Organization, now = new Date()) {
  const tz = org.timezone;
  const today = dayRange(now, tz);
  const month = monthRange(now, tz);
  const p = zonedParts(now, tz);

  const [barberCount] = await rows(db, sql`SELECT count(*) AS n FROM barbers WHERE organization_id = ${org.id} AND active`);
  const worksToday = org.workDays.includes(p.weekday);
  const capacityMin = worksToday ? num(barberCount.n) * (org.closeHour - org.openHour) * 60 : 0;

  const [booked] = await rows(
    db,
    sql`SELECT coalesce(sum(extract(epoch FROM (ends_at - starts_at)) / 60), 0) AS minutes, count(*) AS count,
               coalesce(sum(price_cents), 0) AS revenue_cents
        FROM appointments
        WHERE organization_id = ${org.id}
          AND status IN ('scheduled', 'confirmed', 'completed')
          AND starts_at >= ${iso(today.start)}::timestamptz AND starts_at < ${iso(today.end)}::timestamptz`,
  );

  const recoveredToday = await recoveredBetween(db, org.id, today.start, today.end);
  const recoveredMonth = await recoveredBetween(db, org.id, month.start, month.end);

  const [slots] = await rows(
    db,
    sql`SELECT
          count(*) FILTER (WHERE status = 'filled') AS filled,
          count(*) FILTER (WHERE status = 'expired') AS expired,
          avg(extract(epoch FROM (filled_at - created_at)) / 60) FILTER (WHERE status = 'filled') AS avg_fill_min
        FROM open_slots
        WHERE organization_id = ${org.id}
          AND created_at >= ${iso(month.start)}::timestamptz AND created_at < ${iso(month.end)}::timestamptz`,
  );
  const filled = num(slots.filled);
  const expired = num(slots.expired);

  const [funnel] = await rows(
    db,
    sql`SELECT count(*) AS sent,
               count(*) FILTER (WHERE clicked_at IS NOT NULL OR status = 'accepted') AS clicked,
               count(*) FILTER (WHERE status = 'accepted') AS accepted
        FROM offers
        WHERE organization_id = ${org.id} AND status <> 'failed'
          AND sent_at >= ${iso(month.start)}::timestamptz AND sent_at < ${iso(month.end)}::timestamptz`,
  );

  // Cancelamentos que chegaram com antecedência graças ao pedido de confirmação.
  const [early] = await rows(
    db,
    sql`SELECT count(*) AS n FROM appointments
        WHERE organization_id = ${org.id} AND status = 'cancelled' AND confirmation_requested_at IS NOT NULL
          AND cancelled_at >= confirmation_requested_at
          AND cancelled_at >= ${iso(month.start)}::timestamptz AND cancelled_at < ${iso(month.end)}::timestamptz`,
  );

  // Série dos últimos 6 meses.
  const series = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(p.year, p.month - 1 - i, 1));
    const start = zonedTime(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, tz);
    const nd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    const end = zonedTime(nd.getUTCFullYear(), nd.getUTCMonth() + 1, 1, 0, 0, tz);
    const r = await recoveredBetween(db, org.id, start, end);
    series.push({
      label: new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(d).replace(".", ""),
      cents: r.cents,
      incrementalCents: r.incrementalCents,
    });
  }

  const recent = await rows<{
    id: string;
    starts_at: Date;
    created_at: Date;
    price_cents: number;
    recovery_kind: string | null;
    source: string;
    customer: string | null;
    barber: string;
    service: string;
  }>(
    db,
    sql`SELECT a.id, a.starts_at, a.created_at, a.price_cents, a.recovery_kind, a.source,
               c.name AS customer, b.name AS barber, s.name AS service
        FROM appointments a
        JOIN barbers b ON b.id = a.barber_id
        JOIN services s ON s.id = a.service_id
        LEFT JOIN customers c ON c.id = a.customer_id
        WHERE a.organization_id = ${org.id} AND a.source IN ('recovery', 'waitlist') AND a.status NOT IN ('cancelled', 'no_show')
        ORDER BY a.created_at DESC LIMIT 6`,
  );

  const open = await rows<{
    id: string;
    starts_at: Date;
    price_cents: number;
    barber: string;
    service: string;
    campaign_status: string | null;
    current_wave: number | null;
    offers: number;
  }>(
    db,
    sql`SELECT o.id, o.starts_at, o.price_cents, b.name AS barber, s.name AS service,
               c.status AS campaign_status, c.current_wave,
               (SELECT count(*) FROM offers f WHERE f.campaign_id = c.id)::int AS offers
        FROM open_slots o
        JOIN barbers b ON b.id = o.barber_id
        JOIN services s ON s.id = o.service_id
        LEFT JOIN campaigns c ON c.open_slot_id = o.id
        WHERE o.organization_id = ${org.id} AND o.status = 'open' AND o.starts_at > ${iso(now)}::timestamptz
        ORDER BY o.starts_at LIMIT 10`,
  );

  // "Emperradas": todas as ondas já foram enviadas e ninguém aceitou, mas a vaga
  // continua aberta — o dono ainda não fechou nem reabriu a campanha.
  const stuck = await rows<{ id: string; campaign_id: string; starts_at: Date; barber: string; service: string }>(
    db,
    sql`SELECT o.id, c.id AS campaign_id, o.starts_at, b.name AS barber, s.name AS service
        FROM open_slots o
        JOIN campaigns c ON c.open_slot_id = o.id
        JOIN barbers b ON b.id = o.barber_id
        JOIN services s ON s.id = o.service_id
        WHERE o.organization_id = ${org.id} AND o.status = 'open' AND c.status = 'exhausted'
        ORDER BY o.starts_at LIMIT 5`,
  );

  return {
    stuck,
    prevRecoveredMonthCents: series.length >= 2 ? series[series.length - 2].cents : 0,
    occupancy: capacityMin > 0 ? Math.min(1, num(booked.minutes) / capacityMin) : null,
    appointmentsToday: num(booked.count),
    revenueTodayCents: num(booked.revenue_cents),
    recoveredToday,
    recoveredMonth,
    recoveryRate: filled + expired > 0 ? filled / (filled + expired) : null,
    slotsFilled: filled,
    slotsLost: expired,
    avgMinutesToFill: slots.avg_fill_min === null ? null : Math.round(num(slots.avg_fill_min)),
    funnel: { sent: num(funnel.sent), clicked: num(funnel.clicked), accepted: num(funnel.accepted) },
    earlyCancellations: num(early.n),
    series,
    recent,
    open,
  };
}

export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;
