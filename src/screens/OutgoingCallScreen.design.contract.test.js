import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./OutgoingCallScreen.js', import.meta.url), 'utf8');

test('outgoing call invitation uses a restrained glow and compact centered action surface', () => {
  assert.ok(screen.includes('height: 300, borderRadius: 160'));
  assert.ok(screen.includes('maxWidth: 300'));
  assert.ok(screen.includes('width: 92, height: 92'));
});

test('outgoing call invitation uses a neutral call label without implying unverified encryption', () => {
  assert.ok(screen.includes('OUTGOING AUDIO CALL'));
  assert.ok(!screen.includes('Encrypted media transport'));
});

test('outgoing call footer reflects audio and video permission states accurately', () => {
  assert.ok(screen.includes("callType === 'video' ? 'Your microphone and camera stay off until the other person answers.' : 'Your microphone stays off until the other person answers.'"));
});
