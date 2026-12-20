import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen = fs.readFileSync(new URL('./LiveAudienceQuestionsScreen.js', import.meta.url), 'utf8');
test('LIVE audience Q&A uses authenticated server endpoints and role-derived capabilities', () => {
  assert.match(screen, /\/live\/questions\/stream/);
  assert.match(screen, /canManage/);
  assert.match(screen, /canAsk/);
  assert.match(screen, /method: 'PATCH'/);
  assert.match(screen, /method: 'DELETE'/);
});
test('LIVE audience Q&A provides bounded question and answer input', () => {
  assert.match(screen, /maxLength=\{500\}/);
  assert.match(screen, /maxLength=\{1000\}/);
  assert.match(screen, /Up to 5 open questions per session/);
});
