import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const navigator = fs.readFileSync(new URL('./AppNavigator.js', import.meta.url), 'utf8');

test('root navigator owns the persistent call player and restores the existing call route', () => {
  assert.ok(navigator.includes("'zannychat:call-mini-player'"));
  assert.ok(navigator.includes("'zannychat:call-mini-player-restored'"));
  assert.ok(navigator.includes("'zannychat:call-mini-player-end'"));
  assert.ok(navigator.includes('navigationRef.dispatch(StackActions.pop(1))'));
  assert.ok(navigator.includes('navigationRef.dispatch(StackActions.popTo(miniCall.routeName))'));
  assert.ok(navigator.includes('<CallMiniPlayer'));
  assert.ok(navigator.includes("!['Call', 'GroupCall', 'IncomingCall', 'OutgoingCall'].includes(currentRouteName)"));
});
