// Popula uma barbearia de demonstração com 6 meses de histórico.
// Login: demo@vagacheia.com / demo1234 (dono) · lucas@vagacheia.com / demo1234 (barbeiro)
import "dotenv/config";

if (process.env.NODE_ENV === "production") {
  console.error("db:seed não roda com NODE_ENV=production — credenciais de demo não podem existir em produção.");
  process.exit(1);
}
import { sql as rawSql } from "drizzle-orm";
import { db, sql } from "../src/db";
import {
  appointments,
  barbers,
  campaigns,
  customers,
  offers,
  openSlots,
  organizations,
  services,
  subscriptions,
  users,
} from "../src/db/schema";
import { dateKey, zonedParts, zonedTime } from "../src/lib/time";
import { hashPassword } from "../src/modules/auth/password";
import { newToken } from "../src/modules/campaigns/engine";

const TZ = "America/Sao_Paulo";
const DAY = 86_400_000;
const now = new Date();

// RNG determinístico para o seed ser reprodutível.
let state = 42;
const rand = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));

const FIRST = ["Pedro", "Gabriel", "Rafael", "João", "Lucas", "Mateus", "Carlos", "André", "Bruno", "Diego", "Felipe", "Gustavo", "Henrique", "Igor", "Thiago", "Vinícius", "Leonardo", "Marcelo", "Otávio", "Paulo", "Renato", "Samuel", "Caio", "Daniel", "Eduardo", "Fábio", "Hugo", "Júlio", "Murilo", "Nicolas"];
const LAST = ["Silva", "Souza", "Oliveira", "Santos", "Lima", "Pereira", "Costa", "Almeida", "Ribeiro", "Carvalho", "Gomes", "Martins", "Rocha", "Dias", "Barbosa"];

