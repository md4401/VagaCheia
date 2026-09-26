import type { DbOrTx } from "@/db";
import { messages, type MessageButton } from "@/db/schema";
import { devProvider } from "./dev-provider";
import type { MessagingProvider, OutboundMessage } from "./provider";
import { whatsappProvider } from "./whatsapp-provider";

export function getProvider(): MessagingProvider {
  return process.env.MESSAGING_PROVIDER === "whatsapp" ? whatsappProvider : devProvider;
}

export type SendInput = {
  organizationId: string;
  /** null quando o destinatário é um barbeiro */
  customerId: string | null;
  kind: string;
  message: OutboundMessage;
};

/** Envia e registra a mensagem. Falha de envio não lança: fica registrada com status "failed". */
export async function sendMessage(db: DbOrTx, input: SendInput, provider = getProvider()) {
  let providerMessageId: string | null = null;
  let error: string | null = null;
  try {
    ({ providerMessageId } = await provider.send(input.message));
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    console.error(`[messaging] falha ao enviar ${input.kind}:`, error);
  }
  const [row] = await db
    .insert(messages)
    .values({
      organizationId: input.organizationId,
      customerId: input.customerId,
      phone: input.message.to,
      direction: "out",
      kind: input.kind,
      body: input.message.body,
      buttons: input.message.buttons,
      provider: provider.name,
      providerMessageId,
      status: error ? "failed" : "sent",
      error,
    })
    .returning();
  return row;
}

export async function recordInbound(
  db: DbOrTx,
  input: { organizationId: string; customerId: string | null; phone: string; body: string; provider: string; providerMessageId?: string },
) {
  await db
    .insert(messages)
    .values({
      organizationId: input.organizationId,
      customerId: input.customerId,
      phone: input.phone,
      direction: "in",
      kind: "reply",
      body: input.body,
      buttons: [] as MessageButton[],
      provider: input.provider,
      providerMessageId: input.providerMessageId ?? null,
      status: "received",
    })
    .onConflictDoNothing();
}
