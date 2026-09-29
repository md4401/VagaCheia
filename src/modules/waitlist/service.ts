import { and, eq, gte } from "drizzle-orm";
import type { Db } from "@/db";
import { waitlistEntries } from "@/db/schema";
import { DAY_MS } from "@/lib/time";

export async function addToWaitlist(
  db: Db,
  organizationId: string,
  input: { customerId: string; barberId: string | null; serviceId: string | null; windowStart: Date; windowEnd: Date },
) {
  const [entry] = await db.insert(waitlistEntries).values({ organizationId, ...input }).returning();
  return entry;
}

/** "Me avise da próxima vaga": janela padrão dos próximos 7 dias. */
export async function addDefaultWaitlist(
  db: Db,
  organizationId: string,
  input: { customerId: string; barberId: string | null },
  now = new Date(),
) {
  const [existing] = await db
    .select()
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.organizationId, organizationId),
        eq(waitlistEntries.customerId, input.customerId),
        eq(waitlistEntries.status, "active"),
        // Pedido antigo com janela vencida não conta: cria um novo.
        gte(waitlistEntries.windowEnd, now),
      ),
    );
  if (existing) return existing;
  return addToWaitlist(db, organizationId, {
    ...input,
    serviceId: null,
    windowStart: now,
    windowEnd: new Date(now.getTime() + 7 * DAY_MS),
  });
}

export async function updateWaitlistEntry(
  db: Db,
  organizationId: string,
  id: string,
  input: { barberId: string | null; windowStart: Date; windowEnd: Date },
) {
  await db
    .update(waitlistEntries)
    .set(input)
    .where(and(eq(waitlistEntries.id, id), eq(waitlistEntries.organizationId, organizationId), eq(waitlistEntries.status, "active")));
}

export async function cancelWaitlistEntry(db: Db, organizationId: string, id: string) {
  await db
    .update(waitlistEntries)
    .set({ status: "cancelled" })
    .where(and(eq(waitlistEntries.id, id), eq(waitlistEntries.organizationId, organizationId)));
}
