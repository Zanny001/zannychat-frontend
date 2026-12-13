import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const webKnot = fs.readFileSync(new URL('./Knot.web.js', import.meta.url), 'utf8');
const nativeKnot = fs.readFileSync(new URL('./Knot.js', import.meta.url), 'utf8');
const chatList = fs.readFileSync(new URL('../screens/ChatListScreen.js', import.meta.url), 'utf8');

test('web Knot keeps the stable SVG Path geometry and avoids Reanimated SVG host components', () => {
  assert.match(webKnot, /from 'react-native-svg'/);
  assert.match(webKnot, /<Path/);
  assert.match(webKnot, /openRingPath\(78, -35\)/);
  assert.match(webKnot, /openRingPath\(102, 145\)/);
  assert.ok(webKnot.includes('A ${RADIUS} ${RADIUS} 0 1 1'));
  assert.match(webKnot, /function rotatePoint/);
  assert.doesNotMatch(webKnot, /rotation=|origin=/);
  assert.doesNotMatch(webKnot, /react-native-reanimated|createAnimatedComponent|useAnimatedProps/);
});

test('web Knot animates its wrapper with supported transforms and respects reduced motion', () => {
  assert.match(webKnot, /Animated\.timing/);
  assert.match(webKnot, /useNativeDriver: false/);
  assert.match(webKnot, /useReducedMotion/);
  assert.match(webKnot, /if \(!animated \|\| reducedMotion\)/);
  assert.match(webKnot, /progress\.stopAnimation\(\)/);
  assert.match(webKnot, /progress\.setValue\(1\)/);
});

test('native Knot cancels active motion and settles immediately when reduced motion is enabled', () => {
  assert.match(nativeKnot, /cancelAnimation/);
  assert.match(nativeKnot, /if \(!shouldAnimate\)/);
  assert.match(nativeKnot, /progressA\.value = 1/);
  assert.match(nativeKnot, /progressB\.value = 1/);
  assert.match(nativeKnot, /useReducedMotion/);
});

test('Chats header uses the animated Crown Aurora Knot mark', () => {
  assert.match(chatList, /<Knot[^>]*animated\s*\/>/);
});
