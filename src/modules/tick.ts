// Um "tick" do processamento em background. Chamado pelo Vercel Cron
// (/api/cron/tick) ou pelo worker local (npm run worker).
import type { Db } from "@/db";
import { sendConfirmationRequests } from "@/modules/appointments/service";
import { processDueCampaigns } from "@/modules/campaigns/engine";
import { sendWeeklyReports } from "@/modules/email/weekly";

export async function tick(db: Db, now = new Date()) {
  const campaigns = await processDueCampaigns(db, now);
  const confirmationRequests = await sendConfirmationRequests(db, now);
  const weeklyReports = await sendWeeklyReports(db, now);
  return { ...campaigns, confirmationRequests, weeklyReports, at: now.toISOString() };
}
