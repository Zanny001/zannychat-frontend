import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./LiveStreamScreen.js', import.meta.url), 'utf8');

test('LIVE controls open as a compact bounded popover instead of expanding across the video header', () => {
  assert.match(screen, /position: 'absolute', top: 62, right: 0, width: 236, maxHeight: '58%'/);
  assert.match(screen, /showsVerticalScrollIndicator=\{false\}/);
  assert.match(screen, /contentContainerStyle=\{\{ gap: 6, paddingBottom: 4 \}\}/);
  assert.doesNotMatch(screen, /showOverlayMenu && <ScrollView horizontal/);
});

test('LIVE menu actions use compact accessible list rows with readable labels', () => {
  assert.match(screen, /width: '100%',\s+minHeight: 48/);
  assert.match(screen, /flexDirection: 'row'/);
  assert.match(screen, /accessibilityRole="button"/);
  assert.match(screen, /accessibilityState=\{\{ disabled, busy: loading \}\}/);
});

const webScreen = fs.readFileSync(new URL('./LiveStreamScreen.web.js', import.meta.url), 'utf8');

test('web LIVE controls menu is bounded and scrollable like the native popover', () => {
  assert.match(webScreen, /showOverlayMenu && <ScrollView/);
  assert.match(webScreen, /width: 230, maxHeight: '58%'/);
  assert.match(webScreen, /showsVerticalScrollIndicator=\{false\}/);
  assert.match(webScreen, /keyboardShouldPersistTaps="handled"/);
  assert.doesNotMatch(webScreen, /showOverlayMenu && <View style=\{\{ position: 'absolute'.*width: 230/);
});
