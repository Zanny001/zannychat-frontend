import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const web = fs.readFileSync(new URL('./LiveStreamScreen.web.js', import.meta.url), 'utf8');
const native = fs.readFileSync(new URL('./LiveStreamScreen.js', import.meta.url), 'utf8');

test('web LIVE connects to the browser LiveKit client using the server-issued URL and token', () => {
  assert.ok(web.includes("from 'livekit-client'"));
  assert.ok(web.includes('new Room({ adaptiveStream: true, dynacast: true })'));
  assert.ok(web.includes('room.connect(connection.livekitUrl, connection.token, { autoSubscribe: true })'));
});

test('web LIVE publishers acquire and publish camera and microphone while viewers subscribe', () => {
  assert.ok(web.includes('room.localParticipant.enableCameraAndMicrophone()'));
  assert.ok(web.includes('RoomEvent.TrackSubscribed'));
  assert.ok(web.includes('RoomEvent.TrackUnsubscribed'));
  assert.ok(web.includes('Track.Source.Camera'));
  assert.ok(web.includes('connection?.canPublish'));
});

test('web LIVE supports browser media controls, playback recovery and chat', () => {
  assert.ok(web.includes('setCameraEnabled(next)'));
  assert.ok(web.includes('setMicrophoneEnabled(next)'));
  assert.ok(web.includes('roomRef.current?.startAudio()'));
  assert.ok(web.includes('`/live/${stream.id}/comments`'));
  assert.ok(web.includes('`/live/${stream.id}/comment`'));
  assert.ok(web.includes('`/live/${stream.id}/react`'));
});

test('web LIVE preserves moderation, guest access and safe room cleanup', () => {
  assert.ok(web.includes('`/live/${stream.id}/reports`'));
  assert.ok(web.includes('`/live/${stream.id}/comments/${id}/hide`'));
  assert.ok(web.includes('`/live/${stream.id}/guest-status`'));
  assert.ok(web.includes('`/live/${stream.id}/guest-requests`'));
  assert.ok(web.includes("creatorMode ? 'end' : 'leave'"));
  assert.ok(web.includes('room.disconnect()'));
});

test('native LIVE uses the React Native LiveKit SDK and toggles published tracks directly', () => {
  assert.ok(native.includes("from '@livekit/react-native'"));
  assert.ok(native.includes('<LiveKitRoom'));
  assert.ok(native.includes('useRoomContext'));
  assert.ok(native.includes('audio={publisherMode} video={mediaVideoEnabled}'));
  assert.ok(native.includes('room.localParticipant.setCameraEnabled(nextEnabled)'));
  assert.ok(native.includes('room.localParticipant.setMicrophoneEnabled(nextEnabled)'));
});

test('web LIVE renders each remote publisher in a labelled multi-participant stage grid', () => {
  assert.ok(web.includes('const [remoteVideoTracks, setRemoteVideoTracks] = useState([])'));
  assert.ok(web.includes('setRemoteVideoTracks((current) => current.some((item) => item.track.sid === track.sid)'));
  assert.ok(web.includes('const orderedRemoteTracks = [...remoteVideoTracks].sort('));
  assert.ok(web.includes('<RemoteVideoTile'));
  assert.ok(web.includes('floatingRemoteTracks.slice(0, 5)'));
  assert.ok(web.includes('mainStage'));
  assert.ok(web.includes('floating'));
  assert.ok(web.includes('participant.name || participant.identity'));
});

test('web LIVE exposes all seven supported floating reaction choices', () => {
  assert.ok(web.includes('withTiming(1'));
  assert.ok(web.includes('useReducedMotion()'));
  assert.ok(web.includes('scheduleOnRN(onComplete, item.id)'));
  assert.ok(web.includes('ReduceMotion.System'));
  assert.ok(web.includes('localAudioOnly'));
  assert.ok(web.includes('result?.reactions'));
  assert.ok(web.includes("idea: '💡'"));
  assert.ok(web.includes("support: '🙌'"));
  assert.ok(web.includes('floatingReactions.map'));
  assert.ok(web.includes('onPress={() => react(reaction)}'));
  assert.ok(web.includes('seenReactionIds.current.has(item.id)'));
});

