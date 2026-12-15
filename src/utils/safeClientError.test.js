import test from 'node:test';
import assert from 'node:assert/strict';
import { getSafeClientErrorSummary } from './safeClientError.js';

test('summarizes errors while redacting credentials and personal identifiers', () => {
  const summary = getSafeClientErrorSummary({ name: 'TypeError', message: 'Failed for john@example.com at https://private.example/path with Bearer secret-token and id 123456789' });
  assert.match(summary, /^TypeError: Failed/);
  assert.match(summary, /\[email\]/);
  assert.match(summary, /\[url\]/);
  assert.match(summary, /Bearer \[redacted\]/);
  assert.match(summary, /\[number\]/);
  assert.doesNotMatch(summary, /john@example.com|secret-token|private\.example|123456789/);
});

test('handles missing errors and bounds displayed messages', () => {
  assert.equal(getSafeClientErrorSummary(null), 'Error: Unknown application error');
  assert.ok(getSafeClientErrorSummary({ message: 'x'.repeat(500) }).length <= 227);
});
