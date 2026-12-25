// Draait op de telefoon, ook als de pagina dicht is. Toont het bericht en opent de pagina bij een tik.
"use strict";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let bericht = {};
  try { bericht = e.data.json(); } catch {}
  // Safari trekt de toestemming in als er geen zichtbaar bericht komt, dus er komt altijd iets.
  e.waitUntil(self.registration.showNotification(bericht.titel ?? "De dijk is gewijzigd", {
    body: bericht.tekst ?? "Tik om te kijken", tag: bericht.kant ?? "dijk", renotify: true, icon: "icoon-192.png", lang: "nl",
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(vensters => vensters[0] ? vensters[0].focus() : self.clients.openWindow("./")));
});