test('web LIVE identifies audio-only guests when their camera is disabled', () => {
  assert.ok(web.includes('remoteAudioParticipants'));
  assert.ok(web.includes('audioOnlyParticipants'));
  assert.ok(web.includes('LIVE audio is on'));
  assert.ok(web.includes('Audio only'));
});

test('removed web guests remain viewers after LiveKit publishing permission is revoked', () => {
  assert.ok(web.includes('RoomEvent.ParticipantPermissionsChanged'));
  assert.ok(web.includes('setDemotedToViewer(true)'));
  assert.ok(web.includes('Watching as viewer'));
  assert.ok(web.includes('You can keep watching the LIVE.'));
});


test('web LIVE creator sees incoming guest requests in an automatically refreshed actionable panel', () => {
  assert.ok(web.includes("setInterval(refreshGuestRequests, 5000)"));
  assert.ok(web.includes("if (hasNewRequest) setPanel('guestRequests')"));
  assert.ok(web.includes('Guest requests ('));
  assert.ok(web.includes("reviewGuestRequest(item.user_id, 'accepted')"));
  assert.ok(web.includes("reviewGuestRequest(item.user_id, 'declined')"));
  assert.ok(web.includes('item.name || item.user_id'));
  assert.ok(web.includes('Requested to join your stage'));
});

test('web LIVE creator can permanently remove a joined viewer or guest from the room', () => {
  assert.ok(web.includes('removeParticipant'));
  assert.ok(web.includes('Remove from LIVE'));
  assert.ok(web.includes('participants/${userId}'));
});

test('web viewer-to-guest token handoff preserves LIVE room membership until actual navigation away', () => {
  const roomEffect = web.slice(web.indexOf('const room = new Room'), web.indexOf('  }, [stream?.id, connection?.livekitUrl, connection?.token, creatorMode, connectionLoading, experienceMode]'));
  assert.equal(roomEffect.includes("backendFetch(`/live/${stream.id}/${creatorMode ? 'end' : 'leave'}"), false);
  assert.ok(web.includes("navigation.addListener('beforeRemove'"));
  assert.ok(web.includes('setConnection(next)'));
});

test('web LIVE route uses a stream ID and fetches its connection after navigation', () => {
  assert.ok(web.includes('const requestedStreamId = typeof route.params?.streamId === \'string\''));
  assert.ok(web.includes('`/live/${streamId}/join`'));
  assert.equal(web.includes('navigation.setParams({ connection:'), false);
});

test('web LIVE reactions refresh the server feed immediately after acceptance', () => {
  assert.ok(web.includes('if (result?.accepted) await refreshComments()'));
});


test('web LIVE uses the participant supplied by LiveKit TrackSubscribed instead of reading it from RemoteTrack', () => {
  assert.ok(web.includes('const onSubscribed = (track, publication, participant) =>'));
  assert.ok(web.includes('{ track, publication, participant }'));
  assert.ok(web.includes('participant={item.participant}'));
  assert.equal(web.includes('track.participant'), false);
});

test('web LIVE renders creator and remote guests together in one responsive stage', () => {
  assert.ok(web.includes("const mainRemoteTrack = publisherMode || galleryStage || (experienceMode === 'video_chat' && stageLayoutMode === 'auto') ? null : ("));
  assert.ok(web.includes("const floatingRemoteTracks = galleryStage || (experienceMode === 'video_chat' && stageLayoutMode === 'auto') ? orderedRemoteTracks : orderedRemoteTracks.filter("));
  assert.ok(web.includes('ref={localRef}'));
  assert.ok(web.includes("creatorMode ? 'YOU · HOST' : 'YOU · GUEST'"));
  assert.ok(web.includes('<RemoteVideoTile'));
  assert.ok(web.includes('floatingRemoteTracks.slice(0, 5)'));
  assert.ok(web.includes('mainStage'));
  assert.ok(web.includes('aspectRatio: mainStage || floating ? undefined : 16 / 9'));
  assert.ok(web.includes('height: mainStage ? \'100%\' : floating ? frame.height : undefined'));
  assert.ok(web.includes('width: mainStage ? \'100%\' : floating ? frame.width :'));
  assert.ok(web.includes('PanResponder.create'));
  assert.ok(web.includes('getLiveStageTileFrame({ index: floatingIndex, count: floatingCount, width: bounds.width, height: bounds.height, layoutMode })'));
});

