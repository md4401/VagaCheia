import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { appointments, barbers, campaigns, customers, messages, offers, openSlots, organizations, subscriptions, waitlistEntries } from "@/db/schema";
import { isHoldout } from "@/modules/experiments/holdout";
import { cancelAppointment, createAppointment, sendConfirmationRequests } from "@/modules/appointments/service";
import { claimOffer } from "@/modules/bookings/claim";
import { processDueCampaigns } from "@/modules/campaigns/engine";
import { handleInbound } from "@/modules/inbound/handle";
import { WAVES } from "@/modules/ranking/waves";
import { addDefaultWaitlist } from "@/modules/waitlist/service";
import { addHistory, makeCustomer, makeShop, resetDb, sp } from "./fixtures";

const NOW = sp(2026, 9, 25, 13, 0);
const SLOT = sp(2026, 9, 25, 16, 0);
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);

async function scenario(extraCustomers = 0) {
  const shop = await makeShop();
  const { org, lucas, rafael, corte } = shop;
  const pedro = await makeCustomer(org.id, "Pedro Alves");
  const gabriel = await makeCustomer(org.id, "Gabriel Souza");
  const rafaelC = await makeCustomer(org.id, "Rafael Lima");
  const joao = await makeCustomer(org.id, "João Dias"); // cortou ontem
  const optedOut = await makeCustomer(org.id, "Sem Opt-in", { optedIn: false });
  await addHistory(org.id, { customerId: pedro.id, barberId: lucas.id, serviceId: corte.id, now: NOW, everyDays: 28, count: 6, lastDaysAgo: 27 });
  await addHistory(org.id, { customerId: gabriel.id, barberId: lucas.id, serviceId: corte.id, now: NOW, everyDays: 21, count: 4, lastDaysAgo: 40 });
  await addHistory(org.id, { customerId: rafaelC.id, barberId: rafael.id, serviceId: corte.id, now: NOW, everyDays: 30, count: 4, lastDaysAgo: 29, hour: 10 });
  await addHistory(org.id, { customerId: joao.id, barberId: lucas.id, serviceId: corte.id, now: NOW, everyDays: 28, count: 4, lastDaysAgo: 1 });
  await addHistory(org.id, { customerId: optedOut.id, barberId: lucas.id, serviceId: corte.id, now: NOW, everyDays: 28, count: 4, lastDaysAgo: 28 });
  const extras = [];
  for (let i = 0; i < extraCustomers; i++) extras.push(await makeCustomer(org.id, `Cliente ${i}`));
  const canceller = await makeCustomer(org.id, "Quem Cancelou");
  const appt = await createAppointment(db, org.id, { barberId: lucas.id, serviceId: corte.id, customerId: canceller.id, startsAt: SLOT });
  return { ...shop, pedro, gabriel, rafaelC, joao, optedOut, canceller, appt, extras };
}

beforeEach(resetDb);

