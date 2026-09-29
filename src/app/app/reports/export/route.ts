import { sql } from "drizzle-orm";
import { db } from "@/db";
import { monthRange } from "@/lib/time";
import { requireOwner } from "@/modules/auth/session";

type Row = Record<string, string | number | null>;

function csvField(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[";\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}
const line = (cols: (string | number)[]) => cols.map((c) => csvField(String(c))).join(";");

export async function GET() {
  const { org } = await requireOwner();
  const now = new Date();
  const month = monthRange(now, org.timezone);
  const range = sql`${month.start.toISOString()}::timestamptz AND ${month.end.toISOString()}::timestamptz`;

  const [byBarber, byOrigin, byWave] = await Promise.all([
    db.execute(sql`
      SELECT b.name, b.commission_percent,
             count(*) FILTER (WHERE s.status = 'filled')::int AS filled,
             count(*) FILTER (WHERE s.status = 'expired')::int AS lost,
             coalesce(sum(s.price_cents) FILTER (WHERE s.status = 'filled'), 0)::int AS cents
      FROM open_slots s JOIN barbers b ON b.id = s.barber_id
      WHERE s.organization_id = ${org.id} AND s.created_at BETWEEN ${range}
      GROUP BY b.id, b.name, b.commission_percent ORDER BY cents DESC`) as unknown as Promise<Row[]>,
    db.execute(sql`
      SELECT CASE
               WHEN s.origin = 'manual' THEN 'Vaga aberta manualmente'
               WHEN a.confirmation_requested_at IS NOT NULL THEN 'Desistência na confirmação'
               ELSE 'Cancelamento' END AS origin,
             count(*)::int AS slots,
             count(*) FILTER (WHERE s.status = 'filled')::int AS filled,
             coalesce(sum(s.price_cents) FILTER (WHERE s.status = 'filled'), 0)::int AS cents
      FROM open_slots s LEFT JOIN appointments a ON a.id = s.source_appointment_id
      WHERE s.organization_id = ${org.id} AND s.created_at BETWEEN ${range}
      GROUP BY 1 ORDER BY cents DESC`) as unknown as Promise<Row[]>,
    db.execute(sql`
      SELECT wave, count(*)::int AS sent, count(*) FILTER (WHERE status = 'accepted')::int AS accepted
      FROM offers WHERE organization_id = ${org.id} AND sent_at BETWEEN ${range}
      GROUP BY wave ORDER BY wave`) as unknown as Promise<Row[]>,
  ]);

  const lines: string[] = [];
  lines.push(`Relatório do mês;${month.start.toISOString().slice(0, 10)} a ${month.end.toISOString().slice(0, 10)}`, "");
  lines.push("Por barbeiro", line(["barbeiro", "preenchidas", "perdidas", "recuperado_centavos", "comissao_centavos"]));
  for (const r of byBarber) {
    const cents = Number(r.cents);
    const commission = Math.round((cents * Number(r.commission_percent ?? 0)) / 100);
    lines.push(line([String(r.name), Number(r.filled), Number(r.lost), cents, commission]));
  }
  lines.push("", "Por origem da vaga", line(["origem", "total", "preenchidas", "recuperado_centavos"]));
  for (const r of byOrigin) lines.push(line([String(r.origin), Number(r.slots), Number(r.filled), Number(r.cents)]));
  lines.push("", "Conversão por onda", line(["onda", "enviadas", "reservaram"]));
  for (const r of byWave) lines.push(line([Number(r.wave), Number(r.sent), Number(r.accepted)]));

  const body = "﻿" + lines.join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="relatorio-${month.start.toISOString().slice(0, 7)}.csv"`,
    },
  });
}
