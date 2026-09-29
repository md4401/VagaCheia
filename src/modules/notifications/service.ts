// Sino de notificações: em vez de push real (sem infraestrutura de service
// worker/VAPID no projeto), lê a tabela `events`, que já registra tudo isso.
// Dono vê eventos importantes da barbearia inteira; barbeiro só vê os que são
// sobre as próprias vagas/atendimentos.
import { sql } from "drizzle-orm";
import type { Db } from "@/db";

export type NotificationRow = {
  id: number;
  type: string;
  created_at: Date;
  barber_name: string | null;
  service_name: string | null;
  customer_name: string | null;
  customer_id: string | null;
  campaign_id: string | null;
  slot_starts_at: Date | null;
  appt_starts_at: Date | null;
};

/**
 * Eventos relevantes: vaga preenchida, cliente cancelou por conta própria, e
 * (só para o dono) cliente pediu para não receber mais avisos. Ordem: mais
 * recentes primeiro, limitado às últimas 30 — é um feed de atividade, não um
 * histórico completo.
 */
export async function listNotifications(db: Db, organizationId: string, barberId: string | null) {
  const barberFilter = barberId ? sql`AND b.id = ${barberId}` : sql``;
  const rows = (await db.execute(sql`
    SELECT e.id, e.type, e.created_at,
           b.name AS barber_name, s.name AS service_name, c.name AS customer_name, c.id AS customer_id,
           (e.data->>'campaignId') AS campaign_id,
           os.starts_at AS slot_starts_at, a.starts_at AS appt_starts_at
    FROM events e
    LEFT JOIN open_slots os ON e.type = 'slot.filled' AND os.id = (e.data->>'slotId')::uuid
    LEFT JOIN appointments a ON a.id = coalesce((e.data->>'appointmentId')::uuid, os.filled_appointment_id)
    LEFT JOIN barbers b ON b.id = coalesce(os.barber_id, a.barber_id)
    LEFT JOIN services s ON s.id = coalesce(os.service_id, a.service_id)
    LEFT JOIN customers c ON c.id = coalesce(a.customer_id, CASE WHEN e.type = 'customer.opted_out' THEN (e.data->>'customerId')::uuid END)
    WHERE e.organization_id = ${organizationId}
      AND (
        e.type = 'slot.filled'
        OR (e.type = 'appointment.cancelled' AND e.data->>'by' = 'customer')
        ${barberId ? sql`` : sql`OR e.type = 'customer.opted_out'`}
      )
      ${barberFilter}
    ORDER BY e.created_at DESC
    LIMIT 30
  `)) as unknown as (Omit<NotificationRow, "created_at" | "slot_starts_at" | "appt_starts_at"> & {
    created_at: string;
    slot_starts_at: string | null;
    appt_starts_at: string | null;
  })[];
  // db.execute (raw sql) devolve timestamps como string, não Date.
  return rows.map((r) => ({
    ...r,
    created_at: new Date(r.created_at),
    slot_starts_at: r.slot_starts_at ? new Date(r.slot_starts_at) : null,
    appt_starts_at: r.appt_starts_at ? new Date(r.appt_starts_at) : null,
  }));
}

export function notificationMessage(row: NotificationRow) {
  switch (row.type) {
    case "slot.filled":
      return `${row.customer_name ?? "Um cliente"} reservou ${row.service_name ?? "um horário"} com ${row.barber_name ?? "—"}`;
    case "appointment.cancelled":
      return `${row.customer_name ?? "Um cliente"} cancelou ${row.service_name ?? "um horário"} com ${row.barber_name ?? "—"}`;
    case "customer.opted_out":
      return `${row.customer_name ?? "Um cliente"} pediu para não receber mais avisos de vaga`;
    default:
      return row.type;
  }
}

export function notificationHref(row: NotificationRow) {
  if (row.type === "slot.filled" && row.campaign_id) return `/app/campaigns/${row.campaign_id}`;
  if (row.customer_id) return `/app/customers/${row.customer_id}`;
  return "/app/agenda";
}

export async function unreadNotificationCount(db: Db, organizationId: string, barberId: string | null, seenAt: Date | null) {
  const rows = await listNotifications(db, organizationId, barberId);
  if (!seenAt) return rows.length;
  return rows.filter((r) => r.created_at > seenAt).length;
}
