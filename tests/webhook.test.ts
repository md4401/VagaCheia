import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildWhatsAppPayload } from "@/modules/messaging/whatsapp-provider";
import { parseWebhook, verifySignature } from "@/modules/inbound/whatsapp-webhook";
import { parseCustomerList } from "@/modules/customers/service";

const body = {
  entry: [
    {
      changes: [
        {
          value: {
            metadata: { phone_number_id: "123" },
            messages: [
              { from: "5511999990001", id: "wamid.1", type: "button", button: { payload: "book:abc", text: "Reservar 16:00" } },
              { from: "5511999990002", id: "wamid.2", type: "interactive", interactive: { button_reply: { id: "confirm:x", title: "Confirmo" } } },
              { from: "5511999990003", id: "wamid.3", type: "text", text: { body: "PARAR" } },
            ],
            statuses: [{ id: "wamid.out", status: "read" }],
          },
        },
      ],
    },
  ],
};

describe("webhook do WhatsApp", () => {
  it("valida a assinatura da Meta", () => {
    const raw = JSON.stringify(body);
    const sig = `sha256=${createHmac("sha256", "segredo").update(raw).digest("hex")}`;
    expect(verifySignature(raw, sig, "segredo")).toBe(true);
    expect(verifySignature(raw, sig, "outro")).toBe(false);
    expect(verifySignature(raw, null, "segredo")).toBe(false);
  });

  it("extrai botões de template, botões interativos, texto e status", () => {
    const { inbound, statuses } = parseWebhook(body);
    expect(inbound.map((m) => m.buttonId)).toEqual(["book:abc", "confirm:x", null]);
    expect(inbound[2].text).toBe("PARAR");
    expect(inbound[0].phoneNumberId).toBe("123");
    expect(statuses).toEqual([{ messageId: "wamid.out", status: "read", error: null }]);
  });

  it("monta template com payloads nos botões de resposta rápida", () => {
    const payload = buildWhatsAppPayload({
      to: "5511999990001",
      body: "x",
      buttons: [{ id: "book:abc", title: "Reservar 16:00" }],
      template: { name: "vaga_disponivel", params: ["Pedro", "hoje", "16:00"] },
    }) as { type: string; template: { components: { type: string; parameters: { payload?: string }[] }[] } };
    expect(payload.type).toBe("template");
    expect(payload.template.components[1].parameters[0].payload).toBe("book:abc");
  });
});

describe("importação de clientes", () => {
  it("aceita vírgula, ponto e vírgula e tab; ignora cabeçalho e linhas ruins", () => {
    const parsed = parseCustomerList("nome,telefone\nPedro Alves, (11) 99999-0001\nGabriel;11988880002\nJoão\t+55 11 97777-0003\nsem telefone");
    expect(parsed.filter((p) => "phone" in p)).toEqual([
      { name: "Pedro Alves", phone: "5511999990001" },
      { name: "Gabriel", phone: "5511988880002" },
      { name: "João", phone: "5511977770003" },
    ]);
    expect(parsed.filter((p) => "error" in p)).toHaveLength(1);
  });
});
