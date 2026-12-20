import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen = fs.readFileSync(new URL('./LiveAudienceQuestionsScreen.js', import.meta.url), 'utf8');
const service = fs.readFileSync(new URL('../services/liveInteractionService.js', import.meta.url), 'utf8');
test('LIVE audience Q&A uses the shared authenticated service and role-derived capabilities', () => {
  assert.match(service, /\/live\/questions\/stream/);
  assert.match(service, /askLiveQuestion/);
  assert.match(service, /updateLiveQuestion/);
  assert.match(service, /deleteLiveQuestion/);
  assert.match(screen, /canManage/);
  assert.match(screen, /canAsk/);
  assert.match(screen, /setInterval\(\(\) => load\(true\), 10000\)/);
  assert.match(screen, /clearInterval\(refresh\)/);
});
test('LIVE audience Q&A provides bounded question and answer input', () => {
  assert.match(screen, /maxLength=\{500\}/);
  assert.match(screen, /maxLength=\{1000\}/);
  assert.match(screen, /Up to 5 open questions per session/);
});
