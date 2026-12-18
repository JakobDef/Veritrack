/* global caches, self */

const messages = {
  task_assigned: "Dir wurde eine Aufgabe zugewiesen.",
  task_released: "Eine Aufgabe ist jetzt freigegeben.",
  task_due: "Eine Aufgabe ist bald fällig.",
  project_due: "Ein Projekt ist bald fällig.",
  session_started: "Du wurdest zu einer gemeinsamen Session dazugenommen.",
  payout_recorded: "In Veritrack wurde eine Auszahlung als bezahlt markiert.",
};

function clickDestination(value) {
  const fallback = new URL("/notifications", self.location.origin).href;
  if (typeof value !== "string" || value.length > 2000) return fallback;
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin || url.pathname !== "/push-open") return fallback;
    return url.href;
  } catch {
    return fallback;
  }
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    const data = event.data?.json();
    if (data && typeof data === "object") payload = data;
  } catch {
    // An unexpected payload can still open the inbox.
  }
  const body = typeof payload.kind === "string" && Object.hasOwn(messages, payload.kind)
    ? messages[payload.kind]
    : "Du hast eine neue Benachrichtigung.";
  const tag = typeof payload.tag === "string" && payload.tag.length <= 150 ? payload.tag : undefined;
  event.waitUntil((async () => {
    if (typeof payload.deviceId !== "string") return;
    const binding = await caches.match("/__veritrack/push-device", {
      cacheName: "veritrack-push-state-v1",
    }).catch(() => undefined);
    if (!binding || (await binding.text()) !== payload.deviceId) return;
    await self.registration.showNotification("Veritrack", {
      body,
      icon: "/icons/veritrack-192.png",
      tag,
      data: { url: clickDestination(payload.url) },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = clickDestination(event.notification.data?.url);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const exact = windows.find((client) => client.url === url);
    if (exact) {
      await exact.focus();
      return;
    }
    const app = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (app) {
      const updated = await app.navigate(url).catch(() => null);
      if (updated) {
        await updated.focus();
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