describe("cancelamento → campanha", () => {
  it("abre a vaga e envia a 1ª onda para os 3 melhores candidatos", async () => {
    const s = await scenario(5);
    const slotId = await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW });
    expect(slotId).toBeTruthy();

    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId!));
    expect(campaign.status).toBe("running");
    expect(campaign.currentWave).toBe(1);

    const sent = await db.select().from(offers).where(eq(offers.campaignId, campaign.id));
    expect(sent).toHaveLength(WAVES[0].size);
    const ids = sent.sort((a, b) => b.score - a.score).map((o) => o.customerId);
    // Os dois fiéis ao Lucas no fim da tarde lideram; Gabriel (atrasado) fica
    // à frente do Pedro pelo bônus de receita incremental.
    expect(ids.slice(0, 2)).toEqual([s.gabriel.id, s.pedro.id]);
    // Nunca quem não deu opt-in; quem cortou ontem fica atrás.
    expect(ids).not.toContain(s.optedOut.id);
    expect(ids).not.toContain(s.joao.id);

    const gabrielOffer = sent.find((o) => o.customerId === s.gabriel.id)!;
    expect(gabrielOffer.recoveryKind).toBe("reactivation");
    expect(sent.find((o) => o.customerId === s.pedro.id)!.recoveryKind).toBe("advance");

    const out = await db.select().from(messages).where(eq(messages.kind, "offer"));
    expect(out).toHaveLength(WAVES[0].size);
    expect(out[0].body).toContain("16:00");
    expect(out[0].buttons[0].id).toMatch(/^book:/);
  });

  it("não abre campanha se faltar pouco tempo", async () => {
    const s = await scenario();
    const slotId = await cancelAppointment(db, s.org.id, s.appt.id, { by: "shop", now: sp(2026, 9, 25, 15, 45) });
    expect(slotId).toBeNull();
  });

  it("amplia em ondas e para quando alguém reserva", async () => {
    const s = await scenario(30);
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));

    // Antes da hora da próxima onda: nada acontece.
    await processDueCampaigns(db, min(5));
    expect(await db.$count(offers, eq(offers.campaignId, campaign.id))).toBe(WAVES[0].size);

    await processDueCampaigns(db, min(16));
    expect(await db.$count(offers, eq(offers.campaignId, campaign.id))).toBe(WAVES[0].size + WAVES[1].size);

    const [first] = await db.select().from(offers).where(eq(offers.campaignId, campaign.id)).limit(1);
    const result = await claimOffer(db, first.token, min(20));
    expect(result.ok).toBe(true);

    await processDueCampaigns(db, min(90));
    expect(await db.$count(offers, eq(offers.campaignId, campaign.id))).toBe(WAVES[0].size + WAVES[1].size);
    const [after] = await db.select().from(campaigns).where(eq(campaigns.id, campaign.id));
    expect(after.status).toBe("filled");
    const pending = await db.$count(offers, and(eq(offers.campaignId, campaign.id), eq(offers.status, "sent")));
    expect(pending).toBe(0);
  });

  it("expira a campanha perto do horário", async () => {
    const s = await scenario();
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    await processDueCampaigns(db, sp(2026, 9, 25, 15, 45));
    const [slot] = await db.select().from(openSlots).where(eq(openSlots.id, slotId));
    expect(slot.status).toBe("expired");
  });

  it("fora da janela de envio, adia a onda para o horário permitido", async () => {
    const s = await scenario();
    const tomorrow = await createAppointment(db, s.org.id, {
      barberId: s.rafael.id,
      serviceId: s.corte.id,
      customerId: s.canceller.id,
      startsAt: sp(2026, 9, 26, 11, 0),
    });
    const lateNight = sp(2026, 9, 25, 23, 0);
    const slotId = (await cancelAppointment(db, s.org.id, tomorrow.id, { by: "customer", now: lateNight }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    expect(campaign.currentWave).toBe(0);
    expect(campaign.nextWaveAt).toEqual(sp(2026, 9, 26, 8, 0));
    await processDueCampaigns(db, sp(2026, 9, 26, 8, 1));
    expect(await db.$count(offers, eq(offers.campaignId, campaign.id))).toBe(WAVES[0].size);
  });
});

describe("reserva segura", () => {
  it("com cliques simultâneos, apenas um cliente fica com a vaga", async () => {
    const s = await scenario(12);
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    await processDueCampaigns(db, min(16));
    await processDueCampaigns(db, min(40));
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const all = await db.select().from(offers).where(eq(offers.campaignId, campaign.id));
    expect(all.length).toBeGreaterThan(5);

    const results = await Promise.all(all.map((o) => claimOffer(db, o.token, min(45))));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === "taken")).toHaveLength(all.length - 1);

    const active = await db
      .select()
      .from(appointments)
      .where(and(eq(appointments.barberId, s.lucas.id), eq(appointments.startsAt, SLOT), eq(appointments.status, "confirmed")));
    expect(active).toHaveLength(1);
    expect(active[0].source).toBe("recovery");
    expect(active[0].campaignId).toBe(campaign.id);
  });

  it("clicar duas vezes na mesma oferta não duplica", async () => {
    const s = await scenario();
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const [offer] = await db.select().from(offers).where(eq(offers.campaignId, campaign.id)).limit(1);
    const [a, b] = await Promise.all([claimOffer(db, offer.token, min(5)), claimOffer(db, offer.token, min(5))]);
    expect(a.ok && b.ok).toBe(true);
    expect(await db.$count(appointments, eq(appointments.campaignId, campaign.id))).toBe(1);
  });

  it("a constraint do banco impede sobreposição mesmo sem passar pela vaga", async () => {
    const s = await scenario();
    await expect(
      createAppointment(db, s.org.id, { barberId: s.lucas.id, serviceId: s.corte.id, customerId: s.pedro.id, startsAt: sp(2026, 9, 25, 16, 20) }),
    ).rejects.toThrow(/já tem atendimento/);
  });
});

