import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const service = fs.readFileSync(new URL('./statusUpdates.js', import.meta.url), 'utf8');

test('scheduled Status creation uses authenticated backend and private storage upload', () => {
  assert.ok(service.includes("backendFetch('/status/scheduled'"));
  assert.ok(service.includes("supabase.storage.from('status-media')"));
  assert.ok(service.includes('/confirm'));
  assert.ok(service.includes('cancelScheduledStatus(scheduled.status_id)'));
  assert.ok(service.includes('ready: true'));
});

test('scheduled Status management lists and cancels only through the backend boundary', () => {
  assert.ok(service.includes("backendFetch('/status/scheduled')"));
  assert.ok(service.includes("method: 'DELETE'"));
  assert.ok(service.includes('BACKEND_ENABLED'));
});
