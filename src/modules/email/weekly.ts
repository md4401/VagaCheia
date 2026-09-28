import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/db";
import { organizations, users } from "@/db/schema";
import { DAY_MS, zonedParts } from "@/lib/time";
import { PLANS } from "@/modules/billing/plans";
import { getSubscription } from "@/modules/billing/service";
import { getDashboard, recoveredBetween } from "@/modules/revenue/metrics";
import { sendEmail } from "./index";
import { weeklyReportEmail } from "./templates";

/** Toda segunda a partir das 8h (hora local), um e-mail por barbearia. */
export async function sendWeeklyReports(db: Db, now = new Date()) {
  const due = await db
    .select()
    .from(organizations)
    .where(or(isNull(organizations.lastWeeklyReportAt), lt(organizations.lastWeeklyReportAt, new Date(now.getTime() - 6 * DAY_MS))));
  let sent = 0;
  for (const org of due) {
    const p = zonedParts(now, org.timezone);
    if (p.weekday !== 1 || p.hour < 8) continue;
    // Marca antes de enviar: dois workers não mandam o mesmo relatório.
    const [claimed] = await db
      .update(organizations)
      .set({ lastWeeklyReportAt: now })
      .where(
        and(
          eq(organizations.id, org.id),
          or(isNull(organizations.lastWeeklyReportAt), lt(organizations.lastWeeklyReportAt, new Date(now.getTime() - 6 * DAY_MS))),
        ),
      )
      .returning({ id: organizations.id });
    if (!claimed) continue;
    const owners = await db
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.organizationId, org.id), eq(users.role, "owner"), eq(users.weeklyEmailEnabled, true)));
    if (owners.length === 0) continue;
    const week = await recoveredBetween(db, org.id, new Date(now.getTime() - 7 * DAY_MS), now);
    const dash = await getDashboard(db, org, now);
    const sub = await getSubscription(db, org.id);
    await sendEmail(
      weeklyReportEmail(
        owners.map((o) => o.email),
        {
          shopName: org.name,
          weekCents: week.cents,
          weekCount: week.count,
          incrementalCents: week.incrementalCents,
          recoveryRate: dash.recoveryRate,
          monthCents: dash.recoveredMonth.cents,
          planCents: PLANS[sub?.plan ?? "pro"].priceCents,
        },
      ),
    );
    sent++;
  }
  return sent;
}
