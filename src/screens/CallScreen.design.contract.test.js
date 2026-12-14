import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./CallScreen.js', import.meta.url), 'utf8');

test('private video self-view scales with the available viewport', () => {
  assert.ok(screen.includes('const { width: viewportWidth, height: viewportHeight } = useWindowDimensions()'));
  assert.ok(screen.includes('Math.min(156, Math.max(104, viewportWidth * 0.29))'));
  assert.ok(screen.includes('const selfViewHeight = Math.round(selfViewWidth * 1.42)'));
  assert.ok(screen.includes('compactCallViewport'));
  assert.ok(screen.includes('activeAvatarStageCompact'));
  assert.ok(screen.includes('activeAvatarSize'));
});

test('private video keeps a labelled self-view visible when the camera is off', () => {
  assert.ok(screen.includes("call?.call_type === 'video'"));
  assert.ok(screen.includes('accessibilityLabel={cameraOff ? \'Your movable video preview, camera off\' : \'Your movable video preview\'}'));
  assert.ok(screen.includes('Camera off'));
  assert.ok(screen.includes('localVideoLabelText}>You</Text>'));
  assert.ok(screen.includes('styles.localVideoPlaceholder'));
});

test('native private calls expose a dedicated system audio-route picker in addition to the speaker toggle', () => {
  assert.ok(screen.includes('const chooseAudioOutput = async () =>'));
  assert.ok(screen.includes('AudioSession.showAudioRoutePicker()'));
  assert.ok(screen.includes('AudioSession.getAudioOutputs()'));
  assert.ok(screen.includes('AudioSession.selectAudioOutput(output)'));
  assert.ok(screen.includes('const choices = [...new Set((Array.isArray(outputs) ? outputs : []).filter((output) => typeof output === \'string\' && output.length > 0))]'));
  assert.ok(screen.includes("Platform.OS === 'ios'"));
  assert.ok(screen.includes("bluetooth: 'Bluetooth'"));
  assert.ok(screen.includes("wired_headset: 'Wired headset'"));
  assert.ok(screen.includes('await AudioSession.selectAudioOutput(output)'));
  assert.ok(screen.includes('setAudioOutputLabel(labels[output]'));
  assert.ok(screen.includes("iconButton('headset', 'Audio output', chooseAudioOutput)"));
});


test('native and web active-call toggle controls expose their selected state to assistive technology', () => {
  for (const source of [screen, fs.readFileSync(new URL('./CallScreen.web.js', import.meta.url), 'utf8')]) {
    assert.ok(source.includes('accessibilityState={{ selected: active }}'));
    assert.ok(source.includes("accessibilityLabel={label === 'Layout' ? `Video layout:"));
    assert.ok(source.includes(': label}'));
  }
});


test('private audio minimize action has a full accessible touch target', () => {
  assert.ok(screen.includes('accessibilityHint="Keep this call active while you return to ZannyChat."'));
  assert.ok(screen.includes('style={styles.topBarAction}'));
  assert.ok(screen.includes('topBarAction: { width: 48, height: 48, minWidth: 48, minHeight: 48'));
});

test('private audio output selector only offers system-reported routes and reflects the selected route', () => {
  assert.ok(screen.includes('AudioSession.getAudioOutputs()'));
  assert.ok(screen.includes('Array.isArray(outputs)'));
  assert.ok(screen.includes('await AudioSession.selectAudioOutput(output)'));
  assert.ok(screen.includes('Your current route is unchanged.'));
  assert.ok(screen.includes('setAudioOutputLabel'));
});


test('private WebRTC audio shows speaking feedback only from measured inbound audio levels', () => {
  assert.ok(screen.includes("stat?.type !== 'inbound-rtp'"));
  assert.ok(screen.includes("(stat.kind || stat.mediaType) !== 'audio'"));
  assert.ok(screen.includes('Number.isFinite(stat.audioLevel)'));
  assert.ok(screen.includes('level > 0.025'));
  assert.ok(screen.includes('setInterval(sampleRemoteVoiceActivity, 1000)'));
  assert.ok(screen.includes('Speaking now'));
});
