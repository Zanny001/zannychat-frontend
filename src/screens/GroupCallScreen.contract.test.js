import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./GroupCallScreen.js', import.meta.url), 'utf8');

test('group call releases a successful join when the screen unmounts before connection resolves', () => {
  assert.ok(screen.includes('else if (result?.room?.id && !directCallId)'));
  assert.ok(screen.includes('`/group-calls/${result.room.id}/leave`'));
});

test('group call cleanup releases an established participant unless explicit leave/end is already running', () => {
  assert.ok(screen.includes('if (current?.roomId && !directCallId && !endingRef.current)'));
  assert.ok(screen.includes('`/group-calls/${current.roomId}/leave`'));
  assert.ok(screen.includes('endingRef.current = true'));
});

test('group call end action lets direct-conference participants and group managers end the room', () => {
  assert.ok(screen.includes('connection.room.source_call_id'));
  assert.ok(screen.includes('setCanEnd(true)'));
  assert.ok(screen.includes("canEnd ? 'end' : 'leave'"));
});


test('group call surfaces participant presence and live connection recovery state', () => {
  assert.ok(screen.includes('useParticipants'));
  assert.ok(screen.includes('RoomEvent.Reconnecting'));
  assert.ok(screen.includes('RoomEvent.Reconnected'));
  assert.ok(screen.includes('participants.length'));
  assert.ok(screen.includes('getParticipantDisplayName(participant)'));
});

test('group call actions use accessible Pressable controls with selected and pressed feedback', () => {
  assert.ok(screen.includes('Pressable'));
  assert.equal(screen.includes('TouchableOpacity'), false);
  assert.ok(screen.includes('accessibilityState={{ selected: muted, disabled: !localCanSpeak }}'));
  assert.ok(screen.includes('accessibilityState={{ selected: cameraOff, disabled: !localCanSpeak }}'));
  assert.ok(screen.includes('pressed && { opacity: 0.76'));
});

test('group call UI avoids claiming end-to-end or secure-room guarantees', () => {
  assert.equal(screen.includes('secure call room'), false);
  assert.ok(screen.includes('Everyone can hear you while your microphone is on.'), 'group audio must clearly explain who can hear the local microphone');
});


test('native and web group calls renew participant leases and recover stale disconnects', () => {
  assert.ok(screen.includes("`/group-calls/${roomId}/heartbeat`"));
  assert.ok(screen.includes('setInterval(heartbeat, 30_000)'));
  assert.ok(screen.includes("connectionState !== 'Connected'"));
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes("`/group-calls/${connection.roomId}/heartbeat`"));
  assert.ok(web.includes('setInterval(heartbeat, 30_000)'));
  assert.ok(web.includes("status !== 'Connected'"));
});


test('native group calls expose system-reported audio outputs in an accessible dynamic picker', () => {
  assert.ok(screen.includes('AudioSession.showAudioRoutePicker()'));
  assert.ok(screen.includes('AudioSession.getAudioOutputs()'));
  assert.ok(screen.includes('AudioSession.selectAudioOutput(output)'));
  assert.ok(screen.includes('Array.isArray(outputs)'));
  assert.ok(screen.includes("bluetooth: 'Bluetooth'"));
  assert.ok(screen.includes("wired_headset: 'Wired headset'"));
  assert.ok(screen.includes('Your current audio route is unchanged.'));
  assert.ok(screen.includes('Choose audio output'));
  assert.ok(screen.includes('visible={audioOutputPickerVisible}'));
  assert.ok(screen.includes('audioOutputOptions.map((output)'));
  assert.ok(screen.includes('accessibilityLabel={`Use ${labels[output]'));
  assert.ok(screen.includes('setAudioOutputLabel(labels[output]'));
});


test('group-call controls wrap safely when audio routing and invitations are visible together', () => {
  assert.ok(screen.includes("flexWrap: 'wrap'"));
});

test('native group calls can flip the published LiveKit camera without leaving the room', () => {
  assert.ok(screen.includes("const [cameraFacingMode, setCameraFacingMode] = useState('user')"));
  assert.ok(screen.includes('room.localParticipant.getTrackPublication(Track.Source.Camera)'));
  assert.ok(screen.includes('await videoTrack.restartTrack({ facingMode: nextFacingMode })'));
  assert.ok(screen.includes("accessibilityLabel={cameraFacingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'}"));
  assert.ok(screen.includes('cameraSwitchInProgressRef.current = false'));
  assert.ok(screen.includes('Your current camera is still active. Please try again.'));
});

