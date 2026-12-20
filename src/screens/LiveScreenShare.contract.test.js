import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const nativeRoom = fs.readFileSync(new URL('./LiveStreamScreen.js', import.meta.url), 'utf8');
const webRoom = fs.readFileSync(new URL('./LiveStreamScreen.web.js', import.meta.url), 'utf8');
const appConfig = fs.readFileSync(new URL('../../app.json', import.meta.url), 'utf8');

test('Android LIVE screen sharing uses the configured LiveKit media-projection service', () => {
  assert.match(appConfig, /android\.permission\.FOREGROUND_SERVICE_MEDIA_PROJECTION/);
  assert.match(appConfig, /enableScreenShareService": true/);
  assert.match(nativeRoom, /room\.localParticipant\.setScreenShareEnabled\(!screenShareEnabled\)/);
  assert.match(nativeRoom, /Platform\.OS !== 'android'/);
});

test('native LIVE stage subscribes to local and remote screen-share video tracks', () => {
  assert.match(nativeRoom, /useTracks\(\[Track\.Source\.ScreenShare\]\)/);
  assert.match(nativeRoom, /const stageVideos = screenShares\.length \? screenShares : videos/);
  assert.match(nativeRoom, /VideoTrack trackRef=\{mainStageVideo\} objectFit=\{screenShares\.length \? 'contain' : 'cover'\}/);
  assert.match(nativeRoom, /SCREEN SHARING · \{screenShares\[0\]\.participant\.name/);
});

test('iOS supports in-app screen capture while full-device ReplayKit broadcast remains explicitly gated', () => {
  assert.match(nativeRoom, /Share this app screen/);
  assert.match(nativeRoom, /Platform\\.OS === 'ios' \\? 'Share this app screen with LIVE participants'/);
  assert.doesNotMatch(nativeRoom, /iOS screen sharing needs its ReplayKit broadcast extension/);
});


test('web LIVE screen sharing publishes through the browser permission flow and renders the shared track', () => {
  assert.match(webRoom, /room\.localParticipant\.setScreenShareEnabled\(!localScreenShare\)/);
  assert.match(webRoom, /publication\?\.source === Track\.Source\.ScreenShare/);
  assert.match(webRoom, /publication\.source === Track\.Source\.ScreenShare && publication\.videoTrack/);
  assert.match(webRoom, /RoomEvent\.LocalTrackUnpublished/);
  assert.match(webRoom, /const screenShareRef = useRef\(null\)/);
  assert.match(webRoom, /screenShareActive \? \(/);
  assert.match(webRoom, /SCREEN SHARING · \{screenShareActive\.participant/);
});

test('only authorized LIVE publishers receive screen-share controls', () => {
  assert.match(nativeRoom, /publisherMode && !audioRoom \? <LiveMenuAction icon="desktop-outline"/);
  assert.match(webRoom, /publisherMode && experienceMode !== 'audio_room' && connection\?\.mediaMode !== 'audio' && <Action colors=\{colors\} label=\{roomRef\.current\?\.localParticipant\.getTrackPublication\(Track\.Source\.ScreenShare\)/);
});
