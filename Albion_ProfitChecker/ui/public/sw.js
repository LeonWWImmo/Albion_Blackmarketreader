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
    self.registration.showNotification(message.title || "Blackmarket Reader", {
      body: message.body || "Something on your islands is ready.",
      icon: message.icon || "/apple-touch-icon.png",
      image: message.image,
      tag: message.tag || "islands",
      renotify: true, // the same islands again: ring once more
      requireInteraction: true, // stays on screen until it is clicked or closed
      vibrate: [250, 120, 250, 120, 500],
      actions: [{ action: "open", title: "Open my islands" }],
      data: { url: message.url || "/islands?reminders" }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/islands?reminders", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (open) => {
      const there = open.find((c) => new URL(c.url).pathname === target.pathname);
      if (!there) return self.clients.openWindow(target.href);
      there.postMessage({ show: "reminders", url: target.pathname + target.search });
      return there.focus();
    })
  );
});
