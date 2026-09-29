"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { str } from "@/lib/actions";
import { campaigns, openSlots } from "@/db/schema";
import { closeSlot, runWave } from "@/modules/campaigns/engine";
import { requireOwner } from "@/modules/auth/session";
import { logAudit } from "@/modules/audit/log";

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

/**
 * Encerra de uma vez todas as campanhas "emperradas" (ondas esgotadas, ninguém
 * aceitou, vaga continua aberta) — dono desiste de recuperar aquelas vagas.
 */
export async function closeAllStuckAction() {
  const { org, user } = await requireOwner();
  const stuck = await db
    .select({ slotId: campaigns.openSlotId })
    .from(campaigns)
    .innerJoin(openSlots, eq(openSlots.id, campaigns.openSlotId))
    .where(and(eq(campaigns.organizationId, org.id), eq(campaigns.status, "exhausted"), eq(openSlots.status, "open")));
  for (const { slotId } of stuck) await closeSlot(db, org.id, slotId);
  if (stuck.length > 0) {
    await logAudit(db, { organizationId: org.id, userId: user.id, action: "campaign.force_closed", entityType: "campaign", metadata: { count: stuck.length } });
  }
  revalidatePath("/app/campaigns");
  revalidatePath("/app");
}