describe("WhatsApp: respostas do cliente", () => {
  it("reserva com um toque no botão e avisa quem chegou atrasado", async () => {
    const s = await scenario();
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const sent = await db.select({ offer: offers, customer: customers }).from(offers)
      .innerJoin(customers, eq(customers.id, offers.customerId))
      .where(eq(offers.campaignId, campaign.id));
    const [winner, loser] = sent;

    const r1 = await handleInbound(db, { organizationId: s.org.id, phone: winner.customer.phone, buttonId: `book:${winner.offer.token}`, provider: "dev", now: min(3) });
    expect(r1).toBe("booked");
    const r2 = await handleInbound(db, { organizationId: s.org.id, phone: loser.customer.phone, buttonId: `book:${loser.offer.token}`, provider: "dev", now: min(4) });
    expect(r2).toBe("taken");

    const kinds = (await db.select().from(messages).where(eq(messages.direction, "out"))).map((m) => m.kind);
    expect(kinds).toContain("booking_confirmed");
    expect(kinds).toContain("slot_taken");

    // Quem perdeu pode entrar na lista de espera com um toque.
    const r3 = await handleInbound(db, { organizationId: s.org.id, phone: loser.customer.phone, buttonId: `waitlist:${loser.offer.token}`, provider: "dev", now: min(5) });
    expect(r3).toBe("waitlisted");
    expect(await db.$count(waitlistEntries, eq(waitlistEntries.customerId, loser.customer.id))).toBe(1);
  });

  it("botão de oferta de outra pessoa é ignorado", async () => {
    const s = await scenario();
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const [offer] = await db.select().from(offers).where(eq(offers.campaignId, campaign.id)).limit(1);
    const outcome = await handleInbound(db, { organizationId: s.org.id, phone: s.optedOut.phone, buttonId: `book:${offer.token}`, provider: "dev", now: min(3) });
    expect(outcome).toBe("ignored");
  });

  it("PARAR tira o cliente das próximas campanhas", async () => {
    const s = await scenario();
    expect(await handleInbound(db, { organizationId: s.org.id, phone: s.pedro.phone, text: "PARAR", provider: "dev", now: NOW })).toBe("opted_out");
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const ids = (await db.select().from(offers).where(eq(offers.campaignId, campaign.id))).map((o) => o.customerId);
    expect(ids).not.toContain(s.pedro.id);
  });
});

describe("lista de espera e confirmação", () => {
  it("quem está na lista de espera recebe primeiro, mesmo em cooldown", async () => {
    const s = await scenario(5);
    await addDefaultWaitlist(db, s.org.id, { customerId: s.joao.id, barberId: s.lucas.id }, NOW);
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const sent = await db.select().from(offers).where(eq(offers.campaignId, campaign.id));
    const joaoOffer = sent.find((o) => o.customerId === s.joao.id);
    expect(joaoOffer?.fromWaitlist).toBe(true);
    expect(sent).toHaveLength(WAVES[0].size + 1);

    const result = await claimOffer(db, joaoOffer!.token, min(2));
    expect(result.ok).toBe(true);
    const [appt] = await db.select().from(appointments).where(eq(appointments.customerId, s.joao.id)).orderBy(appointments.createdAt);
    expect(appt).toBeTruthy();
    const [entry] = await db.select().from(waitlistEntries).where(eq(waitlistEntries.customerId, s.joao.id));
    expect(entry.status).toBe("fulfilled");
  });

  it("pede confirmação antes e, se o cliente desiste, recupera a vaga", async () => {
    const s = await scenario(3);
    // O cliente que cancelaria precisa ter opt-in para receber o lembrete.
    await db.update(customers).set({ optedIn: true }).where(eq(customers.id, s.canceller.id));
    const at = sp(2026, 9, 25, 13, 30); // 2h30 antes das 16h
    expect(await sendConfirmationRequests(db, at)).toBe(1);
    expect(await sendConfirmationRequests(db, at)).toBe(0); // não reenvia

    const outcome = await handleInbound(db, {
      organizationId: s.org.id,
      phone: s.canceller.phone,
      buttonId: `cancel:${s.appt.id}`,
      provider: "dev",
      now: at,
    });
    expect(outcome).toBe("cancelled");
    const slots = await db.select().from(openSlots).where(eq(openSlots.sourceAppointmentId, s.appt.id));
    expect(slots).toHaveLength(1);
    expect(await db.$count(offers)).toBeGreaterThan(0);
  });
});

