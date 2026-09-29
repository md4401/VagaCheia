import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { auditLog, customerPackageSubscriptions, messages, subscriptions, users } from "@/db/schema";
import { createVerificationToken, verifyEmailToken } from "@/modules/auth/email-verification";
import { logAudit } from "@/modules/audit/log";
import { sendTrialReminders } from "@/modules/email/trial-reminder";
import { whatsappLooksBroken } from "@/modules/messaging/health";
import { cancelPackageSubscription } from "@/modules/packages/billing";
import { makeCustomer, makeShop, resetDb, sp } from "./fixtures";

const NOW = sp(2026, 9, 25, 13, 0);
const DAY_MS = 86_400_000;
beforeEach(resetDb);

async function makeOwner(orgId: string) {
  const [user] = await db
    .insert(users)
    .values({ organizationId: orgId, name: "Dono", email: `d-${orgId}@x.com`, passwordHash: "x", role: "owner" })
    .returning();
  return user;
}

describe("verificação de e-mail", () => {
  it("token vale uma vez, expira e marca o e-mail como verificado", async () => {
    const { org } = await makeShop();
    const user = await makeOwner(org.id);
    const token = await createVerificationToken(db, user.id, NOW);
    expect(await verifyEmailToken(db, token, new Date(NOW.getTime() + 25 * 60 * 60_000))).toBeNull(); // expirou (>24h)
    const token2 = await createVerificationToken(db, user.id, NOW);
    expect(await verifyEmailToken(db, token2, new Date(NOW.getTime() + 5 * 60_000))).toBe(user.id);
    const [after] = await db.select().from(users).where(eq(users.id, user.id));
    expect(after.emailVerifiedAt).toBeTruthy();
    // já usado
    expect(await verifyEmailToken(db, token2, NOW)).toBeNull();
  });

  it("pedido novo invalida o token anterior", async () => {
    const { org } = await makeShop();
    const user = await makeOwner(org.id);
    const t1 = await createVerificationToken(db, user.id, NOW);
    await createVerificationToken(db, user.id, NOW);
    expect(await verifyEmailToken(db, t1, NOW)).toBeNull();
  });
});

describe("aviso de trial acabando", () => {
  it("avisa só quem está a 0-3 dias do fim do trial e não avisa duas vezes", async () => {
    const { org } = await makeShop();
    await makeOwner(org.id);
    await db
      .update(subscriptions)
      .set({ status: "trialing", trialEndsAt: new Date(NOW.getTime() + 2 * DAY_MS) })
      .where(eq(subscriptions.organizationId, org.id));

    expect(await sendTrialReminders(db, NOW)).toBe(1);
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, org.id));
    expect(sub.trialReminderSentAt).toBeTruthy();

    // não reenvia no próximo tick
    expect(await sendTrialReminders(db, NOW)).toBe(0);
  });

  it("ignora trial que ainda tem mais de 3 dias", async () => {
    const { org } = await makeShop();
    await makeOwner(org.id);
    await db
      .update(subscriptions)
      .set({ status: "trialing", trialEndsAt: new Date(NOW.getTime() + 10 * DAY_MS) })
      .where(eq(subscriptions.organizationId, org.id));
    expect(await sendTrialReminders(db, NOW)).toBe(0);
  });

  it("ignora assinatura que já não está mais em trial", async () => {
    const { org } = await makeShop();
    await makeOwner(org.id);
    await db
      .update(subscriptions)
      .set({ status: "active", trialEndsAt: new Date(NOW.getTime() + 1 * DAY_MS) })
      .where(eq(subscriptions.organizationId, org.id));
    expect(await sendTrialReminders(db, NOW)).toBe(0);
  });
});

describe("saúde da integração de WhatsApp", () => {
  async function sendAttempt(orgId: string, status: "sent" | "failed") {
    await db.insert(messages).values({
      organizationId: orgId,
      direction: "out",
      kind: "offer",
      provider: "whatsapp",
      status,
      body: "x",
    });
  }

  it("detecta quebra quando as últimas tentativas falharam todas", async () => {
    const { org } = await makeShop();
    await sendAttempt(org.id, "failed");
    await sendAttempt(org.id, "failed");
    await sendAttempt(org.id, "failed");
    expect(await whatsappLooksBroken(db, org.id)).toBe(true);
  });

  it("não alarma com só uma falha isolada", async () => {
    const { org } = await makeShop();
    await sendAttempt(org.id, "sent");
    await sendAttempt(org.id, "failed");
    expect(await whatsappLooksBroken(db, org.id)).toBe(false);
  });

  it("não alarma sem histórico suficiente", async () => {
    const { org } = await makeShop();
    await sendAttempt(org.id, "failed");
    expect(await whatsappLooksBroken(db, org.id)).toBe(false);
  });
});

describe("log de auditoria", () => {
  it("registra a ação com metadata e não derruba a chamada em caso de erro", async () => {
    const { org } = await makeShop();
    const user = await makeOwner(org.id);
    await logAudit(db, {
      organizationId: org.id,
      userId: user.id,
      action: "service.price_changed",
      entityType: "service",
      entityId: "abc",
      metadata: { from: 6000, to: 7000 },
    });
    const rows = await db.select().from(auditLog).where(and(eq(auditLog.organizationId, org.id)));
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toBe("service.price_changed");
    expect(rows[0].metadata).toEqual({ from: 6000, to: 7000 });

    // organização inválida: nunca lança, só registra o erro e segue.
    await expect(
      logAudit(db, {
        organizationId: "00000000-0000-0000-0000-000000000000",
        userId: null,
        action: "barber.deactivated",
        entityType: "barber",
      }),
    ).resolves.toBeUndefined();
  });
});

describe("cobrança recorrente de pacote — isolamento por organização", () => {
  it("não cancela a assinatura de outra barbearia (achado de auditoria de segurança)", async () => {
    const shopA = await makeShop();
    const shopB = await makeShop();
    const customerB = await makeCustomer(shopB.org.id, "Cliente B");
    const [sub] = await db
      .insert(customerPackageSubscriptions)
      .values({
        organizationId: shopB.org.id,
        customerId: customerB.id,
        totalCuts: 4,
        priceCents: 12000,
        payerEmail: "cliente-b@example.com",
        status: "active",
        provider: "dev",
      })
      .returning();

    // Dono da barbearia A tenta cancelar uma assinatura que pertence à barbearia B.
    await cancelPackageSubscription(db, shopA.org.id, sub.id);

    const [after] = await db.select().from(customerPackageSubscriptions).where(eq(customerPackageSubscriptions.id, sub.id));
    expect(after.status).toBe("active"); // continua ativa: o cancelamento cross-tenant foi ignorado

    // O dono legítimo (barbearia B) consegue cancelar normalmente.
    await cancelPackageSubscription(db, shopB.org.id, sub.id);
    const [afterOwn] = await db.select().from(customerPackageSubscriptions).where(eq(customerPackageSubscriptions.id, sub.id));
    expect(afterOwn.status).toBe("cancelled");
  });
});
