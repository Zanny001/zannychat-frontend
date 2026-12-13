import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const header = fs.readFileSync(new URL('./Header.js', import.meta.url), 'utf8');

test('shared header can render a theme-aware contact or group identity without changing existing callers', () => {
  assert.ok(header.includes('onTitlePress, avatar'));
  assert.ok(header.includes('<Avatar'));
  assert.ok(header.includes('imageUrl={avatar.imageUrl}'));
  assert.ok(header.includes('online={avatar.isGroup ? undefined : avatar.online}'));
  assert.ok(header.includes('isGroup={Boolean(avatar.isGroup)}'));
  assert.ok(header.includes('titleContentRow'));
});