test('native and web group calls expose guarded front and rear camera switching', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('getTrackPublication(Track.Source.Camera)'));
    assert.ok(source.includes('restartTrack({ facingMode: nextFacingMode })'));
    assert.ok(source.includes('cameraSwitchInProgressRef.current = false'));
    assert.ok(source.includes('Flip camera'));
    assert.ok(source.includes('Switch to rear camera'));
  }
});


test('group audio spotlights the actual active speaker with an accessible identity and state', () => {
  assert.ok(screen.includes('const activeSpeaker = participants.find((participant) => participant.isSpeaking) || null'));
  assert.ok(screen.includes('const featuredSpeaker = activeSpeaker || (directCall ? participants.find((participant) => !participant.isLocal) || participants.find((participant) => participant.isLocal) || null : null)'));
  assert.ok(screen.includes('<Avatar'));
  assert.ok(screen.includes('Speaking now'));
  assert.ok(screen.includes('The room is listening'));
  assert.ok(screen.includes('You are speaking'));
  assert.ok(screen.includes('speakerAvatarRing'));
  assert.ok(screen.includes('speakerStatus'));
});


test('native group video grid adapts columns to narrow phones, standard devices and wide screens', () => {
  assert.ok(screen.includes('const { width: viewportWidth, height: viewportHeight } = useWindowDimensions()'));
  assert.ok(screen.includes('const videoColumns = viewportWidth < 360 ? 1 : viewportWidth >= 1000 ? 3 : 2'));
  assert.ok(screen.includes('`group-video-grid-${videoColumns}`'));
  assert.ok(screen.includes('numColumns={videoColumns}'));
});


test('web private audio uses the Crown Aurora identity stage and hides group-only roster UI', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes("directCallId ? (callType === 'video' ? 'Private video call' : 'Private audio call')"));
  assert.ok(web.includes('!directCallId ? ('));
  assert.ok(web.includes('PRIVATE AUDIO CALL'));
  assert.ok(web.includes('privateAvatarAuraOuter'));
  assert.ok(web.includes('privateAvatarAuraInner'));
  assert.ok(web.includes('compactCallViewport'));
  assert.ok(web.includes("status === 'Connected' ? 'Connected' : status"));
  assert.ok(web.includes('One-to-one call'));
});

test('web group audio spotlights the LiveKit active speaker and releases the listener on teardown', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes('activeSpeakerIdentity'));
  assert.ok(web.includes('RoomEvent.ActiveSpeakersChanged'));
  assert.ok(web.includes("const featuredSpeaker = activeSpeaker || (directCallId ? roomRef.current?.remoteParticipants?.values?.().next?.().value || roomRef.current?.localParticipant || null : null)"));
  assert.ok(web.includes('The room is listening'));
  assert.ok(web.includes('room.off(RoomEvent.ActiveSpeakersChanged, onActiveSpeakersChanged)'));
  assert.ok(web.includes('<Avatar'));
  assert.ok(web.includes('Speaking now'));
  assert.ok(web.includes('You are speaking'));
});


test('web group video tiles adapt across phone, standard and wide viewports', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes('const { width: viewportWidth, height: viewportHeight } = useWindowDimensions()'));
  assert.ok(web.includes("viewportWidth < 360 ? '100%' : viewportWidth >= 1000 ? '31%' : '47%'"));
  assert.ok(web.includes('tileWidth={videoTileWidth}'));
  assert.ok(web.includes('width: videoTileWidth'));
});


test('native group video keeps every connected participant visible when their camera is off', () => {
  assert.ok(screen.includes('const videoParticipants = participants.map((participant) => ({ participant, track: tracksByIdentity.get(participant.identity) || null }))'));
  assert.ok(screen.includes('data={galleryDisplayVideoParticipants}'));
  assert.ok(screen.includes('item.track ?'));
  assert.ok(screen.includes('videoPlaceholder'));
  assert.ok(screen.includes("item.participant.isCameraEnabled === false ? 'Camera off' : 'Video unavailable'"));
});


