import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const nativeCall = fs.readFileSync(new URL('./CallScreen.js', import.meta.url), 'utf8');
const webCall = fs.readFileSync(new URL('./CallScreen.web.js', import.meta.url), 'utf8');
const nativeGroup = fs.readFileSync(new URL('./GroupCallScreen.js', import.meta.url), 'utf8');
const webGroup = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
const miniPlayer = fs.readFileSync(new URL('../components/CallMiniPlayer.js', import.meta.url), 'utf8');

test('private audio/video routes keep their existing session mounted while minimized on native and web', () => {
  for (const source of [nativeCall, webCall]) {
    assert.ok(source.includes("routeName: 'Call'"));
    assert.ok(source.includes("DeviceEventEmitter.emit('zannychat:call-mini-player'"));
    assert.ok(source.includes("navigation.push('Main')"));
    assert.ok(source.includes("'zannychat:call-mini-player-end'"));
    assert.ok(source.includes('StackActions.pop'));
    assert.ok(source.includes('CommonActions.reset({ index: nextIndex, routes })'));
    assert.ok(source.includes("disabled={phase !== 'Connected'}"));
    assert.ok(source.includes('wasMinimized: minimizedRef.current'));
  }
});

test('group audio/video routes support minimize, restore and host-aware leave/end on native and web', () => {
  for (const source of [nativeGroup, webGroup]) {
    assert.ok(source.includes("routeName: 'GroupCall'"));
    assert.ok(source.includes("DeviceEventEmitter.emit('zannychat:call-mini-player'"));
    assert.ok(source.includes("navigation.push('Main')"));
    assert.ok(source.includes("'zannychat:call-mini-player-end'"));
    assert.ok(source.includes("endLabel: directCallId ? 'End call' : (canEnd ? 'End room' : 'Leave call')"));
    assert.ok(source.includes('StackActions.pop'));
    assert.ok(source.includes('CommonActions.reset({ index: nextIndex, routes })'));
    assert.ok(source.includes('useRef(wasMinimized)'));
    assert.ok(source.includes('wasMinimized: minimizedRef.current'));
  }
});

test('minimized private-to-group upgrades preserve host end-room confirmation semantics', () => {
  assert.ok(nativeGroup.includes("endLabel: directCallId ? 'End call' : (canEnd ? 'End room' : 'Leave call')"));
  assert.ok(nativeGroup.includes("endLabel: directCallId ? 'End call' : (canEnd ? 'End room' : 'Leave call')"));
  assert.ok(miniPlayer.includes("call.endLabel === 'End room'"));
});
