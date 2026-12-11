import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const service = fs.readFileSync(new URL('./statusUpdates.js', import.meta.url), 'utf8');

test('Status translation uses the authenticated AI backend and bounded text', () => {
  assert.ok(service.includes("backendFetch('/ai/translate'"));
  assert.ok(service.includes("targetLanguage = 'English'"));
  assert.ok(service.includes('text.length > 4000'));
  assert.ok(service.includes('response?.translated'));
  assert.ok(service.includes('Status translation requires an authenticated backend connection'));
});
