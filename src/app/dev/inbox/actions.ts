"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { campaigns } from "@/db/schema";
import { str } from "@/lib/actions";
import { devInboxEnabled } from "@/lib/dev";
import { requireUser } from "@/modules/auth/session";
import { handleInbound } from "@/modules/inbound/handle";
import { tick } from "@/modules/tick";

async function guard() {
  if (!devInboxEnabled()) notFound();
  return requireUser();
}

/** Simula o cliente tocando num botão ou respondendo texto no WhatsApp. */
export async function simulateReplyAction(form: FormData) {
  const { org } = await guard();
  await handleInbound(db, {
    organizationId: org.id,
    phone: str(form, "phone"),
    buttonId: str(form, "buttonId") || null,
    text: str(form, "text") || null,
    provider: "dev",
  });
  revalidatePath("/dev/inbox");
}

/** Pula a espera entre ondas (15–30 min) para demonstrar a campanha. */
export async function runNextWaveAction() {
  const { org } = await guard();
  await db
    .update(campaigns)
    .set({ nextWaveAt: new Date() })
    .where(and(eq(campaigns.organizationId, org.id), eq(campaigns.status, "running")));
  await tick(db, new Date(), { organizationId: org.id });
  revalidatePath("/dev/inbox");
}
