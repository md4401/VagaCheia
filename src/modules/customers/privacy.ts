import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { appointments, customers, messages, offers, waitlistEntries } from "@/db/schema";
import { emit } from "@/modules/events";

/**
 * Anonimiza os dados pessoais de um cliente (LGPD). Mantém atendimentos e
 * ofertas (histórico de receita), mas remove nome/telefone/notas e invalida
 * o link do portal do cliente.
 */
export async function anonymizeCustomer(db: Db, organizationId: string, customerId: string, now: Date) {
  await db.transaction(async (tx) => {
    const [customer] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, customerId), eq(customers.organizationId, organizationId)));
    if (!customer) return;

    await tx
      .update(customers)
      .set({
        name: "Cliente removido",
        phone: `removido-${customerId}`,
        optedIn: false,
        optedOutAt: now,
        optedInAt: null,
        notes: null,
        deletedAt: now,
        portalToken: randomBytes(18).toString("base64url"),
      })
      .where(and(eq(customers.id, customerId), eq(customers.organizationId, organizationId)));

    await tx
      .update(waitlistEntries)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(waitlistEntries.customerId, customerId),
          eq(waitlistEntries.organizationId, organizationId),
          eq(waitlistEntries.status, "active"),
        ),
      );

    await tx
      .update(messages)
      .set({ body: "[removido]", phone: null, buttons: [] })
      .where(and(eq(messages.customerId, customerId), eq(messages.organizationId, organizationId)));

    await emit(tx, organizationId, "customer.deleted", { customerId });
  });
}

/** Dados do cliente para exportação (LGPD), sem o portalToken. */
export async function exportCustomerData(db: Db, organizationId: string, customerId: string) {
  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.organizationId, organizationId)));
  if (!customer) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- descartado de propósito (não exportar o token do portal)
  const { portalToken, ...customerWithoutToken } = customer;

  const [appointmentRows, offerRows, waitlistRows, messageRows] = await Promise.all([
    db.select().from(appointments).where(and(eq(appointments.customerId, customerId), eq(appointments.organizationId, organizationId))),
    db.select().from(offers).where(and(eq(offers.customerId, customerId), eq(offers.organizationId, organizationId))),
    db
      .select()
      .from(waitlistEntries)
      .where(and(eq(waitlistEntries.customerId, customerId), eq(waitlistEntries.organizationId, organizationId))),
    db.select().from(messages).where(and(eq(messages.customerId, customerId), eq(messages.organizationId, organizationId))),
  ]);

  return {
    customer: customerWithoutToken,
    appointments: appointmentRows,
    offers: offerRows,
    waitlistEntries: waitlistRows,
    messages: messageRows,
  };
}