describe("modo sem agenda: barbeiro avisa pelo WhatsApp", () => {
  it("\"vagou 16h\" abre a vaga, chama clientes e avisa o barbeiro quando preencher", async () => {
    const s = await scenario(3);
    await db.update(barbers).set({ phone: "5511911112222" }).where(eq(barbers.id, s.rafael.id));
    const outcome = await handleInbound(db, { organizationId: s.org.id, phone: "5511911112222", text: "vagou 16h", provider: "dev", now: NOW });
    expect(outcome).toBe("barber_slot_opened");
    const [slot] = await db.select().from(openSlots).where(eq(openSlots.barberId, s.rafael.id));
    expect(slot.startsAt).toEqual(SLOT);
    expect(slot.origin).toBe("manual");
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slot.id));
    const [offer] = await db.select().from(offers).where(eq(offers.campaignId, campaign.id)).limit(1);
    await claimOffer(db, offer.token, min(5));
    const toBarber = await db.select().from(messages).where(eq(messages.phone, "5511911112222"));
    expect(toBarber.map((m) => m.kind)).toEqual(expect.arrayContaining(["barber_reply", "barber_notification"]));
  });

  it("responde com erro se o horário já está ocupado", async () => {
    const s = await scenario();
    await db.update(barbers).set({ phone: "5511911113333" }).where(eq(barbers.id, s.lucas.id));
    const outcome = await handleInbound(db, { organizationId: s.org.id, phone: "5511911113333", text: "livre 16h", provider: "dev", now: NOW });
    expect(outcome).toBe("barber_invalid");
  });
});

describe("assinatura e grupo de controle", () => {
  it("teste expirado sem assinatura pausa a campanha", async () => {
    const s = await scenario(3);
    await db.update(subscriptions).set({ trialEndsAt: new Date("2020-01-01") }).where(eq(subscriptions.organizationId, s.org.id));
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    expect(await db.$count(offers, eq(offers.campaignId, campaign.id))).toBe(0);
    expect(campaign.status).toBe("running");
    // Assinou: na próxima passada a campanha anda.
    await db.update(subscriptions).set({ status: "active" }).where(eq(subscriptions.organizationId, s.org.id));
    await processDueCampaigns(db, min(61));
    expect(await db.$count(offers, eq(offers.campaignId, campaign.id))).toBeGreaterThan(0);
  });

  it("clientes do grupo de controle nunca recebem ofertas", async () => {
    const s = await scenario(20);
    await db.update(organizations).set({ holdoutPercent: 50 }).where(eq(organizations.id, s.org.id));
    const slotId = (await cancelAppointment(db, s.org.id, s.appt.id, { by: "customer", now: NOW }))!;
    await processDueCampaigns(db, min(16));
    await processDueCampaigns(db, min(40));
    const [campaign] = await db.select().from(campaigns).where(eq(campaigns.openSlotId, slotId));
    const sent = await db.select().from(offers).where(eq(offers.campaignId, campaign.id));
    expect(sent.length).toBeGreaterThan(0);
    for (const o of sent) expect(isHoldout(o.customerId, 50)).toBe(false);
  });
});
