export function appUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** Link pessoal "Meus horários" do cliente. */
export function portalUrl(token: string) {
  return `${appUrl()}/c/${token}`;
}

/** Feed iCal somente-leitura da agenda de um barbeiro (Google/Apple Calendar). */
export function calendarFeedUrl(token: string) {
  return `${appUrl()}/api/calendar/${token}/agenda.ics`;
}
