import test from 'node:test';
import assert from 'node:assert/strict';
import { navigateToUpdates } from '../navigation/updatesNavigation.js';

test('nested Chats entry points resolve Updates through the root Main tab route', () => {
  const calls = [];
  const navigation = {
    getParent: () => ({ navigate: (...args) => calls.push(args) }),
    navigate: () => assert.fail('Should use the root Main route when a parent exists'),
  };
  assert.equal(navigateToUpdates(navigation), true);
  assert.deepEqual(calls, [['Main', { screen: 'Updates', params: undefined }]]);
});

test('story shortcuts preserve the requested owner when resolving Updates', () => {
  const calls = [];
  const navigation = { getParent: () => ({ navigate: (...args) => calls.push(args) }) };
  assert.equal(navigateToUpdates(navigation, { userId: 'contact-1' }), true);
  assert.deepEqual(calls, [['Main', { screen: 'Updates', params: { userId: 'contact-1' } }]]);
});

test('navigation falls back to a directly registered Updates route', () => {
  const calls = [];
  const navigation = { navigate: (...args) => calls.push(args) };
  assert.equal(navigateToUpdates(navigation, { source: 'header-camera' }), true);
  assert.deepEqual(calls, [['Updates', { source: 'header-camera' }]]);
});

test('missing navigation safely returns false', () => {
  assert.equal(navigateToUpdates(null), false);
  assert.equal(navigateToUpdates({}), false);
});