test('web LIVE renders separate category-themed video chat and chair-based audio room experiences', () => {
  assert.ok(web.includes("experienceMode === 'video_chat'"));
  assert.ok(web.includes("experienceMode === 'audio_room'"));
  assert.ok(web.includes('LiveCategoryBackdrop'));
  assert.ok(web.includes('FloatingLocalVideoTile'));
  assert.ok(web.includes('getLiveStageTileFrame({ index, count, width: bounds.width, height: bounds.height, layoutMode })'));
  assert.ok(web.includes('💺'));
  assert.ok(web.includes('mediaVideoEnabled'));
});

test('web LIVE keeps the stage accurate when remote cameras mute, unmute or unpublish', () => {
  assert.ok(web.includes('const onUnpublished = (publication, participant) =>'));
  assert.ok(web.includes('const onTrackMuted = (publication, participant) =>'));
  assert.ok(web.includes('const onTrackUnmuted = (publication, participant) =>'));
  assert.ok(web.includes('!participant.isLocal && publication.source === Track.Source.Camera'));
  assert.ok(web.includes('room.on(RoomEvent.TrackUnpublished, onUnpublished)'));
  assert.ok(web.includes('room.on(RoomEvent.TrackMuted, onTrackMuted)'));
  assert.ok(web.includes('room.on(RoomEvent.TrackUnmuted, onTrackUnmuted)'));
});

test('web LIVE explicitly keeps automatic subscription enabled and surfaces failed remote subscriptions', () => {
  assert.ok(web.includes('room.connect(connection.livekitUrl, connection.token, { autoSubscribe: true })'));
  assert.ok(web.includes('RoomEvent.TrackSubscriptionFailed'));
  assert.ok(web.includes('const onTrackSubscriptionFailed = (trackSid, participant) =>'));
});


test('web LIVE viewer presence heartbeat runs for connected waiting viewers and after reconnects', () => {
  const heartbeatEffect = web.slice(web.indexOf("if (!stream?.id) return undefined;", web.indexOf("const refreshComments")), web.indexOf("const refreshComments"));
  assert.ok(web.includes("roomRef.current?.state !== 'connected'"));
  assert.ok(web.includes('room?.on(RoomEvent.Connected, heartbeat)'));
  assert.ok(web.includes('room?.on(RoomEvent.Reconnected, heartbeat)'));
  assert.ok(web.includes('room?.off(RoomEvent.Connected, heartbeat)'));
  assert.ok(web.includes('room?.off(RoomEvent.Reconnected, heartbeat)'));
  assert.ok(web.includes('setInterval(heartbeat, 30_000)'));
});


test('web LIVE creator-only controls derive from the authenticated server role, never navigation params', () => {
  assert.ok(web.includes("const creatorMode = connection?.role === 'creator';"));
  assert.equal(web.includes('route.params?.creatorMode || connection?.role'), false);
  assert.ok(web.includes("const publisherMode = Boolean(creatorMode || (connection?.role === 'guest' && connection?.canPublish && !demotedToViewer));"));
});


test('web LIVE synchronizes initial camera and microphone controls with each server-issued publisher token', () => {
  assert.ok(web.includes('setCamera(mediaVideoEnabled);'));
  assert.ok(web.includes('setMic(publisherMode);'));
});


