import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./CallScreen.js', import.meta.url), 'utf8');

test('private video self-view scales with the available viewport', () => {
  assert.ok(screen.includes('const { width: viewportWidth } = useWindowDimensions()'));
  assert.ok(screen.includes('Math.min(156, Math.max(104, viewportWidth * 0.29))'));
  assert.ok(screen.includes('const selfViewHeight = Math.round(selfViewWidth * 1.42)'));
});

test('private video keeps a labelled self-view visible when the camera is off', () => {
  assert.ok(screen.includes("call?.call_type === 'video'"));
  assert.ok(screen.includes('accessibilityLabel={cameraOff ? \'Your video preview, camera off\' : \'Your video preview\'}'));
  assert.ok(screen.includes('Camera off'));
  assert.ok(screen.includes('localVideoLabelText}>You</Text>'));
  assert.ok(screen.includes('styles.localVideoPlaceholder'));
});

test('native private calls expose a dedicated system audio-route picker in addition to the speaker toggle', () => {
  assert.ok(screen.includes('const chooseAudioOutput = async () =>'));
  assert.ok(screen.includes('AudioSession.showAudioRoutePicker()'));
  assert.ok(screen.includes('AudioSession.getAudioOutputs()'));
  assert.ok(screen.includes('AudioSession.selectAudioOutput(output)'));
  assert.ok(screen.includes("const choices = ['speaker', 'earpiece'].filter((output) => outputs.includes(output))"));
  assert.ok(screen.includes("Platform.OS === 'ios'"));
  assert.ok(screen.includes("text: output === 'speaker' ? 'Speaker' : 'Phone earpiece'"));
  assert.ok(screen.includes("iconButton('headset', 'Audio output', chooseAudioOutput)"));
});


test('native and web active-call toggle controls expose their selected state to assistive technology', () => {
  for (const source of [screen, fs.readFileSync(new URL('./CallScreen.web.js', import.meta.url), 'utf8')]) {
    assert.ok(source.includes('accessibilityState={{ selected: active }}'));
    assert.ok(source.includes('accessibilityLabel={label}'));
  }
});
