import { describe, expect, it } from "vitest";
import { parseSlotCommand } from "@/modules/barber-commands/parse";

const services = [
  { id: "corte", name: "Corte" },
  { id: "combo", name: "Corte + Barba" },
  { id: "barba", name: "Barba" },
];

describe("comando de vaga do barbeiro", () => {
  it.each([
    ["vagou 16h", { dayOffset: 0, hour: 16, minute: 0, serviceId: null }],
    ["Vagou às 16:30", { dayOffset: 0, hour: 16, minute: 30, serviceId: null }],
    ["livre amanhã 10h30 barba", { dayOffset: 1, hour: 10, minute: 30, serviceId: "barba" }],
    ["abriu hoje 9 horas corte + barba", { dayOffset: 0, hour: 9, minute: 0, serviceId: "combo" }],
    ["cancelou o das 18", { dayOffset: 0, hour: 18, minute: 0, serviceId: null }],
    ["vaga depois de amanhã 14h corte", { dayOffset: 2, hour: 14, minute: 0, serviceId: "corte" }],
  ])("%s", (text, expected) => {
    expect(parseSlotCommand(text, services)).toEqual(expected);
  });

  it("ignora mensagens que não são aviso de vaga", () => {
    expect(parseSlotCommand("bom dia 10h", services)).toBeNull();
    expect(parseSlotCommand("vagou", services)).toBeNull();
    expect(parseSlotCommand("vagou 27h", services)).toBeNull();
  });
});