test('web LIVE guest request polling pauses while the tab is hidden and avoids duplicate requests', () => {
  assert.ok(web.includes('const isDocumentVisible = () => typeof document === \'undefined\' || document.visibilityState !== \'hidden\''));
  assert.ok(web.includes('!isDocumentVisible() || guestRequestsRefreshInFlight.current'));
  assert.ok(web.includes('setInterval(refreshGuestRequests, 5000)'));
});


test('web LIVE disconnects and returns to LIVE Hub when the server confirms the stream has ended', () => {
  assert.ok(web.includes("['LIVE stream has ended', 'LIVE stream not found'].includes(err?.message)"));
  assert.ok(web.includes('roomRef.current?.disconnect();'));
  assert.ok(web.includes("navigation.replace('Main', { screen: 'LIVE' })"));
  assert.ok(web.includes("setStatus('LIVE ended')"));
});


test('web creator has a visible END LIVE control with confirmation; viewers only leave', () => {
  assert.ok(web.includes("label={creatorMode ? 'END LIVE' : 'LEAVE'}"));
  assert.ok(web.includes("accessibilityLabel={creatorMode ? 'End LIVE broadcast' : 'Leave LIVE stream'}"));
  assert.ok(web.includes("window.confirm('End LIVE broadcast? This will stop the broadcast for everyone.')"));
  assert.ok(web.includes('onPress={creatorMode ? confirmEnd : leave}'));
});


test('web LIVE guest video tiles use the adaptive non-overlapping stage layout', () => {
  assert.ok(web.includes("from '../utils/liveStageLayout'"));
  assert.ok(web.includes('floatingCount={floatingRemoteTracks.length + (publisherMode && floatingLocalStage ? 1 : 0)}'));
  assert.ok(web.includes('getLiveStageTileFrame({ index: floatingIndex, count: floatingCount, width: bounds.width, height: bounds.height, layoutMode })'));
});


test('web LIVE imports the color helper used by the room header and replay controls', () => {
  assert.ok(web.includes("import { hexToRgba } from '../utils/color';"));
  assert.ok(web.includes('hexToRgba(colors.onDanger, 0.35)'));
});

test('web LIVE imports the Ionicons component used by the replay header control', () => {
  assert.ok(web.includes("import { Ionicons } from '@expo/vector-icons';"));
  assert.ok(web.includes('<Ionicons name={replay?.status'));
});


test('web LIVE guest invitations require explicit accept or reject before joining the stage', () => {
  assert.ok(web.includes("/guest-invitation"));
  assert.ok(web.includes("guestStatus === 'pending'"));
  assert.ok(web.includes("decideGuestInvitation('accepted', 'video')"));
  assert.ok(web.includes("decideGuestInvitation('declined')"));
  assert.ok(web.includes('label="Video Join"'));
  assert.ok(web.includes('label="Audio Join"'));
  assert.ok(web.includes("await joinGuest(mediaMode)"));
});


test('web LIVE guest invitation supports explicit video or audio-only admission', () => {
  assert.ok(web.includes("decideGuestInvitation('accepted', 'video')"));
  assert.ok(web.includes("decideGuestInvitation('accepted', 'audio')"));
  assert.ok(web.includes("body: JSON.stringify({ mediaMode })"));
  assert.ok(web.includes("connection?.mediaMode !== 'audio'"));
});


test('web LIVE room exposes a share action with the stream deep link', () => {
  assert.ok(web.includes('navigator.share(shareData)'));
  assert.ok(web.includes('navigator.clipboard?.writeText'));
  assert.ok(web.includes('await navigator.clipboard.writeText(url)'));
  assert.ok(web.includes('https://zannychat.vercel.app/LiveStream?streamId='));
  assert.ok(web.includes('label="Share LIVE"'));
});


test('web LIVE room exposes a named clean mode that hides the chat overlay', () => {
  assert.ok(web.includes("label={commentsVisible ? 'Clean mode' : 'Exit clean mode'}"));
  assert.ok(web.includes("setCommentsVisible((value) => !value)"));
});


test('web LIVE room lets viewers suppress future recommendations from the current creator', () => {
  assert.ok(web.includes("/not-interested"));
  assert.ok(web.includes("label=\"Not interested\""));
  assert.ok(web.includes("We will show fewer LIVE streams from this creator."));
});


