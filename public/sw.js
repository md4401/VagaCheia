// Service worker mínimo: só existe para receber push do navegador (ver
// VAPID_PUBLIC_KEY no README). Não faz cache/offline de propósito — o app
// depende de dados sempre atuais.
self.addEventListener("push", (event) => {
  let payload = { title: "VagaCheia", body: "" };
  try {
    if (event.data) payload = event.data.json();
  } catch {
    // ignora payload malformado
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || "VagaCheia", {
      body: payload.body || "",
      data: { url: payload.url || "/app" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/app";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.includes(url) && "focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
