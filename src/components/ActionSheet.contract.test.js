import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const component = fs.readFileSync(new URL('./ActionSheet.js', import.meta.url), 'utf8');

test('action menus remain compact floating panels instead of full-screen sheets', () => {
  assert.match(component, /maxHeight: '68%'/);
  assert.match(component, /maxWidth: Platform\.OS === 'web' \? 420 : 520/);
  assert.match(component, /marginBottom: Platform\.OS === 'web' \? 0 : Math\.max\(12, insets\.bottom \+ 8\)/);
  assert.match(component, /borderBottomLeftRadius: radii\.lg/);
  assert.match(component, /borderBottomRightRadius: radii\.lg/);
  assert.match(component, /Platform\.OS === 'web' && styles\.webBackdrop/);
  assert.match(component, /webBackdrop: \{ justifyContent: 'center' \}/);
  assert.match(component, /maxWidth: Platform\.OS === 'web' \? 420 : 520/);
});

test('long action lists scroll inside the bounded menu without covering the full screen', () => {
  assert.match(component, /<ScrollView style=\{styles\.content\}/);
  assert.match(component, /showsVerticalScrollIndicator=\{false\}/);
  assert.match(component, /content: \{ flexShrink: 1 \}/);
});

test('action rows retain accessible touch sizing in compact list and grid variants', () => {
  assert.match(component, /optionRow: \{ minHeight: 52/);
  assert.match(component, /gridOption: \{ minHeight: 96/);
  assert.match(component, /accessibilityRole="button"/);
  assert.match(component, /accessibilityState=\{\{ disabled: Boolean\(option\.disabled\) \}\}/);
});