test('web group video keeps every connected participant represented when video is muted or unavailable', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes('const videoParticipantEntries = ['));
  assert.ok(web.includes('...remoteParticipants.map((participant) => {'));
  assert.ok(web.includes('track: publication && !publication.isMuted ? publication.track : null'));
  assert.ok(web.includes("entry.cameraOff ? (entry.isLocal ? 'Your camera is off'"));
  assert.ok(web.includes("'Participant'} camera is off`) : 'Connecting video…'"));
  assert.ok(web.includes('Waiting for other participants…'));
});


test('native group video supports a locally pinned participant and clears stale pins when they leave', () => {
  assert.ok(screen.includes('const [pinnedParticipantId, setPinnedParticipantId] = useState(null)'));
  assert.ok(screen.includes('const pinnedVideoParticipant = videoParticipants.find'));
  assert.ok(screen.includes('const galleryVideoParticipants = pinnedVideoParticipant'));
  assert.ok(screen.includes('setPinnedParticipantId(null)'));
  assert.ok(screen.includes('Unpin'));
  assert.ok(screen.includes('Pin ${getParticipantDisplayName(item.participant)} video'));
});


test('web group video supports a local featured participant and clears the pin when they leave', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes('const [pinnedParticipantId, setPinnedParticipantId] = useState(null)'));
  assert.ok(web.includes('const pinnedVideoParticipant = videoParticipantEntries.find'));
  assert.ok(web.includes('const galleryVideoParticipantEntries = pinnedVideoParticipant'));
  assert.ok(web.includes('setPinnedParticipantId(null)'));
  assert.ok(web.includes('pinnedVideoTile'));
  assert.ok(web.includes('Unpin'));
});


test('native and web group-call UI never falls back to raw participant identity identifiers', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('function getParticipantDisplayName(participant, fallback = \'Participant\')'));
    assert.ok(source.includes("return participant?.isLocal ? 'You' : fallback"));
  }
});

test('group hosts confirm room termination on native and web while participants can leave directly', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes("import ConfirmActionModal from '../components/ConfirmActionModal'"));
    assert.ok(source.includes('const requestEndCall = useCallback(() =>'));
    assert.ok(source.includes('setConfirmingEndRoom(true)'));
    assert.ok(source.includes('<ConfirmActionModal'));
    assert.ok(source.includes('onConfirm={confirmEndRoom}'));
    assert.ok(source.includes('onEnd={requestEndCall}') || source.includes('onPress={requestEndCall}'));
  }
});

test('native group end confirmation calls the established end handler through a ref without temporal-dead-zone access', () => {
  const requestStart = screen.indexOf('const requestEndCall = useCallback');
  const requestEnd = screen.indexOf('const invitePerson', requestStart);
  const handler = screen.slice(requestStart, requestEnd);
  assert.ok(requestStart >= 0 && requestEnd > requestStart);
  assert.ok(handler.includes('endCallRef.current?.()'));
  assert.equal(handler.includes('endCall()'), false);
  assert.ok(screen.indexOf('const endCallRef = useRef(null)') > requestStart);
  assert.ok(screen.includes('endCallRef.current = endCall'));
});


test('native and web group video stages compact on short mobile viewports', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('height: viewportHeight'));
    assert.ok(source.includes('viewportHeight < 760'));
    assert.ok(source.includes('compactPinned'));
  }
  assert.ok(screen.includes('compactViewport && styles.compactTile'));
});


test('native short-screen group video tiles also constrain the inner media and camera-off placeholder', () => {
  assert.ok(screen.includes('compactViewport ? styles.compactVideo : styles.video'));
  assert.ok(screen.includes('compactViewport && styles.compactVideoPlaceholder'));
  assert.ok(screen.includes('compactVideo: { minHeight: 136 }'));
  assert.ok(screen.includes('compactVideoPlaceholder: { minHeight: 136 }'));
});


test('web compact group-call viewport also constrains gallery media tiles, not only the pinned stage', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes('compact && styles.compactVideoTile'));
  assert.ok(web.includes('compact={compactViewport}'));
  assert.ok(web.includes('compactVideoTile: { maxHeight: 250 }'));
});


