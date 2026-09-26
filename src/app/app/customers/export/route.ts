import { sql } from "drizzle-orm";
import { db } from "@/db";
import { formatPhone } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";

type Row = { name: string; phone: string; opted_in: boolean; visits: number; last_visit: Date | null };

/**
 * Escapa um campo para CSV (separador `;`). Valores iniciados por = + - @
 * ganham um apóstrofo para o Excel não executá-los como fórmula.
 */
function csvField(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[";\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export async function GET() {
  const { org } = await requireOwner();
  const rows = (await db.execute(sql`
    SELECT c.name, c.phone, c.opted_in,
           (SELECT count(*) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed')::int AS visits,
           (SELECT max(a.starts_at) FROM appointments a WHERE a.customer_id = c.id AND a.status = 'completed') AS last_visit
    FROM customers c
    WHERE c.organization_id = ${org.id} AND c.deleted_at IS NULL
    ORDER BY c.name`)) as unknown as Row[];

  const header = "nome;telefone;aceita_mensagens;visitas;ultima_visita";
  const lines = rows.map((r) =>
    [
      csvField(r.name),
      csvField(formatPhone(r.phone)),
      r.opted_in ? "sim" : "não",
      String(r.visits),
      r.last_visit ? new Date(r.last_visit).toISOString().slice(0, 10) : "",
    ].join(";"),
  );
  const body = "﻿" + [header, ...lines].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="clientes.csv"',
    },
  });
}
