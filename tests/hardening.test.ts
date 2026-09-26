import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  appointments,
  campaigns,
  customers,
  offers,
  openSlots,
  sessions,
  subscriptions,
  users,
  waitlistEntries,
} from "@/db/schema";
import { cancelAppointment, createAppointment, rescheduleAppointment } from "@/modules/appointments/service";
import { createResetToken, findValidResetToken, resetPassword } from "@/modules/auth/password-reset";
import { syncAppointment } from "@/modules/integrations/sync";
import { cancelFromPortal, getPortal, setOffersConsent } from "@/modules/portal/service";
import { rankCandidates } from "@/modules/ranking/candidates";
import { hitRateLimit } from "@/modules/security/rate-limit";
import { cleanup, tick } from "@/modules/tick";
import { addDefaultWaitlist } from "@/modules/waitlist/service";
import { addHistory, makeCustomer, makeShop, resetDb, sp } from "./fixtures";

const NOW = sp(2026, 9, 25, 13, 0);
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);
beforeEach(resetDb);

async function shopWithBooking(extra = 4) {
  const shop = await makeShop();
  for (let i = 0; i < extra; i++) await makeCustomer(shop.org.id, `Cliente ${i}`);
  const booker = await makeCustomer(shop.org.id, "Quem Marcou");
  const appt = await createAppointment(db, shop.org.id, {
    barberId: shop.lucas.id,
    serviceId: shop.corte.id,
    customerId: booker.id,
    startsAt: sp(2026, 9, 25, 16, 0),
  });
  return { ...shop, booker, appt };
}

describe("limite de tentativas", () => {
  it("bloqueia acima do limite e libera na janela seguinte", async () => {
    expect((await hitRateLimit(db, "t:1", 2, 60, NOW)).allowed).toBe(true);
    expect((await hitRateLimit(db, "t:1", 2, 60, NOW)).allowed).toBe(true);
    const blocked = await hitRateLimit(db, "t:1", 2, 60, NOW);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect((await hitRateLimit(db, "t:1", 2, 60, min(2))).allowed).toBe(true);
  });
});

describe("recuperação de senha", () => {
  it("token vale uma vez, expira e derruba as sessões", async () => {
    const { org } = await makeShop();
    const [user] = await db
      .insert(users)
      .values({ organizationId: org.id, name: "Dono", email: `d-${org.id}@x.com`, passwordHash: "x", role: "owner" })
      .returning();
    await db.insert(sessions).values({ id: "s1", userId: user.id, expiresAt: new Date("2099-01-01") });
    const token = await createResetToken(db, user.id, NOW);
    expect(await findValidResetToken(db, token, NOW)).toBeTruthy();
    expect(await findValidResetToken(db, token, min(61))).toBeNull(); // expirou
    expect(await resetPassword(db, token, "novaSenha123", min(5))).toBe(user.id);
    expect(await resetPassword(db, token, "outraSenha123", min(6))).toBeNull(); // já usado
    expect(await db.$count(sessions, eq(sessions.userId, user.id))).toBe(0);
    // Pedido novo invalida o anterior.
    const t1 = await createResetToken(db, user.id, NOW);
    await createResetToken(db, user.id, NOW);
    expect(await findValidResetToken(db, t1, NOW)).toBeNull();
  });
});

describe("processamento por barbearia", () => {
  it("tick com organizationId não toca campanhas de outra barbearia", async () => {
    const a = await shopWithBooking();
    const b = await shopWithBooking();
    await cancelAppointment(db, a.org.id, a.appt.id, { by: "customer", now: NOW });
    await cancelAppointment(db, b.org.id, b.appt.id, { by: "customer", now: NOW });
    await db.update(campaigns).set({ nextWaveAt: NOW });
    await tick(db, NOW, { organizationId: a.org.id });
    const [ca] = await db.select().from(campaigns).where(eq(campaigns.organizationId, a.org.id));
    const [cb] = await db.select().from(campaigns).where(eq(campaigns.organizationId, b.org.id));
    expect(ca.currentWave).toBe(2);
    expect(cb.currentWave).toBe(1);
  });
});

describe("lista de espera", () => {
  it("pedido vencido expira e um novo pedido é criado", async () => {
    const { org, lucas } = await makeShop();
    const c = await makeCustomer(org.id, "Pedro");
    const first = await addDefaultWaitlist(db, org.id, { customerId: c.id, barberId: lucas.id }, NOW);
    const later = new Date(NOW.getTime() + 10 * 86_400_000);
    const second = await addDefaultWaitlist(db, org.id, { customerId: c.id, barberId: lucas.id }, later);
    expect(second.id).not.toBe(first.id);
    await cleanup(db, later);
    const [old] = await db.select().from(waitlistEntries).where(eq(waitlistEntries.id, first.id));
    expect(old.status).toBe("expired");
  });
});

