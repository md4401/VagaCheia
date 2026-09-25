import { createHmac, timingSafeEqual } from "node:crypto";

export function verifySignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(header.slice(7), "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type ParsedInbound = {
  phoneNumberId: string;
  from: string;
  messageId: string;
  buttonId: string | null;
  text: string | null;
};
export type ParsedStatus = { messageId: string; status: string; error: string | null };

type WebhookMessage = {
  from: string;
  id: string;
  type: string;
  text?: { body?: string };
  button?: { payload?: string; text?: string };
  interactive?: { button_reply?: { id?: string; title?: string } };
};

type WebhookBody = {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        messages?: WebhookMessage[];
        statuses?: { id: string; status: string; errors?: { title?: string }[] }[];
      };
    }[];
  }[];
};

/** Extrai respostas e status de entrega do payload da WhatsApp Cloud API. */
export function parseWebhook(body: unknown) {
  const inbound: ParsedInbound[] = [];
  const statuses: ParsedStatus[] = [];
  for (const entry of (body as WebhookBody)?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!value || !phoneNumberId) continue;
      for (const m of value.messages ?? []) {
        inbound.push({
          phoneNumberId,
          from: m.from,
          messageId: m.id,
          // Template com quick reply → "button"; mensagem interativa → "interactive".
          buttonId: m.button?.payload ?? m.interactive?.button_reply?.id ?? null,
          text: m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? null,
        });
      }
      for (const s of value.statuses ?? []) {
        statuses.push({ messageId: s.id, status: s.status, error: s.errors?.[0]?.title ?? null });
      }
    }
  }
  return { inbound, statuses };
}
