import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const navigator = fs.readFileSync(new URL('../navigation/AppNavigator.js', import.meta.url), 'utf8');
const boundary = fs.readFileSync(new URL('./StatusRouteErrorBoundary.js', import.meta.url), 'utf8');
const chatList = fs.readFileSync(new URL('../screens/ChatListScreen.js', import.meta.url), 'utf8');
const statusScreen = fs.readFileSync(new URL('../screens/StatusUpdatesScreen.js', import.meta.url), 'utf8');

test('Updates tab and legacy StatusUpdates stack route share the isolated Status route', () => {
  assert.match(navigator, /MainTabs\.Screen name="Updates" component=\{StatusUpdatesRoute\}/);
  assert.match(navigator, /RootStack\.Screen name="StatusUpdates" component=\{StatusUpdatesRoute\}/);
  assert.match(navigator, /StatusRouteErrorBoundary navigation=\{props\.navigation\} routeName=\{routeName\}/);
});

test('Status render failures are captured and recoverable without replacing app navigation', () => {
  assert.match(boundary, /reportClientRenderError\(/);
  assert.match(boundary, /sector: 'status'/);
  assert.match(boundary, /Return to Chats/);
  assert.match(boundary, /Retry opening Updates/);
  assert.match(boundary, /Technical detail:/);
  assert.match(boundary, /replace\(\/https\?:/);
  assert.match(boundary, /Bearer \[redacted\]/);
  assert.ok(boundary.includes('navigation?.getParent?.()'));
});

test('Chats header camera, View All and own story add all use the canonical Updates navigator', () => {
  assert.match(chatList, /import \{ navigateToUpdates \} from '..\/navigation\/updatesNavigation'/);
  for (const label of ['Open camera and updates', 'See all moments', 'Add or view your story']) {
    const index = chatList.indexOf(`accessibilityLabel="${label}"`);
    const start = chatList.lastIndexOf('<TouchableOpacity', index);
    const end = chatList.indexOf('</TouchableOpacity>', index);
    assert.ok(index >= 0 && start >= 0 && end > index, `Missing ${label} entry point`);
    assert.match(chatList.slice(start, end), /navigateToUpdates\(navigation\)/);
  }
  assert.match(chatList, /navigateToUpdates\(navigation, \{ userId: group\.userId \}\)/);
});

test('Updates tab root does not show a dead back affordance; stack entry retains back navigation', () => {
  assert.ok(statusScreen.includes("onBack={route?.name === 'Updates' ? undefined : () => navigation.goBack()}"));
});