test('direct private audio displays a measured connection grade and does not affect group calls', () => {
  assert.ok(screen.includes('getCallQualityGrade(qualitySummary)'));
  assert.ok(screen.includes('directCall && !isVideo'));
  assert.ok(screen.includes('Good connection'));
  assert.ok(screen.includes('Fair connection'));
  assert.ok(screen.includes('Poor connection'));
  assert.ok(screen.includes('Measuring connection'));
  assert.ok(screen.includes("setQualitySummary(room.state === 'connected' ? sample : null)"));
  assert.ok(screen.includes('setQualitySummary(null)'));
  assert.ok(screen.includes('qualityPill:'));
});

test('private call quality indicator is based on collected transport statistics', () => {
  assert.ok(screen.includes('collectLiveKitCallQualitySample(room'));
  assert.ok(screen.includes("sendSample('periodic')"));
  assert.ok(screen.includes("sendSample('initial')"));
});


test('direct private call refreshes measured quality immediately after transport reconnection', () => {
  assert.ok(screen.includes("const onReconnected = () => sendSample('periodic')"));
  assert.ok(screen.includes('room.on(RoomEvent.Reconnected, onReconnected)'));
  assert.ok(screen.includes('room.off(RoomEvent.Reconnected, onReconnected)'));
});


test('direct private calls are not labelled as group calls in the LiveKit audio experience', () => {
  assert.ok(screen.includes("directCallId ? ((connection?.callType || callType) === 'video' ? 'Private video call' : 'Private audio call')"));
  assert.ok(screen.includes("directCall ? 'Private audio call' : 'The room is listening'"));
  assert.ok(screen.includes('Your voice is shared with the person on this call'));
});


test('direct private-call loading and error states use private-call language', () => {
  assert.ok(screen.includes('Preparing your private audio call…'));
  assert.ok(screen.includes('Private calling needs a configured LiveKit media service.'));
  assert.ok(screen.includes('Preparing your group call…'));
  assert.ok(screen.includes('Group media requires a configured LiveKit SFU and server credentials.'));
});


test('web group call imports the shared color conversion helper used by its audio-stage render', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(web.includes("import { hexToRgba } from '../utils/color';"));
  assert.ok(web.split('hexToRgba(').length > 2);
});

test('shared web color helper preserves embedded alpha and clamps requested opacity', () => {
  const color = fs.readFileSync(new URL('../utils/color.js', import.meta.url), 'utf8');
  assert.ok(color.includes('const embeddedAlpha = expanded.length === 8'));
  assert.ok(color.includes('Number.isFinite(requestedAlpha)'));
  assert.ok(color.includes('Math.min(1, Math.max(0, requestedAlpha))'));
});

test('native and web group audio synchronize durable hand state and host roles from the backend', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('/moderation/state'));
    assert.ok(source.includes('/moderation/hand'));
    assert.ok(source.includes('/dismiss'));
    assert.ok(source.includes('Dismiss hand raised by'));
    assert.ok(source.includes('/moderation/moderators/'));
    assert.ok(source.includes('hand_raised_at'));
    assert.ok(source.includes('viewerRole'));
    assert.ok(source.includes('moderationState?.capacity'));
    assert.ok(source.includes('Raise hand'));
    assert.ok(source.includes('hands raised'));
    assert.ok(source.includes('Raising a hand does not change your microphone.'));
    assert.ok(source.includes('Participants'));
    assert.ok(source.includes('setInterval(refresh, 15_000)'));
  }
});

test('native and web group audio require confirmation before transferring host ownership', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('/moderation/host-transfer'));
    assert.ok(source.includes('Transfer host role?'));
    assert.ok(source.includes('Transfer host'));
    assert.ok(source.includes('You will become a moderator'));
    assert.ok(source.includes('Transfer host to'));
  }
});

test('native and web group audio use one responsive participant constellation instead of duplicate rosters', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('participantConstellation'));
    assert.ok(source.includes('participantSpeakingDot'));
    assert.ok(source.includes('disabled={!moderationState}'));
    assert.ok(source.includes('hand_raised_at'));
  }
  assert.ok(screen.includes('{isVideo ? ('));
  assert.ok(web.includes('{!directCallId && isVideoMode ? ('));
});

test('native and web group audio surfaces expose Crown Aurora room identity and truthful capacity', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(screen.includes('CROWN AURORA · GROUP AUDIO'));
  assert.ok(web.includes('CROWN AURORA · GROUP AUDIO'));
  assert.ok(screen.includes('{participants.length} of {moderationState?.capacity || 16} in this room'));
  assert.ok(web.includes('{participantIds.length || 1} of {moderationState?.capacity || 16} in this room'));
  assert.ok(screen.includes('groupAudioAuraOuter'));
  assert.ok(web.includes('groupAudioAuraOuter'));
});

