import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const row = fs.readFileSync(new URL('./ChatMessageRow.js', import.meta.url), 'utf8');

test('chat timeline date separators use an accessible semantic surface with balanced dividers', () => {
  assert.ok(row.includes('accessibilityRole="text"'));
  assert.ok(row.includes('accessibilityLabel={item.label}'));
  assert.ok(row.includes('colors.surface'));
  assert.ok(row.includes('colors.borderSubtle || colors.border'));
  assert.ok(row.includes('marginVertical: spacing.md'));
});
