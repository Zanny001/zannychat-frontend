import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeLiveCaptionPacket } from './liveInteractionService.js';

test('LIVE caption decoder accepts only valid, unexpired room caption packets', () => {
  const text = 'Hello 👋 — welcome to LIVE';
  const expiresAt = Date.now() + 5000;
  const payload = new TextEncoder().encode(JSON.stringify({ v: 1, type: 'caption', text: encodeURIComponent(text), language: 'en-NG', expiresAt }));
  assert.deepEqual(decodeLiveCaptionPacket(payload, 'zanny.live.caption.v1'), { text, language: 'en-NG', expiresAt });
});

test('LIVE caption decoder rejects wrong topics, malformed packets and expired captions', () => {
  const expired = new TextEncoder().encode(JSON.stringify({ v: 1, type: 'caption', text: encodeURIComponent('expired'), language: 'und', expiresAt: Date.now() - 1 }));
  assert.equal(decodeLiveCaptionPacket(expired, 'zanny.live.feed.v1'), null);
  assert.equal(decodeLiveCaptionPacket(expired, 'zanny.live.caption.v1'), null);
  assert.equal(decodeLiveCaptionPacket(new Uint8Array([123, 125]), 'zanny.live.caption.v1'), null);
  assert.equal(decodeLiveCaptionPacket(new Uint8Array(2049), 'zanny.live.caption.v1'), null);
});
