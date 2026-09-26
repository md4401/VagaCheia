import { eq } from "drizzle-orm";
import { db } from "@/db";
import { readBodyLimited, tooLarge } from "@/lib/http";
import { messages, organizations } from "@/db/schema";
import { handleInbound } from "@/modules/inbound/handle";
import { parseWebhook, verifySignature } from "@/modules/inbound/whatsapp-webhook";

// Verificação do webhook na configuração do app da Meta.
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (
    url.searchParams.get("hub.mode") === "subscribe" &&
    process.env.WHATSAPP_VERIFY_TOKEN &&
    url.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN
  ) {
    return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request) {
  const raw = await readBodyLimited(req, 1_000_000);
  if (raw === null) return tooLarge();
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !verifySignature(raw, req.headers.get("x-hub-signature-256"), secret)) {
    return new Response("Invalid signature", { status: 401 });
  }
  const { inbound, statuses } = parseWebhook(JSON.parse(raw));

  for (const s of statuses) {
    await db.update(messages).set({ status: s.status, error: s.error }).where(eq(messages.providerMessageId, s.messageId));
  }
  for (const m of inbound) {
    // Idempotência: a Meta reenvia webhooks; mensagem já registrada é ignorada.
    const [seen] = await db.select({ id: messages.id }).from(messages).where(eq(messages.providerMessageId, m.messageId));
    if (seen) continue;
    const [org] = await db.select().from(organizations).where(eq(organizations.whatsappPhoneNumberId, m.phoneNumberId));
    if (!org) {
      console.warn(`[whatsapp] phone_number_id ${m.phoneNumberId} sem barbearia associada`);
      continue;
    }
    await handleInbound(db, {
      organizationId: org.id,
      phone: m.from,
      buttonId: m.buttonId,
      text: m.text,
      provider: "whatsapp",
      providerMessageId: m.messageId,
    });
  }
  // A Meta exige 200 rápido; erros acima derrubam a request e ela reenvia.
  return Response.json({ ok: true });
}
