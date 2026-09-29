// Sinal de risco de churn: barbearia com conta madura (>30 dias) que sumiu do
// painel ou parou de recuperar vagas. Um e-mail, no máximo a cada 14 dias por
// barbearia, para tentar reengajar antes de cancelarem.
import { and, desc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { campaigns, organizations, sessions, users } from "@/db/schema";
import { DAY_MS } from "@/lib/time";
import { getSubscription } from "@/modules/billing/service";
import { isEntitled } from "@/modules/billing/plans";
import { sendEmail } from "./index";
import { churnRiskEmail } from "./templates";

const MATURE_AFTER_DAYS = 30;
const INACTIVE_AFTER_DAYS = 14;
const RECHECK_AFTER_DAYS = 14;

export async function sendChurnRiskEmails(db: Db, now = new Date()) {
  const candidates = await db
    .select()
    .from(organizations)
    .where(
      and(
        lt(organizations.createdAt, new Date(now.getTime() - MATURE_AFTER_DAYS * DAY_MS)),
        or(isNull(organizations.lastChurnRiskEmailAt), lt(organizations.lastChurnRiskEmailAt, new Date(now.getTime() - RECHECK_AFTER_DAYS * DAY_MS))),
      ),
    );
  let sent = 0;
  for (const org of candidates) {
    const sub = await getSubscription(db, org.id);
    if (!sub || !isEntitled(sub, now)) continue; // já não está pagando — não é sinal de risco, é churn consumado

    const [lastSession] = await db
      .select({ createdAt: sessions.createdAt })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(users.organizationId, org.id))
      .orderBy(desc(sessions.createdAt))
      .limit(1);
    const inactive = !lastSession || lastSession.createdAt < new Date(now.getTime() - INACTIVE_AFTER_DAYS * DAY_MS);

    const [{ count: campaignsThisMonth }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(campaigns)
      .where(and(eq(campaigns.organizationId, org.id), gte(campaigns.createdAt, new Date(now.getTime() - 30 * DAY_MS))));

    if (!inactive && campaignsThisMonth > 0) continue; // engajado — sem sinal de risco

    const owners = await db
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.organizationId, org.id), eq(users.role, "owner"), eq(users.weeklyEmailEnabled, true)));
    // Marca sempre que avaliar (engajado ou não), para não reprocessar todo tick.
    await db.update(organizations).set({ lastChurnRiskEmailAt: now }).where(eq(organizations.id, org.id));
    if (owners.length === 0) continue;

    await sendEmail(
      churnRiskEmail(
        owners.map((o) => o.email),
        { shopName: org.name, reason: inactive ? "inactive" : "no_campaigns" },
      ),
    );
    sent++;
  }
  return sent;
}
