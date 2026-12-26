import test from "node:test";
import assert from "node:assert/strict";
import { buildWelcomePayload, getInteractiveReply, isButtonReply, isWithinCustomerServiceWindow, WELCOME_BUTTONS, WELCOME_TEXT } from "./interactive-reply.mjs";

test("welcome payload preserves approved opening copy and button IDs", () => {
  const payload = buildWelcomePayload("60123456789");
  assert.equal(payload.type, "interactive");
  assert.equal(payload.interactive.body.text, WELCOME_TEXT);
  assert.deepEqual(payload.interactive.action.buttons.map(x => x.reply.id), [
    "mulai_persiapan", "konsultasi_ustadz", "informasi_persiapan"
  ]);
  assert.deepEqual(payload.interactive.action.buttons.map(x => x.reply.title), [
    "Mulai Persiapan", "Konsultasi Ustadz", "Informasi Persiapan"
  ]);
  assert.ok(WELCOME_BUTTONS.every(x => x.title.length <= 20));
});

test("button reply routing uses stable IDs", () => {
  assert.equal(isButtonReply({type:"interactive",interactive:{type:"button_reply",button_reply:{id:"mulai_persiapan"}}}), true);
  assert.ok(getInteractiveReply("mulai_persiapan"));
  assert.ok(getInteractiveReply("konsultasi_ustadz"));
  assert.ok(getInteractiveReply("informasi_persiapan"));
  assert.equal(getInteractiveReply("unknown"), null);
});

test("customer service window accepts only timestamps within 24 hours", () => {
  const now = 1_800_000_000_000;
  assert.equal(isWithinCustomerServiceWindow(String(now / 1000), now), true);
  assert.equal(isWithinCustomerServiceWindow(String((now - 86400001) / 1000), now), false);
  assert.equal(isWithinCustomerServiceWindow("not-a-timestamp", now), false);
});
