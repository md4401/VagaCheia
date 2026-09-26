import { describe, expect, it } from "vitest";
import { nextSendTime } from "@/lib/send-window";
import { dateKey, dayRange, formatTime, zonedParts, zonedTime } from "@/lib/time";
import { normalizePhone, formatMoney } from "@/lib/format";

const TZ = "America/Sao_Paulo";

describe("tempo", () => {
  it("converte horário local para UTC e volta", () => {
    const d = zonedTime(2026, 9, 25, 16, 0, TZ);
    expect(d.toISOString()).toBe("2026-09-25T19:00:00.000Z");
    expect(zonedParts(d, TZ)).toMatchObject({ hour: 16, day: 25, weekday: 5 });
    expect(formatTime(d, TZ)).toBe("16:00");
  });

  it("calcula o dia local", () => {
    const { start, end } = dayRange(new Date("2026-09-26T01:00:00Z"), TZ); // 22h do dia 25 em SP
    expect(start.toISOString()).toBe("2026-09-25T03:00:00.000Z");
    expect(end.toISOString()).toBe("2026-09-26T03:00:00.000Z");
    expect(dateKey(new Date("2026-09-26T01:00:00Z"), TZ)).toBe("2026-09-25");
  });

  it("respeita a janela de envio", () => {
    const org = { timezone: TZ, sendFromHour: 8, sendUntilHour: 21 };
    const inside = zonedTime(2026, 9, 25, 13, 0, TZ);
    expect(nextSendTime(inside, org)).toEqual(inside);
    expect(nextSendTime(zonedTime(2026, 9, 25, 22, 30, TZ), org)).toEqual(zonedTime(2026, 9, 26, 8, 0, TZ));
    expect(nextSendTime(zonedTime(2026, 9, 25, 6, 0, TZ), org)).toEqual(zonedTime(2026, 9, 25, 8, 0, TZ));
  });
});

describe("formatação", () => {
  it("normaliza telefones brasileiros", () => {
    expect(normalizePhone("(11) 99999-0000")).toBe("5511999990000");
    expect(normalizePhone("+55 11 99999-0000")).toBe("5511999990000");
    expect(normalizePhone("123")).toBeNull();
  });
  it("formata dinheiro", () => {
    expect(formatMoney(6000)).toBe("R$ 60");
    expect(formatMoney(6050)).toBe("R$ 60,50");
  });
});
