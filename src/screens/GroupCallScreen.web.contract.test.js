import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');

test('web group calls use the LiveKit JS media engine and publish local microphone/camera', () => {
  assert.match(source, /initialConnection\?\.room\?\.id/);
  assert.match(source, /from 'livekit-client'/);
  assert.match(source, /new Room\(/);
  assert.match(source, /backendFetch\('\/group-calls'/);
  assert.match(source, /joinedRoomIdRef/);
  assert.match(source, /room\.connect\(connected\.livekitUrl, connected\.token\)/);
  assert.match(source, /setMicrophoneEnabled\(true\)/);
  assert.match(source, /setCameraEnabled\(true\)/);
});

test('web group calls attach remote audio and video tracks and recover blocked playback', () => {
  assert.match(source, /RoomEvent\.TrackSubscribed/);
  assert.match(source, /track\.attach\(\)/);
  assert.match(source, /remoteAudioRef/);
  assert.match(source, /RoomEvent\.AudioPlaybackStatusChanged/);
  assert.match(source, /await room\.startAudio\(\)/);
  assert.match(source, /MediaTile/);
});

test('web group calls support inviting, mute, camera, and end/leave actions', () => {
  assert.match(source, /group-call.*invite/);
  assert.match(source, /CallInvitePicker/);
  assert.match(source, /setMicrophoneEnabled\(!next\)/);
  assert.match(source, /setCameraEnabled\(!next\)/);
  assert.match(source, /canEnd \? 'end' : 'leave'/);
});

test('failed browser media startup closes stale direct calls or leaves failed group joins', () => {
  assert.match(source, /if \(directCallId && activeRoomId\) \{\s*await updateCallStatus\(directCallId, 'ended'\)/);
  assert.match(source, /else if \(activeRoomId\) \{\s*await backendFetch\(\`\/group-calls\/\$\{activeRoomId\}\/leave\`/);
  assert.match(source, /room\.disconnect\(\)/);
});

test('Chrome media permission failures give actionable browser-specific guidance', () => {
  assert.match(source, /error\?\.name === 'NotAllowedError'/);
  assert.match(source, /Allow ZannyChat to use your microphone and camera in site settings/);
  assert.match(source, /error\?\.name === 'NotFoundError'/);
  assert.match(source, /error\?\.name === 'NotReadableError'/);
});

test('web group calls preserve audio and render a camera-off tile when a remote camera is muted', () => {
  assert.match(source, /RoomEvent\.TrackMuted/);
  assert.match(source, /RoomEvent\.TrackUnmuted/);
  assert.match(source, /updateRemoteVideoMuteState/);
  assert.match(source, /publication\.source !== Track\.Source\.Camera/);
  assert.match(source, /isMuted: Boolean\(track\.isMuted\)/);
  assert.match(source, /camera is off/);
  assert.match(source, /remoteAudioRef/);
});

test('call presence heartbeat contains synchronous throws and Supabase RPC error results', () => {
  assert.match(source, /const heartbeat = async \(\) => \{/);
  assert.match(source, /await supabase\.rpc\('heartbeat_call_session'/);
  assert.match(source, /if \(result\?\.error\) throw result\.error/);
  assert.match(source, /catch \(error\) \{\s*if \(active\) console\.warn\('\[calls\] presence heartbeat failed:/);
  assert.match(source, /return null/);
});

test('web group calls explicitly play remote audio and expose autoplay recovery', () => {
  assert.match(source, /remoteAudioTracksRef = useRef\(new Map\(\)\)/);
  assert.match(source, /element\.muted = false/);
  assert.match(source, /element\.volume = 1/);
  assert.match(source, /const playback = element\.play\?\.\(\)/);
  assert.match(source, /playback\.catch\(\(\) => \{ if \(active\) setAudioBlocked\(true\); \}\)/);
  assert.match(source, /await room\.startAudio\(\)/);
  assert.match(source, /Promise\.allSettled/);
  assert.match(source, /remoteAudioTracksRef\.current\.clear\(\)/);
});

test('web group calls remain connected in listen-only mode when microphone permission is denied', () => {
  assert.match(source, /await room\.localParticipant\.setMicrophoneEnabled\(true\)[\s\S]*?catch \(microphoneError\)[\s\S]*?setMuted\(true\)[\s\S]*?setStatus\('Connected'\)/);
  assert.match(source, /tap the microphone button to speak/i);
  assert.match(source, /room\.localParticipant\.setMicrophoneEnabled\(!next\)/);
  assert.match(source, /Microphone permission is still blocked[\s\S]*?tap the microphone button to retry/i);
});

test('web group-call render imports the shared color helper used by its styles', () => {
  assert.match(source, /import \{ hexToRgba \} from '\.\.\/utils\/color'/);
  assert.match(source, /hexToRgba\(colors\./);
});