test('web LIVE room exposes an account-level block action that leaves the active stream', () => {
  assert.ok(web.includes("import { blockUser, getCurrentUser } from '../services/api'"));
  assert.ok(web.includes("label=\"Block creator\""));
  assert.ok(web.includes("await blockUser(stream.creator_id)"));
  assert.ok(web.includes("await leave()"));
});


test('web LIVE room quality control applies LiveKit remote publication quality caps', () => {
  assert.ok(web.includes("VideoQuality.LOW"));
  assert.ok(web.includes("VideoQuality.MEDIUM"));
  assert.ok(web.includes("VideoQuality.HIGH"));
  assert.ok(web.includes("publication.setVideoQuality(quality)"));
  assert.ok(web.includes("label={`Quality · ${qualityMode.toUpperCase()}`}"));
});


test('web guest-request approvals let viewers choose video or audio before joining', () => {
  assert.ok(web.includes('label="Video Join"'));
  assert.ok(web.includes('label="Audio Join"'));
  assert.ok(web.includes("joinGuest('video')"));
  assert.ok(web.includes("joinGuest('audio')"));
});


test('web LIVE room exposes a browser audio-output picker with safe fallback', () => {
  assert.ok(web.includes('navigator.mediaDevices?.selectAudioOutput'));
  assert.ok(web.includes("switchActiveDevice('audiooutput'"));
  assert.ok(web.includes('label="Audio output"'));
  assert.ok(web.includes('Use your device sound settings.'));
});


test('web guest invitation prompt identifies the inviting creator when available', () => {
  assert.ok(web.includes("stream?.creator_name || route.params?.creatorName || 'The LIVE creator'"));
});

test('web LIVE room exposes a feature-detected browser picture-in-picture minimize action', () => {
  assert.ok(web.includes('document.pictureInPictureEnabled'));
  assert.ok(web.includes("document.querySelector('video[data-zanny-live-pip=\"true\"]')"));
  assert.ok(web.includes('activeVideo.requestPictureInPicture()'));
  assert.ok(web.includes('document.exitPictureInPicture()'));
  assert.ok(web.includes('label="Minimize LIVE · Picture-in-picture"'));
  assert.ok(web.includes('Picture-in-picture is not supported by this browser.'));
});


test('web LIVE exposes the same Auto, Spotlight, Gallery and Sidebar stage layout modes', () => {
  assert.ok(web.includes("const [stageLayoutMode, setStageLayoutMode] = useState('auto')"));
  assert.ok(web.includes("const modes = ['auto', 'spotlight', 'gallery', 'sidebar']"));
  assert.ok(web.includes('Stage layout ·'));
  assert.ok(web.includes('layoutMode={stageLayoutMode}'));
  assert.ok(web.includes("const galleryStage = stageLayoutMode === 'gallery'"));
});


test('web LIVE includes the local publisher in gallery geometry and offsets remote tiles to avoid overlap', () => {
  assert.ok(web.includes('floatingLocalCount = floatingRemoteTracks.length + 1'));
  assert.ok(web.includes('layoutMode={stageLayoutMode} index={0} count={floatingLocalCount}'));
  assert.ok(web.includes('floatingIndex={floatingIndex + (publisherMode && floatingLocalStage ? 1 : 0)}'));
  assert.ok(web.includes('floatingCount={floatingRemoteTracks.length + (publisherMode && floatingLocalStage ? 1 : 0)}'));
});

test('web LIVE supports host/moderator manual captions with an ephemeral accessible overlay', () => {
  assert.ok(web.includes('publishLiveCaption'));
  assert.ok(web.includes('decodeLiveCaptionPacket'));
  assert.ok(web.includes('Manual LIVE captions'));
  assert.ok(web.includes('LIVE CAPTION'));
  assert.ok(web.includes('creatorMode || moderatorMode'));
  assert.ok(web.includes('8 seconds and is not stored'));
});
