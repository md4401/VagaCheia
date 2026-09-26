// Analytics de produto via PostHog (API HTTP, sem SDK no servidor).
// Sem POSTHOG_KEY é no-op. Nunca bloqueia nem derruba o fluxo que chamou.

export function capture(distinctId: string, event: string, properties: Record<string, unknown> = {}) {
  const key = process.env.POSTHOG_KEY;
  if (!key) return;
  const host = (process.env.POSTHOG_HOST ?? "https://us.i.posthog.com").replace(/\/$/, "");
  void fetch(`${host}/capture/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: key, event, distinct_id: distinctId, properties: { ...properties, $lib: "vagacheia-server" } }),
  }).catch(() => {});
}
