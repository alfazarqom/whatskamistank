import test from 'node:test';
import assert from 'node:assert/strict';
import { getInteractiveReply, isButtonReply, isWithinCustomerServiceWindow } from '../supabase/functions/whatsmistank-interactive-reply/_shared/interactive-reply.mjs';

test('recognizes only WhatsApp interactive button replies', () => {
  assert.equal(isButtonReply({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'mulai_persiapan' } } }), true);
  assert.equal(isButtonReply({ type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'mulai_persiapan' } } }), false);
  assert.equal(isButtonReply({ type: 'text', text: { body: 'hello' } }), false);
});

test('routes only the three approved button IDs', () => {
  assert.match(getInteractiveReply('mulai_persiapan'), /^Baik, Nak\./);
  assert.match(getInteractiveReply('konsultasi_ustadz'), /^Baik, Nak\./);
  assert.match(getInteractiveReply('informasi_persiapan'), /Rp300\.000/);
  assert.equal(getInteractiveReply('unknown'), null);
});

test('accepts messages inside the 24-hour customer service window only', () => {
  const now = 1_800_000_000_000;
  assert.equal(isWithinCustomerServiceWindow(String(now / 1000), now), true);
  assert.equal(isWithinCustomerServiceWindow(String(now / 1000 - 86_400), now), true);
  assert.equal(isWithinCustomerServiceWindow(String(now / 1000 - 86_401), now), false);
  assert.equal(isWithinCustomerServiceWindow('invalid', now), false);
  assert.equal(isWithinCustomerServiceWindow(String(now / 1000 + 1), now), false);
});
