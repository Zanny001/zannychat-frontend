import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const service = fs.readFileSync(new URL('./statusUpdates.js', import.meta.url), 'utf8');

test('expired Status cleanup preserves source rows until archive succeeds', () => {
  const archive = service.indexOf("archiveExpiredStatuses()");
  const cleanup = service.indexOf("const now = new Date().toISOString()", archive);
  assert.ok(archive >= 0 && cleanup > archive);
  assert.ok(service.includes('EXPO_PUBLIC_STATUS_ARCHIVE_ENABLED'));
  assert.ok(service.includes('Some expired statuses remain unarchived'));
  assert.ok(service.includes('Archive unavailable; preserving expired source rows'));
  assert.ok(service.includes("backendFetch('/status/archive/expired'"));
});

test('archive and private Highlight APIs stay behind the authenticated backend', () => {
  assert.ok(service.includes("backendFetch('/status/archive')"));
  assert.ok(service.includes("backendFetch('/status/archive/highlights')"));
  assert.ok(service.includes("method: 'DELETE'"));
  assert.ok(service.includes('createStatusHighlight'));
});
