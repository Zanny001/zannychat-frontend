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
