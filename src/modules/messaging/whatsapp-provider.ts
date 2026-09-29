import type { MessagingProvider, OutboundMessage } from "./provider";

const GRAPH_URL = "https://graph.facebook.com/v23.0";

function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} não configurada`);
  return value;
}

/** Monta o payload da WhatsApp Cloud API para uma mensagem. */
export function buildWhatsAppPayload(message: OutboundMessage) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to: message.to };
  if (message.template) {
    return {
      ...base,
      type: "template",
      template: {
        name: message.template.name,
        language: { code: "pt_BR" },
        components: [
          { type: "body", parameters: message.template.params.map((text) => ({ type: "text", text })) },
          // Os botões de resposta rápida do template devolvem esses payloads no webhook.
          ...message.buttons.map((button, index) => ({
            type: "button",
            sub_type: "quick_reply",
            index: String(index),
            parameters: [{ type: "payload", payload: button.id }],
          })),
        ],
      },
    };
  }
  if (message.buttons.length > 0) {
    return {
      ...base,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: message.body },
        action: {
          buttons: message.buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })),
        },
      },
    };
  }
  return { ...base, type: "text", text: { body: message.body, preview_url: true } };
}

/** Confere se o phone_number_id existe e pertence ao token configurado (WHATSAPP_TOKEN). */
export async function testWhatsAppConnection(phoneNumberId: string) {
  const response = await fetch(`${GRAPH_URL}/${phoneNumberId}?fields=display_phone_number,verified_name`, {
    headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}` },
  });
  const json = (await response.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; error?: { message?: string } };
  if (!response.ok) throw new Error(json.error?.message ?? `Erro ${response.status}`);
  return { displayPhoneNumber: json.display_phone_number ?? "?", verifiedName: json.verified_name ?? "?" };
}

export const whatsappProvider: MessagingProvider = {
  name: "whatsapp",
  async send(message) {
    const phoneNumberId = message.fromPhoneNumberId ?? env("WHATSAPP_PHONE_NUMBER_ID");
    const response = await fetch(`${GRAPH_URL}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildWhatsAppPayload(message)),
    });
    const json = (await response.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    if (!response.ok || !json.messages?.[0]?.id) {
      throw new Error(`WhatsApp API ${response.status}: ${json.error?.message ?? "resposta inesperada"}`);
    }
    return { providerMessageId: json.messages[0].id };
  },
};
