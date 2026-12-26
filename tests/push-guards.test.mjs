import test from "node:test";
import assert from "node:assert/strict";
import { allowedPushEndpoint, validPushSubscription, createRateLimiter, runInBatches } from "../supabase/functions/whatsmistank-push/_shared/push-guards.mjs";

test("accepts only HTTPS FCM endpoints without credentials", () => {
  assert.equal(allowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(allowedPushEndpoint("https://evil.example/fcm/send/abc"), false);
  assert.equal(allowedPushEndpoint("https://user:pass@fcm.googleapis.com/x"), false);
  assert.equal(allowedPushEndpoint("http://fcm.googleapis.com/x"), false);
});

test("validates endpoint and Web Push key material", () => {
  assert.equal(validPushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "A".repeat(65), auth: "B".repeat(24) } }), true);
  assert.equal(validPushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "short", auth: "B".repeat(24) } }), false);
});

test("rate limiter permits only the configured number of requests per window", () => {
  let now = 1000;
  const limit = createRateLimiter({ max: 2, windowMs: 1000, now: () => now });
  assert.equal(limit("client-a"), true);
  assert.equal(limit("client-a"), true);
  assert.equal(limit("client-a"), false);
  now = 2001;
  assert.equal(limit("client-a"), true);
});

test("batch runner continues after an individual subscription fails", async () => {
  const completed = [];
  const results = await runInBatches([1, 2, 3], 2, async value => {
    completed.push(value);
    if (value === 2) throw new Error("offline");
    return value * 10;
  });
  assert.deepEqual(completed, [1, 2, 3]);
  assert.deepEqual(results.map(result => result.status), ["fulfilled", "rejected", "fulfilled"]);
});
