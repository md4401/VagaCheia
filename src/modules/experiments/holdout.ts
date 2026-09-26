// Grupo de controle (holdout): uma fatia fixa de clientes nunca recebe ofertas.
// Comparando esse grupo com o resto, a barbearia vê o efeito real do produto,
// e não só as reservas que "passaram pela campanha".
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import { DAY_MS } from "@/lib/time";

/** Bucket estável 0–99 por cliente: o mesmo cliente fica sempre no mesmo grupo. */
export function bucketOf(customerId: string) {
  return createHash("sha256").update(customerId).digest().readUInt32BE(0) % 100;
}

export function isHoldout(customerId: string, holdoutPercent: number) {
  return holdoutPercent > 0 && bucketOf(customerId) < holdoutPercent;
}

export type GroupStats = { customers: number; visits: number; revenueCents: number; revenuePerCustomer: number; visitsPerCustomer: number };

/** Dias mínimos de experimento antes de mostrar o resultado como confiável. */
export const MIN_EXPERIMENT_DAYS = 30;

/**
 * Receita e visitas por cliente, grupo de controle × tratamento, desde que o
 * controle foi ligado (antes disso ninguém ficou sem ofertas: comparar seria ruído).
 */
export async function holdoutReport(
  db: Db,
  org: { id: string; holdoutPercent: number; holdoutStartedAt: Date | null },
  now = new Date(),
) {
  const since = org.holdoutStartedAt ?? now;
  const days = Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));
  const rows = (await db.execute(sql`
    SELECT c.id, count(a.id)::int AS visits, coalesce(sum(a.price_cents), 0)::int AS cents
    FROM customers c
    LEFT JOIN appointments a ON a.customer_id = c.id AND a.status = 'completed'
      AND a.starts_at >= ${since.toISOString()}::timestamptz AND a.starts_at < ${now.toISOString()}::timestamptz
    WHERE c.organization_id = ${org.id} AND c.opted_in
    GROUP BY c.id`)) as unknown as { id: string; visits: number; cents: number }[];

  const empty = () => ({ customers: 0, visits: 0, revenueCents: 0, revenuePerCustomer: 0, visitsPerCustomer: 0 });
  const control: GroupStats = empty();
  const treated: GroupStats = empty();
  for (const r of rows) {
    const g = isHoldout(r.id, org.holdoutPercent) ? control : treated;
    g.customers++;
    g.visits += r.visits;
    g.revenueCents += r.cents;
  }
  for (const g of [control, treated]) {
    g.revenuePerCustomer = g.customers ? g.revenueCents / g.customers : 0;
    g.visitsPerCustomer = g.customers ? g.visits / g.customers : 0;
  }
  const lift = control.revenuePerCustomer > 0 ? treated.revenuePerCustomer / control.revenuePerCustomer - 1 : null;
  return {
    days,
    control,
    treated,
    lift,
    /** Receita extra estimada: diferença por cliente × clientes tratados. */
    incrementalCents: lift === null ? null : Math.round((treated.revenuePerCustomer - control.revenuePerCustomer) * treated.customers),
    since,
    /** Com poucos clientes no controle ou pouco tempo, a diferença é ruído. */
    reliable: control.customers >= 30 && days >= MIN_EXPERIMENT_DAYS,
  };
}
