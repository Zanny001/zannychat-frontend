import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const incoming = fs.readFileSync(new URL('./IncomingCallScreen.js', import.meta.url), 'utf8');
const outgoing = fs.readFileSync(new URL('./OutgoingCallScreen.js', import.meta.url), 'utf8');

test('incoming private call exposes native answer failures and keeps retry available', () => {
  assert.ok(incoming.includes("const [answerError, setAnswerError] = useState('')"));
  assert.ok(incoming.includes('ZannyChat could not answer this call.'));
  assert.ok(incoming.includes('setBusy(false)'));
  assert.ok(incoming.includes('accessibilityRole="alert"'));
  assert.ok(incoming.includes('You can try again if it is still ringing.'));
});

test('incoming private call announces the changing ring countdown accessibly', () => {
  assert.ok(incoming.includes('accessibilityLiveRegion="polite"'));
  assert.ok(incoming.includes("remaining > 0 ? `Ringing · ${remaining}s` : 'Call expired'"));
});

test('outgoing private call presents a truthful ringing state without an indefinite loading spinner', () => {
  assert.ok(outgoing.includes("useState(callType === 'video' ? 'Ringing with video…' : 'Ringing…')"));
  assert.ok(outgoing.includes('accessibilityLiveRegion="polite"'));
  assert.ok(outgoing.includes('statusIndicator'));
  assert.ok(!outgoing.includes('<ActivityIndicator size="small" color={colors.accent} style={{ marginTop: 18 }} />'));
});

test('incoming answer and decline controls retain generous touch targets', () => {
  assert.ok(incoming.includes('width: 92, height: 92'));
  assert.ok(incoming.includes('compactAction: { width: 84, height: 84'));
  assert.ok(incoming.includes('accessibilityLabel="Answer call"'));
  assert.ok(incoming.includes('accessibilityLabel="Decline call"'));
});

test('outgoing cancellation remains clearly labelled and accessible', () => {
  assert.ok(outgoing.includes('accessibilityLabel="Cancel outgoing call"'));
  assert.ok(outgoing.includes('width: 92, height: 92'));
  assert.ok(outgoing.includes('compactCancelButton: { width: 84, height: 84'));
});


test('incoming private call immediately reconciles an already-expired invitation', () => {
  assert.ok(incoming.includes("const expiresAt = Date.parse(call.expires_at || '')"));
  assert.ok(incoming.includes("!Number.isFinite(expiresAt) || expiresAt <= Date.now()"));
  assert.ok(incoming.includes("updateCallStatus(call.id, 'missed')"));
});

test('outgoing private call reconciles stale accepted, terminal and expired initial states', () => {
  assert.ok(outgoing.includes("if (initialCall.status === 'accepted')"));
  assert.ok(outgoing.includes("if (initialCall.status !== 'ringing')"));
  assert.ok(outgoing.includes("const expiresAt = Date.parse(initialCall.expires_at || '')"));
  assert.ok(outgoing.includes("updateCallStatus(initialCall.id, 'missed')"));
});


test('incoming route restores an already-accepted native call into the active call screen', () => {
  assert.ok(incoming.includes("if (call.status === 'accepted')"));
  assert.ok(incoming.includes("navigation.replace('Call', { call, callType: call.call_type, isCaller: false, participantName, avatarColor, nativeCallId })"));
});
