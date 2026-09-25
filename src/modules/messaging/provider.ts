import type { MessageButton } from "@/db/schema";

export type OutboundMessage = {
  to: string; // E.164 sem "+"
  body: string;
  buttons: MessageButton[];
  /**
   * Mensagens iniciadas pela barbearia (fora da janela de 24h do WhatsApp)
   * precisam de um template aprovado pela Meta.
   */
  template?: { name: string; params: string[] };
  /** phone_number_id da barbearia na Cloud API. */
  fromPhoneNumberId?: string | null;
};

export type SendResult = { providerMessageId: string };

export interface MessagingProvider {
  readonly name: string;
  send(message: OutboundMessage): Promise<SendResult>;
}
