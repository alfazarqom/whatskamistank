importScripts("./config/supabase.js?v=49b2f87d12feec7c44b463ddb927949448d3fdfb");

const SUPABASE_CONFIG = self.WHATSMISTANK_SUPABASE_CONFIG || {};
const SUPABASE_URL = String(SUPABASE_CONFIG.url || "").replace(/\/+$/, "");
const SUPABASE_KEY = String(SUPABASE_CONFIG.publishableKey || "");
const PUSH_ENDPOINT = SUPABASE_URL ? SUPABASE_URL + "/functions/v1/whatsmistank-push" : "";

const CACHE = "whatsmistank-shell-v7";
const EXTERNAL_ASSETS = [
  "https://cdn.tailwindcss.com/",
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"
];
const SHELL = [
  "./",
  "./index.html",
  "./config/supabase.js?v=49b2f87d12feec7c44b463ddb927949448d3fdfb",
  "./manifest.json",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    await Promise.all(EXTERNAL_ASSETS.map(async asset => {
      try {
        const response = await fetch(asset, { mode: "no-cors", cache: "reload" });
        if (response.ok || response.type === "opaque") await cache.put(asset, response);
      } catch {
        // Keep installation available even if a CDN cannot be reached.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter(key => key.startsWith("whatsmistank-") && key !== CACHE).map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;

  if (EXTERNAL_ASSETS.includes(url.href)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok || response.type === "opaque") await cache.put(request, response.clone());
      return response;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Always revalidate page navigations so an installed PWA does not stay
  // pinned to an old cached index.html after a deployment.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put("./index.html", response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request)) || caches.match("./index.html");
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      return caches.match("./index.html");
    }
  })());
});

function pushBase64UrlToBytes(value) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const raw = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}

async function syncPushSubscription(subscription) {
  if (!PUSH_ENDPOINT || !SUPABASE_KEY) throw new Error("Supabase configuration is missing");
  const response = await fetch(PUSH_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": SUPABASE_KEY },
    body: JSON.stringify({ action: "subscribe", subscription: subscription.toJSON() })
  });
  if (!response.ok) throw new Error("Push subscription sync failed: " + response.status);
}

self.addEventListener("pushsubscriptionchange", event => {
  event.waitUntil((async () => {
    if (!PUSH_ENDPOINT || !SUPABASE_KEY) return;
    if (event.oldSubscription?.endpoint) {
      await fetch(PUSH_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": SUPABASE_KEY },
        body: JSON.stringify({ action: "unsubscribe", endpoint: event.oldSubscription.endpoint })
      }).catch(() => {});
    }

    let subscription = event.newSubscription || await self.registration.pushManager.getSubscription();
    if (!subscription) {
      const configResponse = await fetch(PUSH_ENDPOINT, { headers: { "apikey": SUPABASE_KEY } });
      const config = await configResponse.json();
      if (!configResponse.ok || !config.publicKey) throw new Error("Push VAPID configuration unavailable");
      subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: pushBase64UrlToBytes(config.publicKey)
      });
    }
    await syncPushSubscription(subscription);
  })().catch(error => console.error("WhatsMistank subscription rotation failed:", error)));
});

self.addEventListener("push", event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "Pesan WhatsApp baru" };
  }

  const title = payload.title || "WhatsMistank";
  const options = {
    body: payload.body || "Pesan WhatsApp baru",
    icon: "./icon.svg",
    badge: "./icon.svg",
    tag: payload.tag || "whatsmistank-message",
    renotify: false,
    data: { url: payload.url || "./" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "./", self.registration.scope);

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        if ("navigate" in client) await client.navigate(target.href);
        return client.focus();
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(target.href);
  })());
});
