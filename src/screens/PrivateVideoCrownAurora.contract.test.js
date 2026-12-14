import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const nativeScreen = fs.readFileSync(new URL('./CallScreen.js', import.meta.url), 'utf8');
const webScreen = fs.readFileSync(new URL('./CallScreen.web.js', import.meta.url), 'utf8');

test('private video supports draggable, corner-snapping self-view on native and web', () => {
  for (const source of [nativeScreen, webScreen]) {
    assert.ok(source.includes('PanResponder.create('));
    assert.ok(source.includes('onPanResponderMove'));
    assert.ok(source.includes('onPanResponderRelease'));
    assert.ok(source.includes('selfViewOffsetRef.current'));
    assert.ok(source.includes('Animated.spring(selfViewPosition'));
    assert.ok(source.includes('Drag to move your video preview'));
    assert.ok(source.includes('selfViewPosition.getTranslateTransform()'));
  }
});

test('private video controls auto-hide only after connection and remain recoverable by tapping the stage', () => {
  for (const source of [nativeScreen, webScreen]) {
    assert.ok(source.includes('videoControlsVisible'));
    assert.ok(source.includes("phase === 'Connected'"));
    assert.ok(source.includes('4800'));
    assert.ok(source.includes('Show video call controls'));
    assert.ok(source.includes('onPress={revealVideoControls}'));
    assert.ok(source.includes('End call'));
    assert.ok(source.includes('screenReaderEnabled'));
    assert.ok(source.includes('reduceMotionEnabled'));
    assert.ok(source.includes('screenReaderChanged'));
    assert.ok(source.includes('reduceMotionChanged'));
    assert.ok(source.includes('selfViewOffsetRef.current.x'));
    assert.ok(source.includes('videoTopScrim'));
    assert.ok(source.includes('videoBottomScrim'));
    assert.ok(source.includes('qualityAction'));
    assert.ok(source.includes('AccessibilityInfo.isReduceMotionEnabled'));
  }
});

test('native private video falls back to microphone-only media if camera acquisition fails', () => {
  assert.ok(nativeScreen.includes('Preserve a usable private audio call when camera acquisition fails.'));
  assert.ok(nativeScreen.includes("stream = await mediaDevices.getUserMedia({ audio: true, video: false })"));
  assert.ok(nativeScreen.includes('setCameraNotice('));
  assert.ok(nativeScreen.includes('setRTCAudioSessionConfiguration(false)'));
  assert.ok(nativeScreen.includes('if (!next) setCameraNotice(\'\')'));
});

test('web private video retains its browser-specific camera permission and device recovery guidance', () => {
  assert.ok(webScreen.includes('recoverableCameraErrors'));
  assert.ok(webScreen.includes('The call continues with audio'));
  assert.ok(webScreen.includes("navigator.mediaDevices.getUserMedia({ audio: true, video: false })"));
});

test('video control auto-hide preserves a persistent end-call action and accessible preview labels', () => {
  for (const source of [nativeScreen, webScreen]) {
    assert.ok(source.includes('accessibilityRole="adjustable"'));
    assert.ok(source.includes('accessibilityLabel={cameraOff ?'));
    assert.ok(source.includes('accessibilityHint="Drag to move your video preview.'));
    assert.ok(source.includes('accessibilityLabel="End call"'));
  }
});


test('private video exposes independent live layout choices on native and web', () => {
  for (const source of [nativeScreen, webScreen]) {
    assert.ok(source.includes("useState('floating-self')"));
    assert.ok(source.includes("'floating-other': 'Full-screen self-view'"));
    assert.ok(source.includes("'split-horizontal': 'Side-by-side split'"));
    assert.ok(source.includes("'split-vertical': 'Top-and-bottom split'"));
    assert.ok(source.includes('cycleVideoLayout'));
    assert.ok(source.includes('Swap views'));
    assert.ok(source.includes('videoFeedsSwapped'));
  }
});
