// Um "tick" do processamento em background. Chamado pelo Vercel Cron
// (/api/cron/tick) ou pelo worker local (npm run worker).
import { and, eq, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { passwordResetTokens, sessions, waitlistEntries } from "@/db/schema";
import { sendConfirmationRequests } from "@/modules/appointments/service";
import { processDueCampaigns } from "@/modules/campaigns/engine";
import { sendChurnRiskEmails } from "@/modules/email/churn-risk";
import { sendDailySummaries } from "@/modules/email/daily";
import { sendTrialReminders } from "@/modules/email/trial-reminder";
import { sendWeeklyReports } from "@/modules/email/weekly";

/**
 * Sem `organizationId`: processa todas as barbearias (cron). Com ele: só aquela
 * barbearia (ex.: botão do simulador) — um usuário nunca dispara trabalho de outra.
 */
export async function tick(db: Db, now = new Date(), opts: { organizationId?: string } = {}) {
  const scope = { organizationId: opts.organizationId };
  const campaigns = await processDueCampaigns(db, now, scope);
  const confirmationRequests = await sendConfirmationRequests(db, now, scope);
  if (opts.organizationId) return { ...campaigns, confirmationRequests, at: now.toISOString() };
  const weeklyReports = await sendWeeklyReports(db, now);
  const dailySummaries = await sendDailySummaries(db, now);
  const churnRiskEmails = await sendChurnRiskEmails(db, now);
  const trialReminders = await sendTrialReminders(db, now);
  const housekeeping = await cleanup(db, now);
  return { ...campaigns, confirmationRequests, weeklyReports, dailySummaries, churnRiskEmails, trialReminders, ...housekeeping, at: now.toISOString() };
}

/** Faxina: pedidos de lista de espera vencidos, sessões/tokens/limites expirados. */
export async function cleanup(db: Db, now = new Date()) {
  const expired = await db
    .update(waitlistEntries)
    .set({ status: "expired" })
    .where(and(eq(waitlistEntries.status, "active"), lt(waitlistEntries.windowEnd, now)))
    .returning({ id: waitlistEntries.id });
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(passwordResetTokens).where(lt(passwordResetTokens.expiresAt, new Date(now.getTime() - 86_400_000)));
  await db.execute(sql`DELETE FROM rate_limits WHERE window_start < ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz`);
  return { waitlistExpired: expired.length };
}