async function main() {
  const existing = await db.execute(rawSql`SELECT 1 FROM organizations WHERE slug = 'barbearia-alfa'`);
  if ((existing as unknown as unknown[]).length) {
    console.log("Seed já aplicado (barbearia-alfa existe). Use npm run db:reset para recriar.");
    return;
  }

  const [org] = await db
    .insert(organizations)
    .values({ name: "Barbearia Alfa", slug: "barbearia-alfa", timezone: TZ, openHour: 9, closeHour: 20, workDays: [1, 2, 3, 4, 5, 6] })
    .returning();
  await db.insert(subscriptions).values({ organizationId: org.id, trialEndsAt: new Date(now.getTime() + 12 * DAY) });
  const barberRows = await db
    .insert(barbers)
    .values(
      [
        ["Lucas Ferreira", "5511911110001"],
        ["Rafael Moura", "5511911110002"],
        ["Matheus Prado", "5511911110003"],
      ].map(([name, phone]) => ({ organizationId: org.id, name, phone })),
    )
    .returning();
  const serviceRows = await db
    .insert(services)
    .values([
      { organizationId: org.id, name: "Corte", durationMin: 40, priceCents: 6000 },
      { organizationId: org.id, name: "Corte + Barba", durationMin: 60, priceCents: 8000 },
      { organizationId: org.id, name: "Barba", durationMin: 30, priceCents: 4000 },
      { organizationId: org.id, name: "Barboterapia", durationMin: 45, priceCents: 7000 },
    ])
    .returning();
  await db.insert(users).values({
    organizationId: org.id,
    name: "Dono da Barbearia Alfa",
    email: "demo@vagacheia.com",
    passwordHash: await hashPassword("demo1234"),
    role: "owner",
  });
  await db.insert(users).values({
    organizationId: org.id,
    name: "Lucas Ferreira",
    email: "lucas@vagacheia.com",
    passwordHash: await hashPassword("demo1234"),
    role: "barber",
    barberId: barberRows[0].id,
  });

  const customerRows = await db
    .insert(customers)
    .values(
      Array.from({ length: 480 }, (_, i) => ({
        organizationId: org.id,
        name: `${FIRST[i % FIRST.length]} ${pick(LAST)}`,
        phone: `55119${String(80000000 + i * 7919).slice(0, 8)}`,
        optedIn: rand() > 0.12,
        optedInAt: new Date(now.getTime() - 200 * DAY),
        createdAt: new Date(now.getTime() - 200 * DAY),
      })),
    )
    .returning();

  // Agenda em memória para não gerar sobreposição.
  const busy = new Map<string, [number, number][]>();
  const free = (barberId: string, s: Date, e: Date) =>
    !(busy.get(barberId) ?? []).some(([a, b]) => a < e.getTime() && b > s.getTime());
  const occupy = (barberId: string, s: Date, e: Date) => {
    const list = busy.get(barberId) ?? [];
    list.push([s.getTime(), e.getTime()]);
    busy.set(barberId, list);
  };
  const atLocal = (day: Date, hour: number, minute: number) => {
    const p = zonedParts(day, TZ);
    return zonedTime(p.year, p.month, p.day, hour, minute, TZ);
  };
  const isWorkDay = (d: Date) => org.workDays.includes(zonedParts(d, TZ).weekday);

  type Appt = typeof appointments.$inferInsert;
  const appts: Appt[] = [];
  const book = (a: Omit<Appt, "organizationId" | "endsAt" | "priceCents" | "serviceId"> & { serviceIdx: number }) => {
    const service = serviceRows[a.serviceIdx];
    const endsAt = new Date(a.startsAt.getTime() + service.durationMin * 60_000);
    if (!free(a.barberId, a.startsAt, endsAt)) return null;
    occupy(a.barberId, a.startsAt, endsAt);
    const { serviceIdx, ...rest } = a;
    void serviceIdx;
    const row: Appt = { ...rest, organizationId: org.id, serviceId: service.id, endsAt, priceCents: service.priceCents };
    appts.push(row);
    return row;
  };

  // Histórico: cada cliente tem ciclo, barbeiro e horário preferidos.
  const profiles = customerRows.map((c) => ({
    customer: c,
    cycle: between(14, 35),
    barber: rand() < 0.8 ? pick(barberRows) : null,
    hour: pick([9, 10, 11, 14, 15, 16, 17, 18, 19]),
    serviceIdx: rand() < 0.6 ? 0 : pick([1, 1, 2, 3]),
    lapsed: rand() < 0.15, // parou de vir há um tempo
  }));
  const todayKey = dateKey(now, TZ);
  for (const p of profiles) {
    let t = now.getTime() - between(150, 185) * DAY;
    const stop = p.lapsed ? now.getTime() - between(50, 90) * DAY : now.getTime() + 21 * DAY;
    while (t < stop) {
      let day = new Date(t);
      while (!isWorkDay(day)) day = new Date(day.getTime() + DAY);
      const startsAt = atLocal(day, Math.min(19, p.hour + between(-1, 1)), pick([0, 0, 30]));
      const barberId = (p.barber ?? pick(barberRows)).id;
      const past = startsAt < now;
      if (past || dateKey(startsAt, TZ) >= todayKey) {
        book({
          barberId,
          customerId: p.customer.id,
          serviceIdx: p.serviceIdx,
          startsAt,
          status: past ? (rand() < 0.04 ? "no_show" : "completed") : "scheduled",
          createdAt: new Date(startsAt.getTime() - between(1, 10) * DAY),
        });
      }
      t += (p.cycle + between(-3, 4)) * DAY;
    }
  }

  // Recuperações dos últimos meses (para o gráfico e as métricas).
  const recoveries: { appt: Appt; createdAt: Date; filled: boolean; kind: "reactivation" | "advance" }[] = [];
  for (let daysAgo = 170; daysAgo >= 0; daysAgo--) {
    const day = new Date(now.getTime() - daysAgo * DAY);
    if (!isWorkDay(day)) continue;
    // Volume crescente: o produto "aprende" e a base de opt-in cresce.
    const perDay = daysAgo > 120 ? between(0, 1) : daysAgo > 60 ? between(1, 2) : between(1, 3);
    for (let i = 0; i < perDay; i++) {
      const startsAt = atLocal(day, between(10, 19), pick([0, 30]));
      if (daysAgo === 0 && startsAt > now) continue;
      const p = pick(profiles);
      const filled = rand() < 0.74;
      const appt = book({
        barberId: pick(barberRows).id,
        customerId: filled ? p.customer.id : null,
        serviceIdx: pick([0, 0, 1, 2, 3]),
        startsAt,
        status: filled ? "completed" : "cancelled",
        source: filled ? "recovery" : "manual",
        createdAt: new Date(startsAt.getTime() - between(40, 200) * 60_000),
      });
      if (appt) recoveries.push({ appt, createdAt: new Date(startsAt.getTime() - between(90, 300) * 60_000), filled, kind: rand() < 0.45 ? "reactivation" : "advance" });
    }
  }

  // Grava em lotes.
  for (let i = 0; i < appts.length; i += 500) await db.insert(appointments).values(appts.slice(i, i + 500));

  const insertedRecovered = await db.execute(rawSql`SELECT id, starts_at, customer_id, barber_id, service_id, price_cents, ends_at, status
    FROM appointments WHERE organization_id = ${org.id} AND (source = 'recovery' OR (status = 'cancelled' AND customer_id IS NULL))`);
  const byKey = new Map((insertedRecovered as unknown as { id: string; starts_at: Date; barber_id: string }[]).map((r) => [`${r.barber_id}|${new Date(r.starts_at).toISOString()}`, r.id]));

  for (const r of recoveries) {
    const apptId = byKey.get(`${r.appt.barberId}|${r.appt.startsAt.toISOString()}`);
    if (!apptId) continue;
    const [slot] = await db
      .insert(openSlots)
      .values({
        organizationId: org.id,
        barberId: r.appt.barberId,
        serviceId: r.appt.serviceId,
        startsAt: r.appt.startsAt,
        endsAt: r.appt.endsAt,
        priceCents: r.appt.priceCents!,
        origin: "cancellation",
        status: r.filled ? "filled" : "expired",
        filledAppointmentId: r.filled ? apptId : null,
        createdAt: r.createdAt,
        filledAt: r.filled ? new Date(r.createdAt.getTime() + between(8, 70) * 60_000) : null,
      })
      .returning();
    const [campaign] = await db
      .insert(campaigns)
      .values({
        organizationId: org.id,
        openSlotId: slot.id,
        status: r.filled ? "filled" : "expired",
        currentWave: between(1, 3),
        createdAt: r.createdAt,
        endedAt: slot.filledAt ?? r.appt.startsAt,
      })
      .returning();
    const candidates = new Set<string>();
    while (candidates.size < between(3, 9)) candidates.add(pick(profiles).customer.id);
    if (r.filled) candidates.add(r.appt.customerId!);
    await db.insert(offers).values(
      [...candidates].map((customerId) => {
        const accepted = r.filled && customerId === r.appt.customerId;
        return {
          organizationId: org.id,
          campaignId: campaign.id,
          customerId,
          wave: 1,
          score: Math.round((0.55 + rand() * 0.4) * 1000) / 1000,
          recoveryKind: accepted ? r.kind : pick(["reactivation", "advance"] as const),
          token: newToken(),
          status: accepted ? ("accepted" as const) : ("expired" as const),
          sentAt: r.createdAt,
          clickedAt: accepted || rand() < 0.2 ? new Date(r.createdAt.getTime() + 5 * 60_000) : null,
          respondedAt: accepted ? slot.filledAt : null,
        };
      }),
    );
    if (r.filled) {
      await db.execute(rawSql`UPDATE appointments SET campaign_id = ${campaign.id}, recovery_kind = ${r.kind},
        created_at = ${slot.filledAt!.toISOString()}::timestamptz WHERE id = ${apptId}`);
    }
  }

  console.log(`Seed ok: ${customerRows.length} clientes, ${appts.length} atendimentos, ${recoveries.length} vagas históricas.`);
  console.log("Login dono: demo@vagacheia.com / demo1234 · barbeiro: lucas@vagacheia.com / demo1234");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
