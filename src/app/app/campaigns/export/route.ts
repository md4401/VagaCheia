import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, barbers, campaigns, openSlots, services } from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { requireOwner } from "@/modules/auth/session";

/**
 * Escapa um campo para CSV (separador `;`). Valores iniciados por = + - @
 * ganham um apóstrofo para o Excel não executá-los como fórmula.
 */
function csvField(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[";\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

const STATUS_LABELS: Record<string, string> = {
  running: "Em andamento",
  filled: "Preenchida",
  exhausted: "Sem candidatos",
  expired: "Expirada",
  cancelled: "Cancelada",
};

export async function GET(request: Request) {
  const { org } = await requireOwner();
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const barberId = url.searchParams.get("barberId") ?? "";

  const filters = [
    eq(campaigns.organizationId, org.id),
    ...(status ? [eq(campaigns.status, status as (typeof campaigns.$inferSelect)["status"])] : []),
    ...(barberId ? [eq(openSlots.barberId, barberId)] : []),
  ];

  const rows = await db
    .select({
      startsAt: openSlots.startsAt,
      barber: barbers.name,
      service: services.name,
      origin: openSlots.origin,
      status: campaigns.status,
      wave: campaigns.currentWave,
      offers: sql<number>`(select count(*) from offers o where o.campaign_id = ${campaigns.id})::int`,
      priceCents: openSlots.priceCents,
      recoveryKind: appointments.recoveryKind,
    })
    .from(campaigns)
    .innerJoin(openSlots, eq(openSlots.id, campaigns.openSlotId))
    .innerJoin(barbers, eq(barbers.id, openSlots.barberId))
    .innerJoin(services, eq(services.id, openSlots.serviceId))
    .leftJoin(appointments, eq(appointments.id, openSlots.filledAppointmentId))
    .where(and(...filters))
    .orderBy(campaigns.createdAt);

  const header = "horario;barbeiro;servico;origem;status;ondas;avisados;resultado";
  const lines = rows.map((r) =>
    [
      csvField(new Date(r.startsAt).toISOString()),
      csvField(r.barber),
      csvField(r.service),
      r.origin === "cancellation" ? "Cancelamento" : "Vaga manual",
      STATUS_LABELS[r.status] ?? r.status,
      String(r.wave),
      String(r.offers),
      r.status === "filled" ? csvField(`${formatMoney(r.priceCents)}${r.recoveryKind === "reactivation" ? " (receita nova)" : ""}`) : "",
    ].join(";"),
  );
  const body = "﻿" + [header, ...lines].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="campanhas.csv"',
    },
  });
}
