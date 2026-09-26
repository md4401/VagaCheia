import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { apiKeys, appointments, barbers, customers, offers, openSlots } from "@/db/schema";
import { authenticateApiKey, createApiKey, revokeApiKey } from "@/modules/integrations/api-keys";
import { importHistory } from "@/modules/integrations/history-import";
import { syncAppointment } from "@/modules/integrations/sync";
import { holdoutReport } from "@/modules/experiments/holdout";
import { makeCustomer, makeShop, resetDb, sp } from "./fixtures";

const NOW = sp(2026, 9, 25, 13, 0);
beforeEach(resetDb);

describe("API de integração", () => {
  it("autentica por chave e respeita revogação", async () => {
    const { org } = await makeShop();
    const key = await createApiKey(db, org.id, "Trinks");
    expect(await authenticateApiKey(db, `Bearer ${key}`)).toBe(org.id);
    expect(await authenticateApiKey(db, "Bearer vc_live_errada")).toBeNull();
    const [row] = await db.select().from(apiKeys);
    expect(row.keyPrefix).toBe(key.slice(0, 12));
    await revokeApiKey(db, org.id, row.id);
    expect(await authenticateApiKey(db, `Bearer ${key}`)).toBeNull();
  });

  it("cria, é idempotente e um cancelamento externo abre recuperação", async () => {
    const { org, corte } = await makeShop();
    for (let i = 0; i < 4; i++) await makeCustomer(org.id, `Cliente ${i}`);
    const item = {
      source: "trinks",
      external_id: "ag-123",
      starts_at: sp(2026, 9, 25, 16, 0),
      status: "scheduled" as const,
      barber: { external_id: "b-1", name: "Lucas" },
      service: { name: "Corte" },
      customer: { name: "Pedro Novo", phone: "(11) 97777-1234", opted_in: true },
    };
    const first = await syncAppointment(db, org.id, item, NOW);
    expect(first).toMatchObject({ ok: true, action: "created" });
    const again = await syncAppointment(db, org.id, item, NOW);
    expect(again).toMatchObject({ ok: true, action: "unchanged" });
    expect(await db.$count(appointments, eq(appointments.externalId, "ag-123"))).toBe(1);
    // Barbeiro casado por nome ganhou o id externo; serviço reaproveitado.
    const [lucas] = await db.select().from(barbers).where(eq(barbers.externalId, "b-1"));
    expect(lucas.name).toBe("Lucas");
    const [appt] = await db.select().from(appointments).where(eq(appointments.externalId, "ag-123"));
    expect(appt.serviceId).toBe(corte.id);

    const cancelled = await syncAppointment(db, org.id, { ...item, status: "cancelled" }, NOW);
    expect(cancelled).toMatchObject({ ok: true, action: "cancelled" });
    const [slot] = await db.select().from(openSlots).where(eq(openSlots.sourceAppointmentId, appt.id));
    expect(slot).toBeTruthy();
    expect(await db.$count(offers)).toBeGreaterThan(0);
  });

  it("recusa serviço desconhecido sem duração/preço e conflito de horário", async () => {
    const { org } = await makeShop();
    const r = await syncAppointment(db, org.id, {
      source: "x", external_id: "1", starts_at: sp(2026, 9, 25, 16), status: "scheduled",
      barber: { name: "Lucas" }, service: { name: "Platinado" },
    }, NOW);
    expect(r).toMatchObject({ ok: false });
    await syncAppointment(db, org.id, { source: "x", external_id: "2", starts_at: sp(2026, 9, 25, 16), status: "scheduled", barber: { name: "Lucas" }, service: { name: "Corte" } }, NOW);
    const clash = await syncAppointment(db, org.id, { source: "x", external_id: "3", starts_at: sp(2026, 9, 25, 16, 20), status: "scheduled", barber: { name: "Lucas" }, service: { name: "Corte" } }, NOW);
    expect(clash).toMatchObject({ ok: false, error: expect.stringContaining("conflito") });
  });

  it("importa histórico de planilha sem dar opt-in automaticamente", async () => {
    const { org } = await makeShop();
    const text = [
      "data;hora;cliente;telefone;barbeiro;serviço",
      "01/08/2026;16:00;Pedro Alves;(11) 99999-0001;Lucas;Corte",
      "29/08/2026;16h30;Pedro Alves;(11) 99999-0001;Lucas;Corte",
      "linha quebrada",
    ].join("\n");
    const r = await importHistory(db, org, text, NOW);
    expect(r).toMatchObject({ imported: 2, skipped: 1 });
    const [pedro] = await db.select().from(customers).where(eq(customers.phone, "5511999990001"));
    expect(pedro.optedIn).toBe(false);
    expect(await db.$count(appointments, eq(appointments.status, "completed"))).toBe(2);
    // Reimportar não duplica.
    await importHistory(db, org, text, NOW);
    expect(await db.$count(appointments)).toBe(2);
  });
});

describe("grupo de controle", () => {
  it("compara receita por cliente entre controle e tratamento", async () => {
    const { org } = await makeShop();
    const report = await holdoutReport(db, { id: org.id, holdoutPercent: 20, holdoutStartedAt: new Date(NOW.getTime() - 5 * 86_400_000) }, NOW);
    expect(report.days).toBe(5);
    expect(report.control.customers + report.treated.customers).toBe(0);
    expect(report.reliable).toBe(false);
  });
});

describe("relatório semanal", () => {
  it("envia uma vez na segunda às 8h para os donos", async () => {
    const { sendWeeklyReports } = await import("@/modules/email/weekly");
    const { users } = await import("@/db/schema");
    const { org } = await makeShop();
    await db.insert(users).values({ organizationId: org.id, name: "Dono", email: `dono-${org.id}@x.com`, passwordHash: "x", role: "owner" });
    expect(await sendWeeklyReports(db, sp(2026, 9, 28, 7, 0))).toBe(0); // segunda, antes das 8h
    expect(await sendWeeklyReports(db, sp(2026, 9, 28, 8, 5))).toBe(1);
    expect(await sendWeeklyReports(db, sp(2026, 9, 28, 9, 0))).toBe(0); // já enviado
    expect(await sendWeeklyReports(db, sp(2026, 10, 5, 8, 0))).toBe(1); // semana seguinte
  });
});
