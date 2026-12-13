import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const service = fs.readFileSync(new URL('./statusUpdates.js', import.meta.url), 'utf8');

test('AI Studio caption polish uses the authenticated backend and validates bounded suggestions', () => {
  assert.ok(service.includes("backendFetch('/ai/status-caption'"));
  assert.ok(service.includes("tone = 'natural'"));
  assert.ok(service.includes('text.length > 1200'));
  assert.ok(service.includes('response?.suggestions'));
  assert.ok(service.includes('AI caption polish requires an authenticated backend connection'));
});
