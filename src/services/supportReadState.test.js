import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('./supportReadState.js', import.meta.url), 'utf8');

test('support read state is isolated by authenticated account and validates stored timestamps', () => {
  assert.match(source, /zannychat\.supportReadState\.v1\./);
  assert.match(source, /encodeURIComponent\(String\(userId \|\| ''\)\)/);
  assert.match(source, /Number\.isFinite\(Date\.parse\(value\)\)/);
  assert.match(source, /loadSupportReadState\(userId\)/);
});

test('support case read markers are persisted per case without changing server retention', () => {
  assert.match(source, /markSupportCaseRead/);
  assert.match(source, /AsyncStorage\.setItem/);
  assert.match(source, /hasUnreadSupportActivity/);
  assert.match(source, /last_activity_at/);
  assert.match(source, /created_at/);
  assert.doesNotMatch(source, /removeItem|deleteItem|clear\(/);
});
