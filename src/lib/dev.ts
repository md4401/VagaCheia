/** O simulador de WhatsApp só existe fora de produção (ou se ligado explicitamente). */
export function devInboxEnabled() {
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_INBOX === "1";
}
