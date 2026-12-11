import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStatusAudience, STATUS_AUDIENCES } from './statusAudience.js';

test('supports contacts and only-me audiences without recipient IDs', () => {
  assert.deepEqual(normalizeStatusAudience('contacts'), []);
  assert.deepEqual(normalizeStatusAudience('only_me'), []);
});

test('deduplicates selected audience IDs and trims malformed whitespace', () => {
  assert.deepEqual(normalizeStatusAudience('selected_contacts', [' alice ', 'bob', 'alice', '', null]), ['alice', 'bob']);
});

test('selected audience requires at least one recipient', () => {
  assert.throws(() => normalizeStatusAudience('selected_contacts', []), /at least one contact/);
});

test('rejects recipient IDs for non-selected audiences and unknown modes', () => {
  assert.throws(() => normalizeStatusAudience('contacts', ['alice']), /only valid/);
  assert.throws(() => normalizeStatusAudience('everyone'), /valid status audience/);
});

test('selected audience accepts circle-only selection but rejects circles for public or private audiences', () => {
  assert.deepEqual(normalizeStatusAudience('selected_contacts', [], ['circle-1']), []);
  assert.throws(() => normalizeStatusAudience('contacts', [], ['circle-1']), /only valid/);
  assert.throws(() => normalizeStatusAudience('selected_contacts', [], []), /at least one contact/);
});

test('public audience is accepted only as an explicit audience choice', () => {
  assert.ok(STATUS_AUDIENCES.includes('public'));
  assert.deepEqual(normalizeStatusAudience('public'), []);
});
