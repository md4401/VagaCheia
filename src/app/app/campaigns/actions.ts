"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { str } from "@/lib/actions";
import { campaigns, openSlots } from "@/db/schema";
import { runWave } from "@/modules/campaigns/engine";
import { requireOwner } from "@/modules/auth/session";

/**
 * Reabre uma campanha "emperrada" (todas as ondas enviadas, ninguém aceitou):
 * dispara mais uma onda imediatamente, sem esperar o cron.
 */
export async function reopenCampaignAction(form: FormData) {
  const { org } = await requireOwner();
  const id = str(form, "id");
  const [campaign] = await db
    .select({ campaign: campaigns })
    .from(campaigns)
    .innerJoin(openSlots, eq(openSlots.id, campaigns.openSlotId))
    .where(and(eq(campaigns.id, id), eq(campaigns.organizationId, org.id), eq(openSlots.status, "open")));
  if (campaign) {
    await db.update(campaigns).set({ status: "running", nextWaveAt: new Date() }).where(eq(campaigns.id, id));
    await runWave(db, id);
  }
  redirect(`/app/campaigns/${id}`);
}
