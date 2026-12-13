import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const modal = fs.readFileSync(new URL('./ConfirmActionModal.js', import.meta.url), 'utf8');

test('confirmation modal is accessible, theme-aware and safe for destructive actions', () => {
  assert.ok(modal.includes('<Modal transparent visible={Boolean(visible)}'));
  assert.ok(modal.includes('onRequestClose={onCancel}'));
  assert.ok(modal.includes('accessibilityViewIsModal'));
  assert.ok(modal.includes('accessibilityRole="button"'));
  assert.ok(modal.includes('accessibilityLabel={confirmLabel}'));
  assert.ok(modal.includes('colors.danger'));
  assert.ok(modal.includes('maxWidth: 420'));
});