describe("integração", () => {
  it("não cria barbeiro além do limite do plano", async () => {
    const { org } = await makeShop(); // 2 barbeiros
    await db.update(subscriptions).set({ plan: "start" }).where(eq(subscriptions.organizationId, org.id));
    const r = await syncAppointment(db, org.id, {
      source: "x", external_id: "1", starts_at: sp(2026, 9, 26, 10), status: "scheduled",
      barber: { name: "Barbeiro Novo" }, service: { name: "Corte" },
    }, NOW);
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("até 2 barbeiros") });
  });

  it("descancelamento reativa o atendimento e fecha a vaga em recuperação", async () => {
    const { org } = await makeShop();
    for (let i = 0; i < 3; i++) await makeCustomer(org.id, `C${i}`);
    const item = {
      source: "x", external_id: "ag-1", starts_at: sp(2026, 9, 25, 16), status: "scheduled" as const,
      barber: { name: "Lucas" }, service: { name: "Corte" },
    };
    await syncAppointment(db, org.id, item, NOW);
    await syncAppointment(db, org.id, { ...item, status: "cancelled" }, NOW);
    const back = await syncAppointment(db, org.id, item, min(5));
    expect(back).toMatchObject({ ok: true, action: "updated" });
    const [appt] = await db.select().from(appointments).where(eq(appointments.externalId, "ag-1"));
    expect(appt.status).toBe("scheduled");
    const [slot] = await db.select().from(openSlots).where(eq(openSlots.sourceAppointmentId, appt.id));
    expect(slot.status).toBe("closed");
  });
});

describe("falha no envio", () => {
  const original = process.env.MESSAGING_PROVIDER;
  afterEach(() => {
    process.env.MESSAGING_PROVIDER = original;
  });

  it("oferta não entregue fica 'failed', não entra no cooldown e antecipa a próxima onda", async () => {
    const s = await shopWithBooking(6);
    // WhatsApp sem credenciais: todo envio falha.
    process.env.MESSAGING_PROVIDER = "whatsapp";
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const sent = await db.select().from(offers).where(eq(offers.campaignId, campaign.id));
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((o) => o.status === "failed")).toBe(true);
    expect(campaign.nextWaveAt).toEqual(NOW);
    // Em outra vaga, quem teve falha não está em cooldown.
    const [slot] = await db.select().from(openSlots).where(eq(openSlots.id, slotId));
    const ranked = await rankCandidates(db, { ...slot, id: "outra" }, { now: min(1), timezone: "America/Sao_Paulo" });
    expect(ranked.map((c) => c.customerId)).toEqual(expect.arrayContaining(sent.map((o) => o.customerId)));
  });
});

describe("remarcação", () => {
  it("move o atendimento e oferece o horário antigo", async () => {
    const s = await shopWithBooking(4);
    const r = await rescheduleAppointment(db, s.org.id, s.appt.id, { startsAt: sp(2026, 9, 25, 18, 0) }, NOW);
    expect(r.freedSlotId).toBeTruthy();
    const [appt] = await db.select().from(appointments).where(eq(appointments.id, s.appt.id));
    expect(appt.startsAt).toEqual(sp(2026, 9, 25, 18, 0));
    const [slot] = await db.select().from(openSlots).where(eq(openSlots.id, r.freedSlotId!));
    expect(slot.startsAt).toEqual(sp(2026, 9, 25, 16, 0));
    expect(await db.$count(campaigns, eq(campaigns.openSlotId, slot.id))).toBe(1);
  });

  it("recusa remarcar em cima de outro atendimento", async () => {
    const s = await shopWithBooking(0);
    const other = await makeCustomer(s.org.id, "Outro");
    await createAppointment(db, s.org.id, { barberId: s.lucas.id, serviceId: s.corte.id, customerId: other.id, startsAt: sp(2026, 9, 25, 18) });
    await expect(rescheduleAppointment(db, s.org.id, s.appt.id, { startsAt: sp(2026, 9, 25, 18, 10) }, NOW)).rejects.toThrow(/novo horário/);
  });
});

