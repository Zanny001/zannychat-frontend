import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const component = fs.readFileSync(new URL('../components/ChatListItem.js', import.meta.url), 'utf8');

test('inbox conversations use a compact accessible row instead of nested glass cards', () => {
  assert.ok(component.includes('Pressable'));
  assert.equal(component.includes('GlassCard'), false);
  assert.ok(component.includes('accessibilityRole="button"'));
  assert.ok(component.includes('accessibilityLabel='));
  assert.ok(component.includes('accessibilityHint='));
});

test('inbox rows preserve conversation actions, presence and unread state', () => {
  assert.ok(component.includes('onLongPress={onLongPressActions}'));
  assert.ok(component.includes('onOpenActions'));
  assert.ok(component.includes('online={isGroup ? undefined : participant.online}'));
  assert.ok(component.includes('unreadCount > 0'));
  assert.ok(component.includes('isFavorite'));
  assert.ok(component.includes('isMuted'));
});

test('conversation management is discoverable through a separate 44-point overflow control', () => {
  assert.match(component, /More actions for \$\{displayName\}/);
  assert.match(component, /width: 44/);
  assert.match(component, /height: 44/);
  assert.match(component, /accessibilityHint="Favorite, mute, archive or delete this chat"/);
});

test('unread badge foreground uses the semantic on-primary theme token', () => {
  assert.match(component, /color: colors\.onPrimary/);
  assert.equal(component.includes("color: '#FFFFFF'"), false);
});

test('inbox rows avoid implying encryption with decorative lock or globe glyphs', () => {
  assert.equal(component.includes('lock-closed-outline'), false);
  assert.equal(component.includes('globe-outline'), false);
});
