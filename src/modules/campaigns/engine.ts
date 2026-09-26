// Campaign Engine: vaga aberta → ondas de ofertas → para quando alguém reserva.
import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, lt, lte } from "drizzle-orm";
import type { Db, DbOrTx } from "@/db";
import { campaigns, offers, openSlots } from "@/db/schema";
import { nextSendTime } from "@/lib/send-window";
import { addMinutes } from "@/lib/time";
import { orgIsEntitled } from "@/modules/billing/service";
import { emit } from "@/modules/events";
import { sendMessage } from "@/modules/messaging";
import { offerMessage } from "@/modules/messaging/copy";
import { rankCandidates } from "@/modules/ranking/candidates";
import { STOP_BEFORE_MIN, WAVES, waitAfterWave } from "@/modules/ranking/waves";
import { getSlotContext } from "@/modules/slots";

export function newToken() {
  return randomBytes(12).toString("base64url");
}

/** Cria a campanha de uma vaga e dispara a primeira onda imediatamente. */
export async function startCampaign(db: Db, slotId: string, now = new Date()) {
  const [campaign] = await db.transaction(async (tx) => {
    const [slot] = await tx.select().from(openSlots).where(eq(openSlots.id, slotId));
    const created = await tx
      .insert(campaigns)
      .values({ organizationId: slot.organizationId, openSlotId: slotId, nextWaveAt: now })
      .onConflictDoNothing()
      .returning();
    if (created[0]) await emit(tx, slot.organizationId, "campaign.created", { campaignId: created[0].id, slotId });
    return created;
  });
  if (campaign) await runWave(db, campaign.id, now);
  return campaign ?? null;
}

async function endCampaign(
  tx: DbOrTx,
  campaign: { id: string; organizationId: string },
  status: "filled" | "exhausted" | "expired" | "cancelled",
  now: Date,
) {
  await tx.update(campaigns).set({ status, endedAt: now, nextWaveAt: null }).where(eq(campaigns.id, campaign.id));
  await tx
    .update(offers)
    .set({ status: "expired" })
    .where(and(eq(offers.campaignId, campaign.id), inArray(offers.status, ["sent", "clicked"])));
  await emit(tx, campaign.organizationId, "campaign.ended", { campaignId: campaign.id, status });
}

/**
 * Processa a campanha se estiver "vencida": envia a próxima onda, adia para a
 * janela de envio permitida ou encerra por falta de tempo.
 */
