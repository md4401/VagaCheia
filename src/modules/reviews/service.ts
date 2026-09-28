// Avaliação real pós-atendimento: pedida por WhatsApp quando o atendimento é
// concluído, respondida com um número de 1 a 5. Sem dado fabricado.
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { appointments, barbers, customers, organizations, reviews } from "@/db/schema";
import { DAY_MS } from "@/lib/time";
import { sendMessage } from "@/modules/messaging";
import { reviewRequestMessage, reviewThanksMessage } from "@/modules/messaging/copy";

/** Quanto tempo uma solicitação de avaliação continua valendo para uma resposta em texto livre. */
const PENDING_WINDOW_DAYS = 3;

/** Dispara o pedido de avaliação para um atendimento recém concluído. Idempotente: não duplica. */
export async function requestReview(db: Db, organizationId: string, appointmentId: string, now = new Date()) {
  const [appt] = await db
    .select({ appt: appointments, customer: customers, barber: barbers, org: organizations })
    .from(appointments)
    .innerJoin(customers, eq(customers.id, appointments.customerId))
    .innerJoin(barbers, eq(barbers.id, appointments.barberId))
    .innerJoin(organizations, eq(organizations.id, appointments.organizationId))
    .where(and(eq(appointments.id, appointmentId), eq(appointments.organizationId, organizationId)));
  if (!appt) return null;

  const [existing] = await db.select({ id: reviews.id }).from(reviews).where(eq(reviews.appointmentId, appointmentId));
  if (existing) return existing;

  const [review] = await db
    .insert(reviews)
    .values({
      organizationId,
      appointmentId,
      customerId: appt.customer.id,
      barberId: appt.barber.id,
      requestedAt: now,
    })
    .returning();

  await sendMessage(db, {
    organizationId,
    customerId: appt.customer.id,
    kind: "review_request",
    message: {
      ...reviewRequestMessage(appt.customer.phone, { customerName: appt.customer.name, barberName: appt.barber.name }),
      fromPhoneNumberId: appt.org.whatsappPhoneNumberId,
    },
  });
  return review;
}

/**
 * Tenta interpretar um texto livre do cliente como resposta a um pedido de
 * avaliação pendente (mais recente, dentro da janela). Retorna a nota salva,
 * ou null se não houver pedido pendente / o texto não for um número de 1-5.
 */
export async function submitReviewFromText(db: Db, organizationId: string, customerId: string, text: string, now = new Date()) {
  const m = text.trim().match(/^([1-5])\b([\s\S]*)$/);
  if (!m) return null;
  const rating = Number(m[1]);
  const comment = m[2].trim() || null;

  const [pending] = await db
    .select()
    .from(reviews)
    .where(
      and(
        eq(reviews.organizationId, organizationId),
        eq(reviews.customerId, customerId),
        isNull(reviews.submittedAt),
        gte(reviews.requestedAt, new Date(now.getTime() - PENDING_WINDOW_DAYS * DAY_MS)),
      ),
    )
    .orderBy(desc(reviews.requestedAt))
    .limit(1);
  if (!pending) return null;

  const [updated] = await db
    .update(reviews)
    .set({ rating, comment, submittedAt: now })
    .where(and(eq(reviews.id, pending.id), isNull(reviews.submittedAt)))
    .returning();
  if (!updated) return null;

  const [row] = await db
    .select({ phone: customers.phone, whatsappPhoneNumberId: organizations.whatsappPhoneNumberId })
    .from(customers)
    .innerJoin(organizations, eq(organizations.id, customers.organizationId))
    .where(eq(customers.id, customerId));
  if (row) {
    await sendMessage(db, {
      organizationId,
      customerId,
      kind: "review_thanks",
      message: { ...reviewThanksMessage(row.phone, rating), fromPhoneNumberId: row.whatsappPhoneNumberId },
    });
  }
  return updated;
}

/** Média e contagem reais de avaliações num período, por barbeiro. */
export async function reviewStats(db: Db, organizationId: string, start: Date, end: Date) {
  return db.execute(sql`
    SELECT b.id AS barber_id, b.name AS barber_name,
           count(r.*) FILTER (WHERE r.submitted_at IS NOT NULL)::int AS count,
           avg(r.rating) FILTER (WHERE r.submitted_at IS NOT NULL) AS avg_rating
    FROM barbers b
    LEFT JOIN reviews r ON r.barber_id = b.id AND r.requested_at >= ${start.toISOString()}::timestamptz AND r.requested_at < ${end.toISOString()}::timestamptz
    WHERE b.organization_id = ${organizationId}
    GROUP BY b.id, b.name
    ORDER BY b.name`);
}
