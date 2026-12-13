import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./OutgoingCallScreen.js', import.meta.url), 'utf8');

test('outgoing call invitation uses a restrained glow and compact centered action surface', () => {
  assert.ok(screen.includes('height: 220, borderRadius: 140'));
  assert.ok(screen.includes('maxWidth: 280'));
  assert.ok(screen.includes('width: 80, height: 80'));
});

test('outgoing call invitation describes privacy without overstating transport encryption', () => {
  assert.ok(screen.includes('Private call invitation'));
  assert.ok(!screen.includes('Encrypted media transport'));
});

test('outgoing call footer reflects audio and video permission states accurately', () => {
  assert.ok(screen.includes("callType === 'video' ? 'Your microphone and camera stay off until the other person answers.' : 'Your microphone stays off until the other person answers.'"));
});
