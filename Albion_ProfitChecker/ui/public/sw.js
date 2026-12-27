// Shows the Islands reminders the server sends, also while the site is closed. Nothing else: it
// keeps no pages and answers no requests.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // unreadable: the browser still wants something shown
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Blackmarket Reader", { body: message.body || "Something on your islands is ready.", icon: "/apple-touch-icon.png", data: { url: message.url || "/islands" } })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/islands", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => {
      const there = open.find((c) => new URL(c.url).pathname === target.pathname);
      return there ? there.focus() : self.clients.openWindow(target.href);
    })
  );
});
