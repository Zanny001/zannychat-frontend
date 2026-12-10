import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyExternalUrl } from './openExternalUrl.js';

test('classifies web destinations for browser opening', () => {
  assert.equal(classifyExternalUrl('https://example.com/help'), 'web');
  assert.equal(classifyExternalUrl('http://example.com'), 'web');
});

test('classifies email and phone destinations for operating-system handlers', () => {
  assert.equal(classifyExternalUrl('mailto:support@example.com'), 'system');
  assert.equal(classifyExternalUrl('tel:+2348000000000'), 'system');
});

test('rejects unsupported and empty schemes', () => {
  assert.equal(classifyExternalUrl('javascript:alert(1)'), null);
  assert.equal(classifyExternalUrl('file:///etc/passwd'), null);
  assert.equal(classifyExternalUrl(''), null);
  assert.equal(classifyExternalUrl(null), null);
});
