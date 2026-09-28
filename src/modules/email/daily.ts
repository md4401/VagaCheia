import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/db";
import { organizations, users } from "@/db/schema";
import { zonedParts } from "@/lib/time";
import { getDashboard } from "@/modules/revenue/metrics";
import { sendEmail } from "./index";
import { dailySummaryEmail } from "./templates";

/**
 * Fechamento do dia: só depois do horário de fechamento (hora local), uma vez
 * por dia. Por e-mail — o dono não tem WhatsApp cadastrado no sistema, e a
 * API do WhatsApp Business não permite mensagem proativa fora de um template
 * aprovado, então não dá para mandar isso por WhatsApp de verdade.
 */
export async function sendDailySummaries(db: Db, now = new Date()) {
  const due = await db
    .select()
    .from(organizations)
    .where(or(isNull(organizations.lastDailySummaryAt), lt(organizations.lastDailySummaryAt, new Date(now.getTime() - 20 * 3_600_000))));
  let sent = 0;
  for (const org of due) {
    const p = zonedParts(now, org.timezone);
    if (p.hour < org.closeHour) continue;
    // Marca antes de enviar: dois workers não mandam o mesmo resumo.
    const [claimed] = await db
      .update(organizations)
      .set({ lastDailySummaryAt: now })
      .where(
        and(
          eq(organizations.id, org.id),
          or(isNull(organizations.lastDailySummaryAt), lt(organizations.lastDailySummaryAt, new Date(now.getTime() - 20 * 3_600_000))),
        ),
      )
      .returning({ id: organizations.id });
    if (!claimed) continue;
    const owners = await db
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.organizationId, org.id), eq(users.role, "owner"), eq(users.dailySummaryEnabled, true)));
    if (owners.length === 0) continue;
    const dash = await getDashboard(db, org, now);
    await sendEmail(
      dailySummaryEmail(owners.map((o) => o.email), {
        shopName: org.name,
        appointmentsToday: dash.appointmentsToday,
        revenueTodayCents: dash.revenueTodayCents,
        recoveredTodayCents: dash.recoveredToday.cents,
        recoveredTodayCount: dash.recoveredToday.count,
        occupancy: dash.occupancy,
      }),
    );
    sent++;
  }
  return sent;
}
