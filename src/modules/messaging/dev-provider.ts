import { randomUUID } from "node:crypto";
import type { MessagingProvider } from "./provider";

/** Não envia nada: as mensagens ficam no banco e aparecem em /dev/inbox. */
export const devProvider: MessagingProvider = {
  name: "dev",
  async send() {
    return { providerMessageId: `dev-${randomUUID()}` };
  },
};