export async function runWave(db: Db, campaignId: string, now = new Date()) {
  const plan = await db.transaction(async (tx) => {
    // SKIP LOCKED: se outro worker já está processando, não duplica a onda.
    const [campaign] = await tx
      .select()
      .from(campaigns)
      .where(eq(campaigns.id, campaignId))
      .for("update", { skipLocked: true });
    if (!campaign || campaign.status !== "running") return null;
    if (campaign.nextWaveAt && campaign.nextWaveAt > now) return null;

    const ctx = await getSlotContext(tx, campaign.openSlotId);
    if (!ctx) return null;
    const { slot, org } = ctx;
    if (slot.status !== "open") {
      await endCampaign(tx, campaign, slot.status === "filled" ? "filled" : "cancelled", now);
      return null;
    }

    const minutesUntil = (slot.startsAt.getTime() - now.getTime()) / 60_000;
    if (minutesUntil < STOP_BEFORE_MIN) {
      await tx.update(openSlots).set({ status: "expired" }).where(eq(openSlots.id, slot.id));
      await emit(tx, org.id, "slot.expired", { slotId: slot.id });
      await endCampaign(tx, campaign, "expired", now);
      return null;
    }
    const stopAt = addMinutes(slot.startsAt, -STOP_BEFORE_MIN);

    if (campaign.currentWave >= WAVES.length) {
      await tx.update(campaigns).set({ nextWaveAt: stopAt }).where(eq(campaigns.id, campaign.id));
      return null;
    }

    // Teste encerrado sem assinatura: a campanha fica pausada e tenta de novo em 1h.
    if (!(await orgIsEntitled(tx, org.id, now))) {
      await tx.update(campaigns).set({ nextWaveAt: addMinutes(now, 60) }).where(eq(campaigns.id, campaign.id));
      return null;
    }

    const sendAt = nextSendTime(now, org);
    if (sendAt > now) {
      await tx.update(campaigns).set({ nextWaveAt: sendAt < stopAt ? sendAt : stopAt }).where(eq(campaigns.id, campaign.id));
      return null;
    }

    const already = await tx.select({ customerId: offers.customerId }).from(offers).where(eq(offers.campaignId, campaign.id));
    const candidates = await rankCandidates(tx, slot, {
      now,
      timezone: org.timezone,
      holdoutPercent: org.holdoutPercent,
      excludeCustomerIds: already.map((o) => o.customerId),
    });
    const waveIndex = campaign.currentWave;
    // Quem está na lista de espera entra sempre, além do tamanho da onda.
    const waitlisted = candidates.filter((c) => c.fromWaitlist).length;
    const chosen = candidates.slice(0, WAVES[waveIndex].size + waitlisted);

    if (chosen.length === 0) {
      if (already.length === 0) {
        await endCampaign(tx, campaign, "exhausted", now);
      } else {
        // Ninguém novo para chamar: aguarda respostas até o limite.
        await tx.update(campaigns).set({ currentWave: WAVES.length, nextWaveAt: stopAt }).where(eq(campaigns.id, campaign.id));
      }
      return null;
    }

    const inserted = await tx
      .insert(offers)
      .values(
        chosen.map((c) => ({
          organizationId: org.id,
          campaignId: campaign.id,
          customerId: c.customerId,
          wave: waveIndex + 1,
          score: c.score,
          scoreBreakdown: c.breakdown,
          recoveryKind: c.recoveryKind,
          fromWaitlist: c.fromWaitlist,
          token: newToken(),
          sentAt: now,
        })),
      )
      .returning();

    const wait = waitAfterWave(waveIndex, minutesUntil);
    await tx
      .update(campaigns)
      .set({ currentWave: waveIndex + 1, nextWaveAt: wait === null ? stopAt : addMinutes(now, wait) })
      .where(eq(campaigns.id, campaign.id));
    await emit(tx, org.id, "campaign.wave_sent", { campaignId: campaign.id, wave: waveIndex + 1, offers: inserted.length });

    const byId = new Map(chosen.map((c) => [c.customerId, c]));
    return { ctx, offers: inserted.map((o) => ({ offer: o, candidate: byId.get(o.customerId)! })) };
  });

  if (!plan) return 0;
  const { ctx } = plan;
  // Envio fora da transação: a API do WhatsApp não deve segurar locks do banco.
  let failed = 0;
  for (const { offer, candidate } of plan.offers) {
    const message = await sendMessage(db, {
      organizationId: ctx.org.id,
      customerId: offer.customerId,
      kind: "offer",
      message: {
        ...offerMessage(
          candidate.phone,
          {
            token: offer.token,
            customerName: candidate.name,
            barberName: ctx.barber.name,
            serviceName: ctx.service.name,
            priceCents: ctx.slot.priceCents,
            startsAt: ctx.slot.startsAt,
            timezone: ctx.org.timezone,
            shopName: ctx.org.name,
          },
          now,
        ),
        fromPhoneNumberId: ctx.org.whatsappPhoneNumberId,
      },
    });
    if (message.status === "failed") {
      // Não conta como avisado (nem para cooldown); a próxima onda compensa.
      await db.update(offers).set({ status: "failed" }).where(and(eq(offers.id, offer.id), eq(offers.status, "sent")));
      failed++;
    }
  }
  if (failed > 0) {
    // Antecipa a próxima onda para repor quem não foi avisado.
    await db
      .update(campaigns)
      .set({ nextWaveAt: now })
      .where(and(eq(campaigns.id, campaignId), eq(campaigns.status, "running"), lt(campaigns.currentWave, WAVES.length)));
  }
  return plan.offers.length - failed;
}

/** Chamado pelo cron/worker: processa todas as campanhas com onda vencida. */
export async function processDueCampaigns(db: Db, now = new Date(), scope: { organizationId?: string } = {}) {
  const due = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(
      and(
        eq(campaigns.status, "running"),
        lte(campaigns.nextWaveAt, now),
        scope.organizationId ? eq(campaigns.organizationId, scope.organizationId) : undefined,
      ),
    )
    .orderBy(asc(campaigns.nextWaveAt))
    .limit(100);
  let sent = 0;
  for (const { id } of due) sent += await runWave(db, id, now);
  return { campaigns: due.length, offersSent: sent };
}

/** Dono fecha a vaga manualmente (ex.: preencheu por fora). */
export async function closeSlot(db: Db, organizationId: string, slotId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    // Mesma ordem de locks do claimOffer: campanha → vaga.
    const [campaign] = await tx.select().from(campaigns).where(eq(campaigns.openSlotId, slotId)).for("update");
    const [slot] = await tx
      .select()
      .from(openSlots)
      .where(and(eq(openSlots.id, slotId), eq(openSlots.organizationId, organizationId)))
      .for("update");
    if (!slot || slot.status !== "open") return;
    await tx.update(openSlots).set({ status: "closed" }).where(eq(openSlots.id, slotId));
    if (campaign?.status === "running") await endCampaign(tx, campaign, "cancelled", now);
  });
}
