import { sql as rawSql } from "drizzle-orm";
import { db } from "@/db";
import { appointments, barbers, customers, organizations, services, subscriptions } from "@/db/schema";
import { zonedTime } from "@/lib/time";

export const TZ = "America/Sao_Paulo";

/** Instante no fuso de São Paulo. */
export function sp(y: number, m: number, d: number, h: number, min = 0) {
  return zonedTime(y, m, d, h, min, TZ);
}

export async function resetDb() {
  await db.execute(rawSql`TRUNCATE organizations RESTART IDENTITY CASCADE`);
}

export async function makeShop() {
  const [org] = await db
    .insert(organizations)
    .values({ name: "Barbearia Alfa", slug: `alfa-${Math.random().toString(36).slice(2, 8)}`, workDays: [1, 2, 3, 4, 5, 6] })
    .returning();
  await db.insert(subscriptions).values({ organizationId: org.id, trialEndsAt: new Date("2099-01-01") });
  const [lucas, rafael] = await db
    .insert(barbers)
    .values([
      { organizationId: org.id, name: "Lucas" },
      { organizationId: org.id, name: "Rafael" },
    ])
    .returning();
  const [corte, barba] = await db
    .insert(services)
    .values([
      { organizationId: org.id, name: "Corte", durationMin: 40, priceCents: 6000 },
      { organizationId: org.id, name: "Barba", durationMin: 30, priceCents: 4000 },
    ])
    .returning();
  return { org, lucas, rafael, corte, barba };
}

let phoneSeq = 0;
export async function makeCustomer(orgId: string, name: string, opts: { optedIn?: boolean } = {}) {
  phoneSeq++;
  const [c] = await db
    .insert(customers)
    .values({
      organizationId: orgId,
      name,
      phone: `55119${String(90000000 + phoneSeq).padStart(8, "0")}`,
      optedIn: opts.optedIn ?? true,
    })
    .returning();
  return c;
}

/** Histórico: visitas concluídas a cada `everyDays`, terminando `lastDaysAgo` antes de `now`. */
export async function addHistory(
  orgId: string,
  input: { customerId: string; barberId: string; serviceId: string; now: Date; everyDays: number; count: number; lastDaysAgo: number; hour?: number },
) {
  const rows = [];
  for (let i = 0; i < input.count; i++) {
    const daysAgo = input.lastDaysAgo + i * input.everyDays;
    const base = new Date(input.now.getTime() - daysAgo * 86_400_000);
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
      .format(base)
      .split("-")
      .map(Number);
    const startsAt = sp(p[0], p[1], p[2], input.hour ?? 16);
    rows.push({
      organizationId: orgId,
      barberId: input.barberId,
      serviceId: input.serviceId,
      customerId: input.customerId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 40 * 60_000),
      priceCents: 6000,
      status: "completed" as const,
    });
  }
  await db.insert(appointments).values(rows);
}
