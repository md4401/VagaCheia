export function appUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Link pessoal "Meus horários" do cliente. */
export function portalUrl(token: string) {
  return `${appUrl()}/c/${token}`;
}
