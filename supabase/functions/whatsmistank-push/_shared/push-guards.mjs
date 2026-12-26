export function allowedPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      (url.hostname === "fcm.googleapis.com" || url.hostname.endsWith(".fcm.googleapis.com"));
  } catch {
    return false;
  }
}

export function validPushSubscription(subscription) {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  return typeof endpoint === "string" && allowedPushEndpoint(endpoint) &&
    typeof p256dh === "string" && /^[A-Za-z0-9_-]{40,100}$/.test(p256dh) &&
    typeof auth === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(auth);
}

export function createRateLimiter({ max = 30, windowMs = 60_000, now = Date.now } = {}) {
  const clients = new Map();
  return key => {
    const time = now();
    const current = clients.get(key);
    if (!current || time - current.startedAt >= windowMs) {
      clients.set(key, { startedAt: time, count: 1 });
      for (const [client, state] of clients) {
        if (time - state.startedAt >= windowMs) clients.delete(client);
      }
      return true;
    }
    if (current.count >= max) return false;
    current.count += 1;
    return true;
  };
}

export async function runInBatches(items, batchSize, worker) {
  const results = [];
  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize);
    results.push(...await Promise.allSettled(batch.map(worker)));
  }
  return results;
}
