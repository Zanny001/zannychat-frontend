import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
const sharing = read('components/GroupCallSharingPanel.js');
const native = read('screens/GroupCallScreen.js');
const web = read('screens/GroupCallScreen.web.js');
const appConfig = read('../app.json');

test('group-call file sharing uses room byte streams for all connected participants', () => {
  assert.match(sharing, /registerByteStreamHandler\(GROUP_CALL_FILE_TOPIC/);
  assert.match(sharing, /sendBytes\(bytes/);
  assert.match(sharing, /unregisterByteStreamHandler/);
  assert.match(sharing, /RoomEvent\.DataReceived/);
  assert.match(sharing, /publishData\(payload, \{ reliable: true, topic: GROUP_CALL_PRESENTATION_TOPIC \}\)/);
  assert.match(sharing, /NOW PRESENTING/);
  assert.match(sharing, /presentationPending/);
  assert.match(sharing, /sharedBy: 'You'/);
  assert.match(sharing, /setSharedFiles\(\(current\) => \[/);
  assert.match(sharing, /MAX_GROUP_CALL_FILE_BYTES = 25 \* 1024 \* 1024/);
});

test('file sharing enforces size bounds, safe filenames, progress, and non-executable previews', () => {
  assert.match(sharing, /safeFileName/);
  assert.match(sharing, /overLimit/);
  assert.match(sharing, /onProgress/);
  assert.match(sharing, /application\/pdf/);
  assert.match(sharing, /has not been opened/);
  assert.match(sharing, /Sharing\.shareAsync/);
  assert.match(sharing, /Share your screen\?/);
  assert.match(sharing, /Everyone in this call, including you/);
  assert.match(sharing, /copyToCacheDirectory: true/);
  assert.match(sharing, /asset\.file/);
  assert.match(sharing, /URL\.createObjectURL/);
  assert.match(sharing, /URL\.revokeObjectURL/);
});

test('native group video publishes and renders local and remote screen-share tracks', () => {
  assert.match(native, /useTracks\(\[Track\.Source\.ScreenShare\]\)/);
  assert.match(native, /setScreenShareEnabled\(!screenSharing\)/);
  assert.match(native, /activeScreenShareTrack/);
  assert.match(native, /objectFit=\"contain\"/);
  assert.match(native, /240 : 900/);
  assert.match(native, /trackRef=\{activeScreenShareTrack\}/);
  assert.match(native, /GroupCallSharingPanel/);
  assert.match(native, /GroupVideoLayoutPicker/);
  assert.match(native, /GroupVideoLayoutSurface/);
});

test('web group video publishes screen share, renders the local share and tracks browser stop events', () => {
  assert.match(web, /setScreenShareEnabled\(!screenSharing, \{ audio: true, contentHint: 'detail' \}\)/);
  assert.match(web, /RoomEvent\.LocalTrackPublished/);
  assert.match(web, /RoomEvent\.LocalTrackUnpublished/);
  assert.match(web, /localScreenShareTrack/);
  assert.match(web, /remoteScreenShareEntry/);
  assert.match(web, /screenShare \? 'contain' : 'cover'/);
  assert.match(web, /240 : 900/);
  assert.match(web, /GroupCallSharingPanel/);
  assert.match(web, /GroupVideoLayoutSurface/);
});

test('screen share tracks do not replace a participant camera tile in the web gallery', () => {
  assert.match(web, /entry\.track\?\.source === Track\.Source\.Camera/);
  assert.match(web, /entry\.track\?\.source === Track\.Source\.ScreenShare/);
});

test('Android screen share has the LiveKit foreground service and MediaProjection permission', () => {
  assert.match(appConfig, /FOREGROUND_SERVICE_MEDIA_PROJECTION/);
  assert.match(appConfig, /enableScreenShareService/);
});

test('flexible group video layouts include Auto Stage, Gallery, Sidebar, Self Focus and split views', () => {
  const picker = read('components/GroupVideoLayoutPicker.js');
  const nativeSurface = read('components/GroupVideoLayoutSurface.js');
  const webSurface = read('components/GroupVideoLayoutSurface.web.js');
  for (const source of [picker, nativeSurface, webSurface]) {
    assert.match(source, /auto/);
    assert.match(source, /gallery/);
    assert.match(source, /sidebar/);
    assert.match(source, /self-focus/);
    assert.match(source, /split-horizontal/);
    assert.match(source, /split-vertical/);
  }
  assert.match(picker, /Swap views/);
  assert.match(picker, /Float me/);
});


test('native iOS screen sharing is disabled until the required ReplayKit broadcast extension is configured', () => {
  assert.match(native, /Platform\.OS === 'ios'[\s\S]*?ReplayKit Broadcast Upload Extension/);
  assert.match(native, /screenShareUnavailable=\{Platform\.OS === 'ios'/);
  assert.match(native, /screenShareUnavailableReason=\{Platform\.OS === 'ios'/);
  assert.match(sharing, /screenShareUnavailableReason = ''/);
  assert.match(sharing, /screenShareUnavailableReason \|\| 'Screen sharing is unavailable'/);
});
