import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const sheet = fs.readFileSync(new URL('./ActionSheet.js', import.meta.url), 'utf8');
const chat = fs.readFileSync(new URL('../screens/ChatScreen.js', import.meta.url), 'utf8');

test('attachment action sheet offers an adaptive, accessible icon-grid variant without changing list defaults', () => {
  assert.ok(sheet.includes("variant = 'list'"));
  assert.ok(sheet.includes('const { width: viewportWidth } = useWindowDimensions()'));
  assert.ok(sheet.includes('const gridColumns = viewportWidth >= 760 ? 4 : viewportWidth >= 420 ? 3 : 2'));
  assert.ok(sheet.includes("variant === 'grid'"));
  assert.ok(sheet.includes('styles.gridOptions'));
  assert.ok(sheet.includes('accessibilityRole="button"'));
  assert.ok(chat.includes('variant="grid"'));
});
