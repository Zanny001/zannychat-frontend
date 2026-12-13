import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const incoming = fs.readFileSync(new URL('./IncomingCallScreen.js', import.meta.url), 'utf8');
const outgoing = fs.readFileSync(new URL('./OutgoingCallScreen.js', import.meta.url), 'utf8');
const active = fs.readFileSync(new URL('./CallScreen.js', import.meta.url), 'utf8');

test('incoming and outgoing private call screens share the Crown Aurora identity treatment', () => {
  for (const source of [incoming, outgoing]) {
    assert.ok(source.includes('brandLockup'));
    assert.ok(source.includes('VOICE, MADE PERSONAL'));
    assert.ok(source.includes('PRIVATE'));
    assert.ok(source.includes('avatarAuraOuter'));
    assert.ok(source.includes('avatarAuraInner'));
    assert.ok(source.includes('colors.primary'));
    assert.ok(source.includes('colors.accent || colors.primary'));
  }
});

test('private call invitation layouts scale down on compact viewports', () => {
  for (const source of [incoming, outgoing]) {
    assert.ok(source.includes('useWindowDimensions'));
    assert.ok(source.includes('viewportHeight < 650 || viewportWidth < 340'));
    assert.ok(source.includes('avatarStageCompact'));
    assert.ok(source.includes('identityEyebrowCompact'));
    assert.ok(source.includes('avatarAuraOuterCompact'));
    assert.ok(source.includes('compactLayout ? 76 : 112'));
  }
  assert.ok(incoming.includes('compactAction'));
  assert.ok(outgoing.includes('compactCancelButton'));
});

test('active private call uses the same identity stage and compact viewport treatment', () => {
  assert.ok(active.includes('PRIVATE AUDIO CALL'));
  assert.ok(active.includes('activeAvatarAuraOuter'));
  assert.ok(active.includes('activeAvatarAuraInner'));
  assert.ok(active.includes('compactCallViewport'));
  assert.ok(active.includes('activeAvatarSize'));
  assert.ok(active.includes('phasePill'));
  assert.ok(active.includes('Speaking now'));
});

test('incoming call state and microphone privacy reassurance remain accessible', () => {
  assert.ok(incoming.includes('accessibilityLiveRegion="polite"'));
  assert.ok(incoming.includes('accessibilityRole="alert"'));
  assert.ok(incoming.includes('Your microphone and camera activate only after you answer.'));
});

test('outgoing call state and cancellation remain accessible', () => {
  assert.ok(outgoing.includes('accessibilityLiveRegion="polite"'));
  assert.ok(outgoing.includes('accessibilityLabel="Cancel outgoing call"'));
  assert.ok(outgoing.includes('Your microphone stays off until the other person answers.'));
});
