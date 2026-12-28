/* Atomica service worker.
 * Registered only after the user opts in to browser notifications.
 * Handles notification clicks and (when the backend provides a VAPID key
 * and a push subscription exists) Web Push payloads. Without a VAPID key
 * there is no background push — the app shows local notifications while
 * open and says so in the UI. Nothing is faked here.
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  const title = payload.title || "Atomica";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || "A gentle nudge from Aura.",
      tag: payload.id || payload.tag || "atomica-nudge",
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      })
  );
});