test('camera upgrade remains a secondary neutral action during audio-only calls', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(screen.includes('controlStyle(pressed, isVideo && cameraOff)'));
  assert.ok(web.includes('backgroundColor: isVideo && cameraOff ? colors.primary : colors.surface'));
});

test('native and web group-call dismiss and sheet controls meet the 48-point target', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(screen.includes('minimizeButton: { width: 48, height: 48'));
  assert.ok(screen.includes('audioPickerClose: { width: 48, height: 48'));
  assert.ok(web.includes('minimizeButton: { width: 48, height: 48'));
  assert.ok(web.includes('modalClose: { width: 48, height: 48'));
  assert.ok(screen.includes("rosterChip: { maxWidth: '48%', minHeight: 48"));
  assert.ok(web.includes("rosterChip: { maxWidth: '48%', minHeight: 48"));
  assert.ok(web.includes('modalDone: { minHeight: 48'));
});


test('native and web group-audio participant sheets expose server-backed mute, speaker permission and removal actions', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('/speaking-permission'));
    assert.ok(source.includes('/moderation/participants/'));
    assert.ok(source.includes('/mute'));
    assert.ok(source.includes('/remove'));
    assert.ok(source.includes('updateParticipantSpeakingPermission'));
    assert.ok(source.includes('muteParticipant'));
    assert.ok(source.includes('removeParticipant'));
    assert.ok(source.includes('item.can_speak'));
    assert.ok(source.includes('accessibilityLabel={`Remove'));
  }
});


test('native and web moderation sheets expose a retry action for pending LiveKit removals', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('pendingRemovalParticipants'));
    assert.ok(source.includes('retryParticipantRemoval'));
    assert.ok(source.includes('Retry participant disconnect'));
    assert.ok(source.includes('Removal disconnect pending'));
  }
});


test('native and web participant microphones accurately reflect enforced listener permissions', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('const localSpeakingPermission = moderationState?.participants?.find'));
    assert.ok(source.includes('You are in listener mode.'));
    assert.ok(source.includes('disabled={!localCanSpeak}'));
  }
});


test('listener mode cannot publish audio or video from either native or web call controls', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('if (!localCanSpeak) return;'));
    assert.ok(source.includes('disabled={!localCanSpeak}'));
    assert.ok(source.includes('You are in listener mode.'));
  }
});


test('participant sheets announce speaker access as a permission state, not as live speaking activity', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes("' · Speaker access'"));
    assert.ok(source.includes("' · Listener'"));
    assert.ok(source.includes('accessibilityState={{ selected: item.can_speak === true'));
  }
});


test('group-call media controls fail closed until authoritative room speaking permission is loaded', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  assert.ok(screen.includes('const localSpeakingPermission = moderationState?.participants?.find'));
  assert.ok(web.includes('const localSpeakingPermission = moderationState?.participants?.find'));
});


test('permission-loading copy is distinct from enforced listener-mode copy', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('const localSpeakingPermission = moderationState?.participants?.find'));
    assert.ok(source.includes('Checking room permissions before enabling your microphone.'));
    assert.ok(source.includes('You are in listener mode.'));
  }
});


test('native and web moderator actions explain when SFU permission changes are queued for reconnect', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('result?.syncPending'));
    assert.ok(source.includes('The participant is reconnecting.'));
  }
});


test('listener mode visually disables media controls and guards camera switching on both clients', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('!localCanSpeak && { opacity: 0.45 }'));
    assert.ok(source.includes('if (!localCanSpeak || cameraSwitchInProgressRef.current'));
  }
});


test('screen readers receive truthful disabled-media labels for listener and permission-loading states', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('Microphone disabled by host'));
    assert.ok(source.includes('Checking microphone permission'));
    assert.ok(source.includes('Camera unavailable while microphone publishing is restricted'));
  }
});


test('native and web removal retry controls report pending background disconnects distinctly from failures', () => {
  const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');
  for (const source of [screen, web]) {
    assert.ok(source.includes('The room will keep retrying in the background.'));
    assert.ok(source.includes('Disconnect retry failed'));
    assert.ok(source.includes('result?.mediaRemovalPending'));
  }

});
