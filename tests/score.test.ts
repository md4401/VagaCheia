import { describe, expect, it } from "vitest";
import { buildProfile, classifyRecovery, cycleScore, scoreCandidate, WEIGHTS } from "@/modules/ranking/score";
import { waitAfterWave, WAVES } from "@/modules/ranking/waves";
import { sp, TZ } from "./fixtures";

const DAY = 86_400_000;
const now = sp(2026, 9, 25, 13, 0); // sexta
const slot = { barberId: "lucas", serviceId: "corte", startsAt: sp(2026, 9, 25, 16, 0) };

function visits(count: number, everyDays: number, lastDaysAgo: number, barberId = "lucas", hour = 16) {
  return Array.from({ length: count }, (_, i) => {
    const t = new Date(now.getTime() - (lastDaysAgo + i * everyDays) * DAY);
    const d = new Date(t.toLocaleString("en-US", { timeZone: TZ }));
    return { startsAt: sp(d.getFullYear(), d.getMonth() + 1, d.getDate(), hour), barberId, serviceId: "corte" };
  });
}

describe("ranking", () => {
  it("pesos somam 1", () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });

  it("perfil usa a mediana dos intervalos", () => {
    const p = buildProfile(visits(5, 28, 10), now);
    expect(p.visits).toBe(5);
    expect(p.avgIntervalDays).toBeCloseTo(28, 0);
    expect(p.daysSinceLast).toBeGreaterThan(9.5);
  });

  it("curva do ciclo: baixa logo após o corte, máxima no vencimento", () => {
    expect(cycleScore(0.2)).toBeLessThan(0.2);
    expect(cycleScore(1)).toBe(1);
    expect(cycleScore(1.4)).toBe(1);
    expect(cycleScore(5)).toBeGreaterThan(0.5);
  });

  it("classifica cliente sumido como receita incremental", () => {
    expect(classifyRecovery({ visits: 4, avgIntervalDays: 28, daysSinceLast: 27 })).toBe("advance");
    expect(classifyRecovery({ visits: 4, avgIntervalDays: 28, daysSinceLast: 40 })).toBe("reactivation");
    expect(classifyRecovery({ visits: 4, avgIntervalDays: 20, daysSinceLast: 50 })).toBe("reactivation");
    expect(classifyRecovery({ visits: 0, avgIntervalDays: null, daysSinceLast: null })).toBe("reactivation");
  });

  it("cliente no ciclo, fiel ao barbeiro e ao horário ganha de quem cortou ontem", () => {
    const due = scoreCandidate({ visits: visits(6, 28, 27), offers: { sent: 0, accepted: 0 }, slot, now, timezone: TZ });
    const justCut = scoreCandidate({ visits: visits(6, 28, 2), offers: { sent: 0, accepted: 0 }, slot, now, timezone: TZ });
    const otherBarber = scoreCandidate({
      visits: visits(6, 28, 27, "rafael", 10),
      offers: { sent: 0, accepted: 0 },
      slot,
      now,
      timezone: TZ,
    });
    expect(due.score).toBeGreaterThan(justCut.score);
    expect(due.score).toBeGreaterThan(otherBarber.score);
    expect(due.breakdown.barber).toBe(1);
    expect(due.breakdown.hour).toBe(1);
  });

  it("quem ignora ofertas perde pontos", () => {
    const base = { visits: visits(6, 28, 27), slot, now, timezone: TZ };
    const responsive = scoreCandidate({ ...base, offers: { sent: 4, accepted: 3 } });
    const ignores = scoreCandidate({ ...base, offers: { sent: 6, accepted: 0 } });
    expect(responsive.score).toBeGreaterThan(ignores.score);
  });
});

describe("ondas", () => {
  it("usa a espera configurada quando há tempo", () => {
    expect(waitAfterWave(0, 300)).toBe(WAVES[0].waitMin);
  });
  it("comprime as esperas quando o horário está perto", () => {
    expect(waitAfterWave(0, 60)).toBeLessThan(WAVES[0].waitMin);
    expect(waitAfterWave(0, 60)).toBeGreaterThanOrEqual(5);
  });
  it("não há espera após a última onda", () => {
    expect(waitAfterWave(WAVES.length - 1, 300)).toBeNull();
  });
});
