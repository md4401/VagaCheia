// Saúde da integração de WhatsApp: se as últimas tentativas de envio falharam
// todas, a barbearia provavelmente nem percebeu — as ofertas simplesmente
// pararam de sair. Reaproveita o que já fica gravado em `messages` (ver
// sendMessage em modules/messaging/index.ts), sem precisar de contador novo.
import { and, desc, eq } from "drizzle-orm";
import type { DbOrTx } from "@/db";
import { messages } from "@/db/schema";

const CHECK_LAST_N = 5;

/** true quando as últimas tentativas de envio (pelo menos 2) falharam todas. */
export async function whatsappLooksBroken(db: DbOrTx, organizationId: string) {
  const recent = await db
    .select({ status: messages.status })
    .from(messages)
    .where(and(eq(messages.organizationId, organizationId), eq(messages.direction, "out"), eq(messages.provider, "whatsapp")))
    .orderBy(desc(messages.createdAt))
    .limit(CHECK_LAST_N);
  if (recent.length < 2) return false;
  return recent.every((m) => m.status === "failed");
}
