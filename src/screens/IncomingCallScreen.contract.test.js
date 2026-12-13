import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('./IncomingCallScreen.js', import.meta.url), 'utf8');

test('incoming call exposes caller heading and accessible call type context', () => {
  assert.ok(source.includes('accessibilityRole="header"'));
  assert.ok(source.includes('accessibilityLabel={`${isVideo ? "Incoming video call" : "Incoming audio call"} from ${participantName}`}'));
});
