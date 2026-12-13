import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./ChatScreen.js', import.meta.url), 'utf8');

test('chat header distinguishes private and group conversations', () => {
  assert.ok(screen.includes("eyebrow={display.isGroup ? 'GROUP CONVERSATION' : 'PRIVATE CONVERSATION'}"));
  assert.ok(screen.includes("title={display.participant?.name || (display.isGroup ? 'Group conversation' : '…')}"));
  assert.ok(screen.includes('avatar={{'));
  assert.ok(screen.includes('isGroup: Boolean(display.isGroup)'));
  assert.ok(screen.includes('online: SUPABASE_ENABLED ? peerOnline : Boolean(display.participant?.online)'));
  assert.ok(screen.includes('const subtitle = peerTyping'));
  assert.ok(screen.includes('display.memberCount ||'));
});


test('quick replies stay in a compact, bounded horizontal rail instead of stretching vertically', () => {
  assert.ok(screen.includes('style={styles.suggestionRail}'));
  assert.ok(screen.includes("height: 48, maxHeight: 48"));
  assert.ok(screen.includes("height: 44, minHeight: 44, maxHeight: 44"));
  assert.ok(screen.includes("alignItems: 'center', justifyContent: 'center'"));
});


test('quick reply chips meet the minimum accessible mobile touch height', () => {
  assert.ok(screen.includes("height: 44, minHeight: 44, maxHeight: 44"));
  assert.ok(screen.includes("height: 48, maxHeight: 48"));
});
