import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const native = readFileSync(new URL('./GroupCallScreen.js', import.meta.url), 'utf8');
const web = readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');

test('native group calls keep a live participant roster visible in audio and video modes', () => {
  assert.match(native, /useParticipants\(\)/);
  assert.match(native, /IN THE ROOM/);
  assert.match(native, /participants\.map\(\(participant\)/);
  assert.match(native, /getParticipantDisplayName\(participant\)/);
  assert.doesNotMatch(native, /participant\.isLocal \? ' · You'/);
  assert.match(native, /rosterPresence/);
  assert.match(native, /participant\.isMicrophoneEnabled === false/);
  assert.match(native, /participant\.isCameraEnabled/);
  assert.match(native, /mic-off-outline/);
  assert.match(native, /videocam-off-outline/);
  assert.match(native, /room\.on\(RoomEvent\.TrackMuted/);
  assert.match(native, /room\.on\(RoomEvent\.TrackUnmuted/);
});

test('web group calls render the roster from current LiveKit local and remote participants', () => {
  assert.match(web, /participantIds\.map\(\(identity\)/);
  assert.match(web, /remoteParticipants\?\.get\(identity\)/);
  assert.match(web, /getParticipantDisplayName\(participant, identity === roomRef\.current\?\.localParticipant\?\.identity \? 'You' : 'Participant'\)/);
  assert.doesNotMatch(web, /identity === roomRef\.current\?\.localParticipant\?\.identity \? ' · You'/);
  assert.match(web, /IN THE ROOM/);
  assert.match(web, /rosterPresence/);
  assert.match(web, /participant\?\.isMicrophoneEnabled === false/);
  assert.match(web, /participant\?\.isCameraEnabled/);
  assert.match(web, /mic-off-outline/);
  assert.match(web, /videocam-off-outline/);
  assert.match(web, /refreshParticipants\(\)/);
});

test('stage participant roster stays presentational while moderation actions live in the manager sheet', () => {
  const nativeRoster = native.slice(native.indexOf('IN THE ROOM'), native.indexOf('accessibilityLabel={`Mute'));
  const webRoster = web.slice(web.indexOf('IN THE ROOM'), web.indexOf('accessibilityLabel={`Mute'));
  assert.doesNotMatch(nativeRoster, /\/group-calls\/.*\/(?:mute|remove)/);
  assert.doesNotMatch(webRoster, /\/group-calls\/.*\/(?:mute|remove)/);
  assert.match(native, /\/group-calls\/.*\/mute/);
  assert.match(native, /\/group-calls\/.*\/remove/);
  assert.match(web, /\/group-calls\/.*\/mute/);
  assert.match(web, /\/group-calls\/.*\/remove/);
  assert.match(native, /moderationSheetVisible/);
  assert.match(web, /moderationSheetVisible/);
});


test('participant media changes trigger fresh roster renders on native and web', () => {
  assert.match(native, /const refreshMediaState = \(\) => setParticipantMediaRevision/);
  assert.match(native, /room\.on\(RoomEvent\.TrackMuted, refreshMediaState\)/);
  assert.match(native, /room\.on\(RoomEvent\.TrackUnmuted, refreshMediaState\)/);
  assert.match(web, /const onTrackMuted = \(publication, participant\) => \{/);
  assert.match(web, /const onTrackUnmuted = \(publication, participant\) => \{/);
  assert.match(web, /updateRemoteVideoMuteState\(publication, participant, true\);\s*refreshParticipants\(\);/);
  assert.match(web, /updateRemoteVideoMuteState\(publication, participant, false\);\s*refreshParticipants\(\);/);
});
