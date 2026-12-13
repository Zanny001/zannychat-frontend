import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const player = fs.readFileSync(new URL('./CallMiniPlayer.js', import.meta.url), 'utf8');

test('persistent call mini-player exposes accessible restore and end actions with host-aware wording', () => {
  assert.ok(player.includes('onPress={onRestore}'));
  assert.ok(player.includes('onEnd?.()'));
  assert.ok(player.includes("accessibilityLabel={call.endLabel || 'End call'}"));
  assert.ok(player.includes('Return to ${kind} with ${title}'));
  assert.ok(player.includes('isInterrupted'));
  assert.ok(player.includes('useSafeAreaInsets'));
  assert.ok(player.includes("call.endLabel === 'End room'"));
  assert.ok(player.includes('<ConfirmActionModal'));
  assert.ok(player.includes('title="End room for everyone?"'));
  assert.ok(player.includes('Keep room'));
});