describe("Meus horários", () => {
  it("cliente vê, cancela (abrindo recuperação) e controla os avisos", async () => {
    const s = await shopWithBooking(3);
    await addHistory(s.org.id, { customerId: s.booker.id, barberId: s.lucas.id, serviceId: s.corte.id, now: NOW, everyDays: 28, count: 2, lastDaysAgo: 20 });
    const portal = await getPortal(db, s.booker.portalToken, NOW);
    expect(portal?.upcoming).toHaveLength(1);
    expect(portal?.history).toHaveLength(2);

    expect(await cancelFromPortal(db, "token-errado", s.appt.id, NOW)).toBe(false);
    const other = await makeCustomer(s.org.id, "Intruso");
    expect(await cancelFromPortal(db, other.portalToken, s.appt.id, NOW)).toBe(false);
    expect(await cancelFromPortal(db, s.booker.portalToken, s.appt.id, NOW)).toBe(true);
    expect(await db.$count(openSlots, eq(openSlots.sourceAppointmentId, s.appt.id))).toBe(1);

    await setOffersConsent(db, s.booker.portalToken, false, NOW);
    const [c] = await db.select().from(customers).where(eq(customers.id, s.booker.id));
    expect(c.optedIn).toBe(false);
    expect(c.optedOutAt).toEqual(NOW);
  });

  it("cliente excluído (LGPD) não aparece nem recebe ofertas", async () => {
    const s = await shopWithBooking(2);
    await db.update(customers).set({ deletedAt: NOW }).where(and(eq(customers.organizationId, s.org.id), eq(customers.name, "Cliente 0")));
    const [deleted] = await db.select().from(customers).where(eq(customers.name, "Cliente 0"));
    expect(await getPortal(db, deleted.portalToken, NOW)).toBeNull();
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const ids = (await db.select().from(offers).where(eq(offers.campaignId, campaign.id))).map((o) => o.customerId);
    expect(ids).not.toContain(deleted.id);
  });
});

describe("LGPD: exclusão de dados", () => {
  it("anonimiza o cliente, mantém a receita e invalida o link do portal", async () => {
    const { anonymizeCustomer, exportCustomerData } = await import("@/modules/customers/privacy");
    const { messages } = await import("@/db/schema");
    const s = await shopWithBooking(3);
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const [offer] = await db.select().from(offers).where(eq(offers.campaignId, campaign.id)).limit(1);
    const { claimOffer } = await import("@/modules/bookings/claim");
    await claimOffer(db, offer.token, min(2));
    const [before] = await db.select().from(customers).where(eq(customers.id, offer.customerId));

    const exported = await exportCustomerData(db, s.org.id, offer.customerId);
    expect(exported?.customer).not.toHaveProperty("portalToken");
    expect(exported?.appointments).toHaveLength(1);

    // Outra barbearia não consegue apagar.
    const other = await makeShop();
    await anonymizeCustomer(db, other.org.id, offer.customerId, NOW);
    expect((await db.select().from(customers).where(eq(customers.id, offer.customerId)))[0].deletedAt).toBeNull();

    await anonymizeCustomer(db, s.org.id, offer.customerId, NOW);
    const [after] = await db.select().from(customers).where(eq(customers.id, offer.customerId));
    expect(after.name).toBe("Cliente removido");
    expect(after.phone).not.toBe(before.phone);
    expect(after.optedIn).toBe(false);
    expect(after.portalToken).not.toBe(before.portalToken);
    expect(await getPortal(db, before.portalToken, NOW)).toBeNull();
    const msgs = await db.select().from(messages).where(eq(messages.customerId, offer.customerId));
    expect(msgs.every((m) => m.body === "[removido]" && m.phone === null)).toBe(true);
    // A receita recuperada continua registrada.
    expect(await db.$count(appointments, and(eq(appointments.customerId, offer.customerId), eq(appointments.source, "recovery")))).toBe(1);
  });
});

describe("limite só de falhas", () => {
  it("isRateLimited não conta, só consulta", async () => {
    const { isRateLimited } = await import("@/modules/security/rate-limit");
    for (let i = 0; i < 5; i++) expect((await isRateLimited(db, "p:1", 2, 60, NOW)).allowed).toBe(true);
    await hitRateLimit(db, "p:1", 2, 60, NOW);
    await hitRateLimit(db, "p:1", 2, 60, NOW);
    expect((await isRateLimited(db, "p:1", 2, 60, NOW)).allowed).toBe(false);
    expect((await isRateLimited(db, "p:1", 2, 60, min(2))).allowed).toBe(true);
  });
});
