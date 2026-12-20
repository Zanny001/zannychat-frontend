import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, KeyboardAvoidingView, PanResponder, Platform, Share, StyleSheet, ScrollView, StatusBar, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Ionicons } from '@expo/vector-icons';
import { AudioSession, LiveKitRoom, VideoTrack, isTrackReference, useRoomContext, useTracks } from '@livekit/react-native';
import { RoomEvent, Track, VideoQuality } from 'livekit-client';
import { backendFetch } from '../services/backendClient';
import { blockUser, getCurrentUser } from '../services/api';
import { supabase, SUPABASE_ENABLED } from '../services/supabaseClient';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import LiveCategoryBackdrop from '../components/LiveCategoryBackdrop';
import LiveEconomyPanel from '../components/LiveEconomyPanel';
import { formatLiveBroadcastTimeRemaining, getLiveBroadcastTimeRemaining, LIVE_BROADCAST_WARNING_MS } from '../utils/liveBroadcastTimeout';
import { getActiveCreatorStreamId, hasLiveConnectionCredentials } from '../utils/liveCreatorRecovery';
import { getLiveStageTileFrame } from '../utils/liveStageLayout';
import { publishLiveCaption, decodeLiveCaptionPacket } from '../services/liveInteractionService';

const LIVE_REACTION_EMOJI = Object.freeze({ heart: '❤️', clap: '👏', laugh: '😂', wow: '😮', fire: '🔥', idea: '💡', support: '🙌' });
const isAppForeground = () => !AppState.currentState || AppState.currentState === 'active';

function isLiveFeedInvalidation(payload, topic) {
  if (topic !== 'zanny.live.feed.v1' || !payload || payload.length > 512) return false;
  try {
    const event = JSON.parse(String.fromCharCode(...Array.from(payload)));
    return event?.v === 1 && event?.type === 'feed_changed';
  } catch (_) {
    return false;
  }
}


async function chooseNativeAudioOutput() {
  try {
    if (Platform.OS === 'ios') {
      await AudioSession.showAudioRoutePicker();
      return;
    }
    const outputs = await AudioSession.getAudioOutputs();
    const choices = ['speaker', 'earpiece'].filter((output) => outputs.includes(output));
    if (!choices.length) {
      Alert.alert('Audio output', 'No alternate audio output is currently available.');
      return;
    }
    Alert.alert('Audio output', 'Choose where LIVE audio should play.', [
      ...choices.map((output) => ({
        text: output === 'speaker' ? 'Speaker' : 'Phone earpiece',
        onPress: () => AudioSession.selectAudioOutput(output).catch(() => {
          Alert.alert('Audio output unavailable', 'The selected audio output could not be activated.');
        }),
      })),
      { text: 'Cancel', style: 'cancel' },
    ]);
  } catch (_) {
    Alert.alert('Audio output unavailable', 'Could not load available audio outputs.');
  }
}


function FloatingReaction({ item, index, onComplete }) {
  const progress = useSharedValue(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    progress.set(withTiming(1, {
      duration: reducedMotion ? 250 : 1800,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.System,
    }, (finished) => {
      if (finished) scheduleOnRN(onComplete, item.id);
    }));
    return () => cancelAnimation(progress);
  }, [item.id, onComplete, progress, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => {
    const value = progress.get();
    return {
      opacity: interpolate(value, [0, 0.15, 0.8, 1], [0, 1, 1, 0]),
      transform: [
        { translateY: interpolate(value, [0, 1], [0, reducedMotion ? 0 : -210]) },
        { scale: interpolate(value, [0, 0.2, 1], [reducedMotion ? 0.96 : 0.65, 1.2, 1]) },
      ],
    };
  });

  return (
    <Animated.Text pointerEvents="none" style={[{ position: 'absolute', bottom: 26, left: (15 + (index * 17) % 70) + '%', fontSize: 32 }, animatedStyle]}>
      {LIVE_REACTION_EMOJI[item.reaction] || LIVE_REACTION_EMOJI.heart}
    </Animated.Text>
  );
}

function NativeFloatingGuestTile({ track, colors, focused, spotlighted, onFocus, index = 0, count = 1, creatorId, layoutMode = 'auto' }) {
  const viewport = useWindowDimensions();
  const bounds = { width: Math.max(180, viewport.width - 24), height: Math.max(180, viewport.height - 370) };
  const [frame, setFrame] = useState(() => getLiveStageTileFrame({ index, count, width: bounds.width, height: bounds.height, layoutMode }));
  const frameRef = useRef(frame); frameRef.current = frame;
  const boundsRef = useRef(bounds); boundsRef.current = bounds;
  useEffect(() => {
    setFrame(getLiveStageTileFrame({ index, count, width: bounds.width, height: bounds.height, layoutMode }));
  }, [bounds.width, bounds.height, index, count, layoutMode]);
  const dragOrigin = useRef(frame); const resizeOrigin = useRef(frame);
  const drag = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4,
    onPanResponderGrant: () => { dragOrigin.current = frameRef.current; },
    onPanResponderMove: (_event, gesture) => { const origin = dragOrigin.current; setFrame((current) => ({ ...current, x: Math.max(0, Math.min(boundsRef.current.width - current.width, origin.x + gesture.dx)), y: Math.max(0, Math.min(boundsRef.current.height - current.height, origin.y + gesture.dy)) })); },
  })).current;
  const resize = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { resizeOrigin.current = frameRef.current; },
    onPanResponderMove: (_event, gesture) => { const origin = resizeOrigin.current; setFrame((current) => ({ ...current, width: Math.max(116, Math.min(360, Math.min(boundsRef.current.width - current.x, origin.width + gesture.dx))), height: Math.max(154, Math.min(480, Math.min(boundsRef.current.height - current.y, origin.height + gesture.dy))) })); },
  })).current;
  return <View {...drag.panHandlers} style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1.5, borderColor: focused || spotlighted ? colors.accent : 'rgba(255,255,255,0.82)', shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 9 }}>
    <VideoTrack trackRef={track} objectFit="cover" style={{ width: '100%', height: '100%' }} />
    <TouchableOpacity onPress={onFocus} accessibilityRole="button" accessibilityLabel={'Focus LIVE video for ' + (track.participant.name || track.participant.identity)} style={{ position: 'absolute', left: 5, right: 5, bottom: 5, paddingHorizontal: 7, paddingVertical: 6, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.76)' }}><Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>{track.participant.name || track.participant.identity}</Text><Text style={{ color: '#D9D9E8', fontSize: 8, fontWeight: '800', marginTop: 1 }}>{track.participant.identity === creatorId ? 'HOST' : spotlighted ? '✦ SPOTLIGHT' : 'GUEST'} · DRAG TO MOVE</Text></TouchableOpacity>
    <View {...resize.panHandlers} accessibilityRole="adjustable" accessibilityLabel={'Resize ' + (track.participant.name || track.participant.identity) + ' video frame'} style={{ position: 'absolute', right: 0, top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomLeftRadius: 12, backgroundColor: 'rgba(0,0,0,0.78)' }}><Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '900' }}>↘</Text></View>
  </View>;
}
function LiveMenuAction({ icon, label, accessibilityLabel, onPress, colors, disabled = false, danger = false, loading = false }) {
  const tint = danger ? colors.danger : colors.primary;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled, busy: loading }}
      style={{
        width: '100%',
        minHeight: 48,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: danger ? hexToRgba(colors.danger, 0.32) : colors.border,
        backgroundColor: hexToRgba(colors.surface, 0.94),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: 10,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      {loading ? <ActivityIndicator size="small" color={tint} /> : <Ionicons name={icon} size={19} color={tint} />}
      <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700', textAlign: 'left', flex: 1 }}>{label}</Text>
    </TouchableOpacity>
  );
}

function getReplayQuotaLabel(quota, replayStatus) {
  if (replayStatus === 'recording') return 'Recording active · 5 min maximum · private for 7 days';
  if (replayStatus === 'processing' || replayStatus === 'starting') return 'Replay is being prepared; the project quota is reserved.';
  if (!quota) return 'Replay usage is unavailable; new recordings are paused for safety.';
  if (replayStatus === 'ready') return 'Saved replay ready · expires after 7 days';
  if (quota.canStart) return 'Project-wide ' + quota.remainingMinutes + ' min left this month · 5 min max per replay';
  if (quota.blockedReason === 'active_replay') return 'Another LIVE is using the project replay slot.';
  if (quota.blockedReason === 'storage_limit') return 'Replay storage safety limit reached; new recording is paused.';
  if (quota.blockedReason === 'monthly_limit') {
    return quota.remainingMinutes > 0
      ? quota.remainingMinutes + ' min remain, but a full 5-min replay cannot be reserved.'
      : 'The project monthly replay allowance is used.';
  }
  if (quota.blockedReason === 'disabled') return 'Replay recording is not enabled on this server.';
  return 'Replay recording is temporarily unavailable.';
}

function LiveMedia({ streamId, creatorId, creatorMode, timeoutLabel, timeoutWarning, timeoutExpired, onOpenCreatorProfile, onOpenGuestQueue, onOpenModeration, onOpenReports, onShare, onNotInterested, onBlockCreator, onOpenEconomy, onOpenPresentation, onOpenInteractions, publisherMode, mediaMode = 'video', cameraEnabled, microphoneEnabled, onToggleCamera, onToggleMicrophone, moderatorMode, canManageGuests, canRequestGuest, guestApproved, guestRequestStatus, guestRequests, showGuestRequests, title, experienceMode = 'broadcast', category = 'social', comments, reports, showReports, participants, showParticipants, draft, setDraft, onComment, onReact, onRealtimeFeedSignal, floatingReactions, onRemoveFloatingReaction, onReport, onHide, onEnd, onToggleReports, onReviewReport, onToggleParticipants, onSetModerator, onInviteGuest, onMuteGuest, onRemoveGuest, onRemoveParticipant, onSpotlightGuest, onDemoteToViewer, replayEnabled, replayAvailability, replayQuota, replayStatus, replayBusy, onStartReplay, onStopReplay, onViewReplay, onRequestGuest, onJoinGuest, onToggleGuestRequests, onReviewGuestRequest, busy }) {
  const { colors, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: roomViewportWidth } = useWindowDimensions();
  const compactRoomHeader = roomViewportWidth < 390;
  const room = useRoomContext();
  const [showOverlayMenu, setShowOverlayMenu] = useState(false);
  const [qualityMode, setQualityMode] = useState('auto');
  const [stageLayoutMode, setStageLayoutMode] = useState('auto');
  const [screenShareEnabled, setScreenShareEnabled] = useState(false);
  const [liveCaption, setLiveCaption] = useState(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [captionBusy, setCaptionBusy] = useState(false);
  const [showCaptionComposer, setShowCaptionComposer] = useState(false);
  const cycleStageLayout = () => {
    const modes = ['auto', 'spotlight', 'gallery', 'sidebar'];
    setStageLayoutMode((current) => modes[(modes.indexOf(current) + 1) % modes.length]);
  };

  useEffect(() => {
    const onDataReceived = (payload, _participant, _kind, topic) => {
      const caption = decodeLiveCaptionPacket(payload, topic);
      if (caption) { setLiveCaption(caption); return; }
      if (isLiveFeedInvalidation(payload, topic)) onRealtimeFeedSignal?.();
    };
    const onReconnected = () => onRealtimeFeedSignal?.();
    room.on(RoomEvent.DataReceived, onDataReceived);
    room.on(RoomEvent.Reconnected, onReconnected);
    return () => {
      room.off(RoomEvent.DataReceived, onDataReceived);
      room.off(RoomEvent.Reconnected, onReconnected);
    };
  }, [room, onRealtimeFeedSignal]);

  useEffect(() => {
    if (!liveCaption) return undefined;
    const timer = setTimeout(() => setLiveCaption(null), Math.max(0, liveCaption.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [liveCaption]);

  const sendManualCaption = useCallback(async () => {
    const text = captionDraft.trim();
    if (!streamId || !text || text.length > 280 || captionBusy) return;
    setCaptionBusy(true);
    try {
      await publishLiveCaption(streamId, text);
      setCaptionDraft('');
      setShowCaptionComposer(false);
    } catch (error) {
      Alert.alert('Caption not sent', error?.message || 'Your caption could not be shared with the LIVE audience.');
    } finally {
      setCaptionBusy(false);
    }
  }, [captionBusy, captionDraft, streamId]);

  const chooseGuestMode = () => Alert.alert('Join LIVE stage', 'Choose how you want to join.', [
    { text: 'Video Join', onPress: () => onJoinGuest?.('video') },
    { text: 'Audio Join', onPress: () => onJoinGuest?.('audio') },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const applyVideoQuality = (mode) => {
    const quality = mode === 'low' ? VideoQuality.LOW : mode === 'medium' ? VideoQuality.MEDIUM : VideoQuality.HIGH;
    room.remoteParticipants.forEach((participant) => {
      participant.trackPublications.forEach((publication) => {
        if (publication.kind === Track.Kind.Video && typeof publication.setVideoQuality === 'function') {
          publication.setVideoQuality(quality);
        }
      });
    });
    setQualityMode(mode);
  };

  useEffect(() => {
    const onTrackSubscribed = (_track, publication) => {
      if (publication?.kind !== Track.Kind.Video || typeof publication.setVideoQuality !== 'function') return;
      const quality = qualityMode === 'low' ? VideoQuality.LOW : qualityMode === 'medium' ? VideoQuality.MEDIUM : VideoQuality.HIGH;
      publication.setVideoQuality(quality);
    };
    room.on(RoomEvent.TrackSubscribed, onTrackSubscribed);
    return () => room.off(RoomEvent.TrackSubscribed, onTrackSubscribed);
  }, [room, qualityMode]);

  const [showComments, setShowComments] = useState(true);
  const [focusedStageIdentity, setFocusedStageIdentity] = useState(null);
  const connectedViewerCount = participants.filter((item) => item.joined && item.role === 'viewer').length;
  const onStageGuestCount = participants.filter((item) => item.joined && item.role === 'guest').length;
  const availableGuestSlots = Math.max(0, 5 - onStageGuestCount);
  useEffect(() => {
    let active = true;
    const heartbeat = () => {
      if (!active || !isAppForeground() || room.state !== 'connected' || !streamId) return;
      backendFetch(`/live/${streamId}/heartbeat`, { method: 'POST' })
        .catch((error) => { if (active) console.warn('[live] presence heartbeat failed:', error?.message || error); });
    };
    heartbeat();
    room.on(RoomEvent.Connected, heartbeat);
    room.on(RoomEvent.Reconnected, heartbeat);
    const interval = setInterval(heartbeat, 30_000);
    return () => {
      active = false;
      clearInterval(interval);
      room.off(RoomEvent.Connected, heartbeat);
      room.off(RoomEvent.Reconnected, heartbeat);
    };
  }, [room, streamId]);
  const [spotlightUserId, setSpotlightUserId] = useState(() => (
    [...room.remoteParticipants.values()].find((participant) => participant.attributes?.zannychat_spotlight === 'true')?.identity || null
  ));
  useEffect(() => {
    const onParticipantAttributesChanged = (_changed, participant) => {
      const active = participant.attributes?.zannychat_spotlight === 'true';
      setSpotlightUserId((current) => active ? participant.identity : (current === participant.identity ? null : current));
    };
    room.on(RoomEvent.ParticipantAttributesChanged, onParticipantAttributesChanged);
    return () => room.off(RoomEvent.ParticipantAttributesChanged, onParticipantAttributesChanged);
  }, [room]);
  useEffect(() => {
    const onParticipantPermissionsChanged = (_previousPermissions, participant) => {
      if (participant.identity === room.localParticipant.identity && participant.permissions?.canPublish === false) {
        onDemoteToViewer?.();
      }
    };
    room.on(RoomEvent.ParticipantPermissionsChanged, onParticipantPermissionsChanged);
    return () => room.off(RoomEvent.ParticipantPermissionsChanged, onParticipantPermissionsChanged);
  }, [room, onDemoteToViewer]);
  const tracks = useTracks([Track.Source.Camera]);
  const screenShareTracks = useTracks([Track.Source.ScreenShare]);
  const audioTracks = useTracks([Track.Source.Microphone]);
  const videos = tracks.filter(isTrackReference);
  const screenShares = screenShareTracks.filter(isTrackReference);
  const stageVideos = screenShares.length ? screenShares : videos;
  const spotlightVideo = stageVideos.find((track) => track.participant.identity === spotlightUserId);
  const creatorVideo = stageVideos.find((track) => track.participant.identity === creatorId);
  const focusedStageVideo = stageVideos.find((track) => track.participant.identity === focusedStageIdentity);
  const themedVideoChat = experienceMode === 'video_chat';
  const audioRoom = experienceMode === 'audio_room';
  const galleryStage = stageLayoutMode === 'gallery';
  const mainStageVideo = screenShares[0] || (galleryStage ? null : stageLayoutMode === 'spotlight' || stageLayoutMode === 'sidebar'
    ? spotlightVideo || focusedStageVideo || creatorVideo || stageVideos[0] || null
    : themedVideoChat ? null : focusedStageVideo || spotlightVideo || creatorVideo || stageVideos[0] || null);
  const floatingGuestVideos = screenShares.length ? [] : galleryStage || (themedVideoChat && stageLayoutMode === 'auto') ? videos : mainStageVideo
    ? videos.filter((track) => track.participant.identity !== mainStageVideo.participant.identity)
    : [];
  const videoIdentities = new Set(videos.map((track) => track.participant.identity));
  const audioOnlyParticipants = audioTracks.filter(isTrackReference)
    .filter((track) => !track.participant.isLocal && !videoIdentities.has(track.participant.identity));
  const hasLocalAudioOnly = publisherMode && microphoneEnabled && !cameraEnabled;
  const replayQuotaLabel = getReplayQuotaLabel(replayQuota, replayStatus);
  const replayActionBlocked = !['recording', 'ready'].includes(replayStatus) && replayQuota?.canStart !== true;
  const replayActionDisabled = replayBusy || ['starting', 'processing'].includes(replayStatus) || replayActionBlocked;
  const handleToggleCamera = useCallback(async () => {
    const nextEnabled = !cameraEnabled;
    try {
      await room.localParticipant.setCameraEnabled(nextEnabled);
      onToggleCamera(nextEnabled);
    } catch (error) {
      Alert.alert('Camera unavailable', error?.message || 'Camera permission is unavailable.');
    }
  }, [cameraEnabled, onToggleCamera, room]);
  const handleToggleMicrophone = useCallback(async () => {
    const nextEnabled = !microphoneEnabled;
    try {
      await room.localParticipant.setMicrophoneEnabled(nextEnabled);
      onToggleMicrophone(nextEnabled);
    } catch (error) {
      Alert.alert('Microphone unavailable', error?.message || 'Microphone permission is unavailable.');
    }
  }, [microphoneEnabled, onToggleMicrophone, room]);
  useEffect(() => {
    const syncScreenShare = () => setScreenShareEnabled(Boolean(room.localParticipant.getTrackPublication(Track.Source.ScreenShare)));
    room.on(RoomEvent.LocalTrackPublished, syncScreenShare);
    room.on(RoomEvent.LocalTrackUnpublished, syncScreenShare);
    syncScreenShare();
    return () => {
      room.off(RoomEvent.LocalTrackPublished, syncScreenShare);
      room.off(RoomEvent.LocalTrackUnpublished, syncScreenShare);
    };
  }, [room]);
  const handleToggleScreenShare = useCallback(async () => {
    try {
      await room.localParticipant.setScreenShareEnabled(!screenShareEnabled);
      setScreenShareEnabled(!screenShareEnabled);
      setShowOverlayMenu(false);
    } catch (error) {
      Alert.alert('Screen share unavailable', error?.message || 'Screen capture could not be started. Check the device permission and try again.');
    }
  }, [room, screenShareEnabled]);
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ position: 'absolute', zIndex: 20, top: Math.max(insets.top + 8, Platform.OS === 'android' ? 38 : 52), left: 14, right: 14, padding: 10, borderRadius: 22, backgroundColor: hexToRgba(colors.surface, 0.97), borderWidth: 1, borderColor: hexToRgba(colors.accent, 0.34), shadowColor: colors.primary, shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: compactRoomHeader ? 6 : 10 }}>
            <View style={{ backgroundColor: colors.danger, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: hexToRgba(colors.danger, 0.4) }}>
              <Text style={[typography.small, { color: colors.onDanger, fontWeight: '900', letterSpacing: 0.5 }]}>● LIVE</Text>
            </View>
            <Text numberOfLines={1} style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1, minWidth: 0 }]}>{title}</Text>
            {!compactRoomHeader ? (<View style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 9, backgroundColor: colors.primary, borderWidth: 1, borderColor: hexToRgba(colors.onPrimary, 0.24) }}><Text style={{ color: colors.onPrimary, fontSize: 9, fontWeight: '900', letterSpacing: 0.45 }}>{creatorMode ? 'HOST' : publisherMode ? 'GUEST' : moderatorMode ? 'MODERATOR' : 'VIEWER'}</Text></View>) : null}
            {creatorMode && replayEnabled ? <TouchableOpacity
              onPress={replayStatus === 'ready' ? onViewReplay : replayStatus === 'recording' ? onStopReplay : onStartReplay}
              disabled={replayActionDisabled}
              accessibilityRole="button"
              accessibilityLabel={replayStatus === 'ready' ? 'Watch saved LIVE replay' : replayStatus === 'recording' ? 'Stop LIVE replay recording' : 'Start LIVE replay recording'}
              accessibilityState={{ disabled: replayActionDisabled, busy: replayBusy }}
              style={{ minWidth: 52, height: 48, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 14, backgroundColor: replayStatus === 'recording' ? hexToRgba(colors.danger, 0.16) : hexToRgba(colors.primary, 0.16), borderWidth: 1, borderColor: replayStatus === 'recording' ? colors.danger : colors.border, opacity: replayActionDisabled ? 0.55 : 1 }}
            >
              {replayBusy || ['starting', 'processing'].includes(replayStatus) ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name={replayStatus === 'ready' ? 'play-circle-outline' : replayStatus === 'recording' ? 'stop-circle-outline' : 'radio-button-on-outline'} size={15} color={replayStatus === 'recording' ? colors.danger : colors.primary} />}
              <Text style={{ color: replayStatus === 'recording' ? colors.danger : colors.textPrimary, fontSize: 8, fontWeight: '900', letterSpacing: 0.2 }}>{replayBusy || ['starting', 'processing'].includes(replayStatus) ? 'WAIT' : replayStatus === 'ready' ? 'PLAY' : replayStatus === 'recording' ? 'STOP' : 'REC'}</Text>
            </TouchableOpacity> : null}
            <TouchableOpacity onPress={() => setShowOverlayMenu((value) => !value)} accessibilityRole="button" accessibilityLabel={showOverlayMenu ? 'Close LIVE controls menu' : 'Open LIVE controls menu'} style={{ width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.16), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.3) }}>
              <Ionicons name={showOverlayMenu ? 'close' : 'ellipsis-horizontal'} size={21} color={colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={onEnd} disabled={busy} accessibilityRole="button" accessibilityLabel={creatorMode ? 'End LIVE broadcast' : 'Leave LIVE stream'} accessibilityState={{ disabled: busy }} style={{ minWidth: creatorMode ? 82 : 70, height: 48, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: creatorMode ? colors.danger : hexToRgba(colors.surface, 0.92), borderWidth: 1, borderColor: creatorMode ? hexToRgba(colors.danger, 0.65) : colors.border, opacity: busy ? 0.55 : 1 }}>
              <Text style={{ color: creatorMode ? colors.onDanger : colors.textPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.35 }}>{creatorMode ? 'END LIVE' : 'LEAVE'}</Text>
            </TouchableOpacity>
          </View>
          {creatorMode && timeoutLabel ? <View accessibilityRole="timer" accessibilityLabel={timeoutExpired ? 'LIVE time limit reached; ending automatically' : timeoutWarning ? 'LIVE ends in less than ten minutes' : 'LIVE time remaining ' + timeoutLabel} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: timeoutWarning ? colors.danger : hexToRgba(colors.accent, 0.12), borderWidth: 1, borderColor: timeoutWarning ? hexToRgba(colors.onDanger, 0.35) : hexToRgba(colors.accent, 0.3) }}><Ionicons name="timer-outline" size={14} color={timeoutWarning ? colors.onDanger : colors.accent} /><Text style={{ color: timeoutWarning ? colors.onDanger : colors.textPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.35 }}>{timeoutExpired ? 'TIME LIMIT REACHED · ENDING' : timeoutWarning ? 'ENDS IN ' + timeoutLabel : 'TIME LEFT ' + timeoutLabel}</Text></View> : null}
          {creatorMode && replayEnabled ? <View accessibilityRole="summary" style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 7, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: hexToRgba(colors.surface, 0.82), borderWidth: 1, borderColor: colors.border, maxWidth: '100%' }}>
            <Ionicons name={replayQuota?.canStart ? 'cloud-done-outline' : 'information-circle-outline'} size={13} color={replayQuota?.canStart ? colors.primary : colors.textSecondary} />
            <Text numberOfLines={2} style={{ color: colors.textSecondary, fontSize: 9, fontWeight: '800', flexShrink: 1 }}>{replayQuotaLabel}</Text>
          </View> : null}

          {showOverlayMenu && <ScrollView
            style={{ position: 'absolute', top: 62, right: 0, width: 236, maxHeight: '58%', zIndex: 40, borderRadius: 18, padding: 8, backgroundColor: hexToRgba(colors.surface, 0.98), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.28), shadowColor: '#000', shadowOpacity: 0.24, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 14 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 6, paddingBottom: 4 }}
          >
            {!creatorMode && onOpenCreatorProfile ? <LiveMenuAction icon="person-circle-outline" label="Creator" accessibilityLabel="Open LIVE creator profile" onPress={onOpenCreatorProfile} colors={colors} /> : null}
            {onOpenEconomy ? <LiveMenuAction icon="sparkles-outline" label="Gifts · PK · Translate" accessibilityLabel="Open LIVE gifts, PK battle and translation tools" onPress={onOpenEconomy} colors={colors} /> : null}
            {onOpenInteractions ? <LiveMenuAction icon="chatbox-ellipses-outline" label="Audience Interaction" accessibilityLabel="Open LIVE audience polls and interactions" onPress={() => { setShowOverlayMenu(false); onOpenInteractions(); }} colors={colors} /> : null}
            {(creatorMode || moderatorMode) ? <LiveMenuAction icon="text-outline" label="Manual captions" accessibilityLabel="Open manual LIVE caption composer" onPress={() => { setShowOverlayMenu(false); setShowCaptionComposer(true); }} colors={colors} /> : null}
            {creatorMode && canManageGuests && onOpenGuestQueue ? <LiveMenuAction icon="person-add-outline" label="Guest queue" accessibilityLabel="Open full LIVE guest queue" onPress={onOpenGuestQueue} colors={colors} /> : null}
            {creatorMode && onOpenModeration ? <LiveMenuAction icon="shield-checkmark-outline" label="Moderation" accessibilityLabel="Open LIVE participant moderation" onPress={onOpenModeration} colors={colors} /> : null}
            {moderatorMode && onOpenReports ? <LiveMenuAction icon="flag-outline" label="Reports" accessibilityLabel="Open LIVE safety reports workspace" onPress={onOpenReports} colors={colors} /> : null}
            <LiveMenuAction icon={showComments ? 'chatbubbles-outline' : 'chatbubble-outline'} label={showComments ? 'Clean mode' : 'Exit clean mode'} accessibilityLabel={showComments ? 'Hide LIVE comments and reactions with clean mode' : 'Restore LIVE comments and reactions'} onPress={() => setShowComments((value) => !value)} colors={colors} />
            <LiveMenuAction icon="share-social-outline" label="Share LIVE" accessibilityLabel="Share this LIVE stream" onPress={onShare} colors={colors} />
            {publisherMode && !audioRoom ? <LiveMenuAction icon="desktop-outline" label={screenShareEnabled ? 'Stop screen sharing' : (Platform.OS === 'ios' ? 'Share this app screen' : 'Share screen')} accessibilityLabel={screenShareEnabled ? 'Stop sharing your screen' : (Platform.OS === 'ios' ? 'Share this app screen with LIVE participants' : 'Share your screen with LIVE participants')} onPress={handleToggleScreenShare} colors={colors} /> : null}
            {publisherMode && !audioRoom && onOpenPresentation ? <LiveMenuAction icon="easel-outline" label="Presentation Studio" accessibilityLabel="Open LIVE Presentation Studio" onPress={() => { setShowOverlayMenu(false); onOpenPresentation({ screenShareEnabled }); }} colors={colors} /> : null}
            {!audioRoom ? <LiveMenuAction icon="grid-outline" label={`Stage layout · ${stageLayoutMode}`} accessibilityLabel={`Change LIVE stage layout, currently ${stageLayoutMode}`} onPress={cycleStageLayout} colors={colors} /> : null}
            <LiveMenuAction icon="speedometer-outline" label={`Quality · ${qualityMode.toUpperCase()}`} accessibilityLabel={`Change LIVE video quality, currently ${qualityMode}`} onPress={() => { const modes = ['auto', 'low', 'medium', 'high']; applyVideoQuality(modes[(modes.indexOf(qualityMode) + 1) % modes.length]); }} colors={colors} />
            {!creatorMode ? <LiveMenuAction icon="eye-off-outline" label="Not interested" accessibilityLabel="Show fewer LIVE streams from this creator" onPress={() => { setShowOverlayMenu(false); onNotInterested?.(); }} colors={colors} /> : null}
            {!creatorMode ? <LiveMenuAction icon="ban-outline" label="Block creator" accessibilityLabel="Block this LIVE creator and leave the room" onPress={() => { setShowOverlayMenu(false); onBlockCreator?.(); }} colors={colors} /> : null}
            <LiveMenuAction icon="volume-high-outline" label="Audio output" accessibilityLabel="Choose LIVE audio output" onPress={chooseNativeAudioOutput} colors={colors} />
            {creatorMode ? <LiveMenuAction icon="people-outline" label="Participants" accessibilityLabel="Open Creator Studio" onPress={onToggleParticipants} colors={colors} /> : null}
            {creatorMode && canManageGuests ? <LiveMenuAction icon="person-add-outline" label="Requests" accessibilityLabel="Review guest requests" onPress={onToggleGuestRequests} colors={colors} /> : null}
            {creatorMode && !replayEnabled ? <View accessibilityRole="summary" style={{ justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: hexToRgba(colors.surface, 0.72), borderWidth: 1, borderColor: colors.border }}><Text style={{ color: colors.textPrimary, fontSize: 10, fontWeight: '800' }}>{replayAvailability === 'checking' ? 'Checking replay setup…' : replayAvailability === 'unavailable' ? 'Replay setup could not be checked' : 'Replay recording unavailable'}</Text><Text style={{ color: colors.textSecondary, fontSize: 9, maxWidth: 190 }}>{replayAvailability === 'unavailable' ? 'Try again later. Your LIVE broadcast is unaffected.' : replayAvailability === 'checking' ? 'Please wait' : 'Replay recording is not enabled for this server.'}</Text></View> : null}
            {moderatorMode ? <LiveMenuAction icon="shield-checkmark-outline" label="Report panel" accessibilityLabel="Open LIVE safety reports" onPress={onToggleReports} colors={colors} /> : null}
          </ScrollView>}
        </View>
        <View style={{ ...StyleSheet.absoluteFillObject, backgroundColor: '#05050A' }}>
          {mainStageVideo ? (
            <View style={{ ...StyleSheet.absoluteFillObject, overflow: 'hidden', backgroundColor: '#05050A' }}>
              <VideoTrack trackRef={mainStageVideo} objectFit={screenShares.length ? 'contain' : 'cover'} style={{ width: '100%', height: '100%' }} />
              {screenShares.length > 0 && <View pointerEvents="none" style={{ position: 'absolute', top: 14, left: 14, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 11, backgroundColor: 'rgba(5,5,12,0.78)', borderWidth: 1, borderColor: hexToRgba(colors.accent, 0.42) }}><Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.45 }}>SCREEN SHARING · {screenShares[0].participant.name || screenShares[0].participant.identity}</Text></View>}
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 190, backgroundColor: 'rgba(4,5,12,0.34)' }} />
              <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 330, backgroundColor: 'rgba(4,5,12,0.56)' }} />
              <View style={{ position: 'absolute', left: 16, bottom: 330, maxWidth: '72%', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 13, backgroundColor: 'rgba(5,6,14,0.62)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>
                <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 1 }}>{spotlightVideo?.participant.identity === mainStageVideo.participant.identity ? '✦ SPOTLIGHT' : mainStageVideo.participant.identity === creatorId ? 'HOST' : 'LIVE GUEST'}</Text>
                <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginTop: 3 }}>{mainStageVideo.participant.name || mainStageVideo.participant.identity}</Text>
              </View>
            </View>
          ) : (
            <View style={{ ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 38, backgroundColor: colors.background }}>
              {experienceMode !== 'broadcast' && <LiveCategoryBackdrop category={category} title={title} mode={experienceMode} />}
              <View style={{ width: 94, height: 94, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderWidth: 1, borderColor: hexToRgba(colors.onPrimary, 0.28) }}>
                <Ionicons name={audioOnlyParticipants.length || hasLocalAudioOnly ? 'mic' : 'videocam-outline'} size={42} color={colors.onPrimary} />
              </View>
              <Text style={[typography.heading, { color: colors.textPrimary, marginTop: 18, textAlign: 'center' }]}>{audioRoom ? 'The audio conversation is open' : themedVideoChat ? 'Your themed video stage' : audioOnlyParticipants.length || hasLocalAudioOnly ? 'LIVE audio is on' : creatorMode ? 'Your LIVE is starting' : 'Waiting for the creator video'}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 20 }]}>{audioRoom ? 'Take a seat, join the discussion and follow the active speaker.' : themedVideoChat ? 'Your creator and guest video frames float above the discussion theme.' : audioOnlyParticipants.length || hasLocalAudioOnly ? 'The conversation continues while cameras are off.' : 'Your LIVE stage will appear here when video is available.'}</Text>
              {audioRoom && <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 9, marginTop: 18, maxWidth: 340 }}>
                {hasLocalAudioOnly && <View style={{ minWidth: 112, alignItems: 'center', padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: hexToRgba(colors.accent, 0.55) }}><Text style={{ fontSize: 34 }}>💺</Text><Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '900', marginTop: 5 }}>YOU · {creatorMode ? 'HOST' : 'GUEST'}</Text><View style={{ marginTop: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.accent }}><Text style={{ color: colors.onAccent, fontSize: 9, fontWeight: '900' }}>Speaking seat</Text></View></View>}
                {audioOnlyParticipants.map((track) => <View key={track.participant.identity} style={{ minWidth: 112, alignItems: 'center', padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.20)' }}><Text style={{ fontSize: 34 }}>💺</Text><Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '900', marginTop: 5, maxWidth: 125 }}>{track.participant.name || track.participant.identity}</Text><View style={{ marginTop: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.accent }}><Text style={{ color: colors.onAccent, fontSize: 9, fontWeight: '900' }}>{track.participant.identity === creatorId ? 'HOST' : 'GUEST'} · AUDIO</Text></View></View>)}
                {Array.from({ length: Math.max(0, 6 - audioOnlyParticipants.length - (hasLocalAudioOnly ? 1 : 0)) }, (_, index) => <View key={'open-seat-' + index} accessibilityLabel={'Available LIVE seat ' + (index + 1)} style={{ minWidth: 112, alignItems: 'center', padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.035)', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.30)' }}><Text style={{ fontSize: 34, opacity: 0.65 }}>🪑</Text><Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '900', marginTop: 5 }}>OPEN SEAT</Text><Text style={{ color: 'rgba(255,255,255,0.62)', fontSize: 9, marginTop: 3 }}>Available</Text></View>)}
              </View>}
              {audioOnlyParticipants.map((track) => (
                <View key={track.participant.identity} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 13, backgroundColor: hexToRgba(colors.surface, 0.9), borderWidth: 1, borderColor: colors.border }}>
                  <Ionicons name="mic" size={15} color={colors.accent} />
                  <Text style={[typography.small, { color: colors.textPrimary }]}>{track.participant.identity === creatorId ? 'HOST' : 'GUEST'} · {track.participant.name || track.participant.identity} · Audio only</Text>
                </View>
              ))}
              {hasLocalAudioOnly && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 13, backgroundColor: hexToRgba(colors.surface, 0.9), borderWidth: 1, borderColor: colors.border }}><Ionicons name="mic" size={15} color={colors.accent} /><Text style={[typography.small, { color: colors.textPrimary }]}>You · {creatorMode ? 'Host' : 'Guest'} · Audio only</Text></View>}
            </View>
          )}
          {floatingGuestVideos.length > 0 && (
            <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, top: themedVideoChat ? 174 : 120, bottom: 250 }}>
              {floatingGuestVideos.slice(0, 5).map((item, index) => (
                <NativeFloatingGuestTile key={item.participant.identity} track={item} colors={colors} creatorId={creatorId}
                  index={index} count={floatingGuestVideos.length} layoutMode={stageLayoutMode} focused={focusedStageIdentity === item.participant.identity}
                  spotlighted={spotlightUserId === item.participant.identity}
                  onFocus={() => setFocusedStageIdentity(item.participant.identity)} />
              ))}
              {floatingGuestVideos.length > 5 && <View style={{ position: 'absolute', right: 0, bottom: 0, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.72)' }}><Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 11 }}>+{floatingGuestVideos.length - 5}</Text></View>}
            </View>
          )}
          {videos.length > 0 && (audioOnlyParticipants.length > 0 || hasLocalAudioOnly) && (
            <View style={{ position: 'absolute', left: 14, right: 126, bottom: 330, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {audioOnlyParticipants.map((track) => <View key={track.participant.identity} style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.62)' }}><Text style={{ color: '#FFFFFF', fontSize: 10 }}>{track.participant.name || track.participant.identity} · Audio</Text></View>)}
              {hasLocalAudioOnly && <View style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.62)' }}><Text style={{ color: '#FFFFFF', fontSize: 10 }}>You · Audio</Text></View>}
            </View>
          )}
          <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject }}>
            {floatingReactions.map((item, index) => <FloatingReaction key={item.id} item={item} index={index} onComplete={onRemoveFloatingReaction} />)}
          </View>
        </View>
        {publisherMode && (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, position: 'absolute', left: 14, right: 14, bottom: Math.max(insets.bottom + 54, Platform.OS === 'ios' ? 88 : 92), zIndex: 18, marginHorizontal: 0, marginTop: 0, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 20, backgroundColor: hexToRgba(colors.surface, 0.94), borderWidth: 1, borderColor: colors.border }}>
            {experienceMode !== 'audio_room' && <TouchableOpacity onPress={handleToggleCamera} accessibilityRole="button" accessibilityLabel={cameraEnabled ? 'Turn camera off and keep audio live' : 'Turn camera on'} style={{ minHeight: 48, minWidth: 132, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 12, borderRadius: 14, backgroundColor: cameraEnabled ? hexToRgba(colors.accent, 0.2) : hexToRgba(colors.surface, 0.9), borderWidth: 1, borderColor: colors.border }}>
              <Ionicons name={cameraEnabled ? 'videocam' : 'videocam-off'} size={18} color={colors.textPrimary} />
              <Text style={[typography.small, { color: colors.textPrimary }]}>{cameraEnabled ? 'Camera on' : 'Camera off'}</Text>
            </TouchableOpacity>}
            <TouchableOpacity onPress={handleToggleMicrophone} accessibilityRole="button" accessibilityLabel={microphoneEnabled ? 'Mute microphone' : 'Unmute microphone'} style={{ minHeight: 44, minWidth: 132, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 12, borderRadius: 14, backgroundColor: microphoneEnabled ? hexToRgba(colors.accent, 0.2) : hexToRgba(colors.danger, 0.16), borderWidth: 1, borderColor: colors.border }}>
              <Ionicons name={microphoneEnabled ? 'mic' : 'mic-off'} size={18} color={colors.textPrimary} />
              <Text style={[typography.small, { color: colors.textPrimary }]}>{microphoneEnabled ? 'Mic on' : 'Mic muted'}</Text>
            </TouchableOpacity>
          </View>
        )}
        {showComments && <View style={{ position: 'absolute', left: 14, right: 126, bottom: Math.max(insets.bottom + 186, Platform.OS === 'ios' ? 220 : 224), zIndex: 17, maxHeight: 72, marginHorizontal: 0, marginTop: 0, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 17, backgroundColor: 'rgba(8,9,18,0.52)', borderWidth: 1, borderColor: colors.border }}>
          <FlatList keyboardShouldPersistTaps="handled" data={comments.slice(-2)} keyExtractor={(item) => item.id} renderItem={({ item }) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 }}>
              <Text numberOfLines={1} style={[typography.small, { color: colors.accent, flexShrink: 1, maxWidth: '38%' }]}>{item.user_name || 'ZannyChat user'}</Text>
              <Text style={[typography.caption, { color: '#FFFFFF', flex: 1, minWidth: 0 }]}>{item.body}</Text>
              {moderatorMode && <TouchableOpacity onPress={() => onHide(item.id)} accessibilityRole="button" accessibilityLabel="Hide LIVE comment"><Ionicons name="eye-off-outline" color={colors.textSecondary} size={17} /></TouchableOpacity>}
            </View>
          )} ListEmptyComponent={<Text style={{ color: colors.textSecondary, paddingVertical: 8 }}>Be the first to say hello.</Text>} />
        </View>}
        {showParticipants && creatorMode && (
          <View style={{ position: 'absolute', left: 14, right: 14, top: Math.max(insets.top + 76, Platform.OS === 'android' ? 100 : 114), zIndex: 30, maxHeight: 280, padding: 15, borderRadius: 21, backgroundColor: hexToRgba(colors.surface, 0.97), borderWidth: 1, borderColor: hexToRgba(colors.accent, 0.28) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <View>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary, fontSize: 17 }]}>Creator Studio</Text>
                <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>Live audience and stage controls</Text>
              </View>
              <View style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, backgroundColor: hexToRgba(colors.accent, 0.14) }}>
                <Text style={[typography.caption, { color: colors.accent, fontWeight: '800' }]}>HOST</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 7, marginBottom: 10 }}>
              <View style={{ flex: 1, minWidth: 0, padding: 11, borderRadius: 14, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border }}>
                <Text style={[typography.heading, { color: colors.textPrimary }]}>{connectedViewerCount}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>Viewers listed</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, padding: 9, borderRadius: 12, backgroundColor: colors.surface }}>
                <Text style={[typography.heading, { color: colors.textPrimary }]}>{onStageGuestCount}/5</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>Guests on stage</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0, padding: 9, borderRadius: 12, backgroundColor: colors.surface }}>
                <Text style={[typography.heading, { color: colors.textPrimary }]}>{availableGuestSlots}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>Open slots</Text>
              </View>
            </View>
            <FlatList keyboardShouldPersistTaps="handled" data={participants} keyExtractor={(item) => item.userId} renderItem={({ item }) => (
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.border }}>
                <Text numberOfLines={1} style={[typography.small, { color: colors.textPrimary, flex: 1, minWidth: 90 }]}>{item.name}{item.stage ? ' · On stage' : !item.joined ? ' · offline' : ''}</Text>
                {canManageGuests && item.joined && item.role === 'viewer' && <TouchableOpacity onPress={() => onInviteGuest(item.userId)} disabled={busy || item.guestInvited} accessibilityRole="button" accessibilityLabel={item.guestInvited ? 'Guest already invited to stage' : 'Invite viewer to LIVE stage'}>
                  <Text style={{ color: item.guestInvited ? colors.textSecondary : colors.accent, fontWeight: '800', fontSize: 10 }}>{item.guestInvited ? 'Invited' : 'Invite to stage'}</Text>
                </TouchableOpacity>}
                {item.stage && <TouchableOpacity onPress={() => onMuteGuest(item.userId, !item.microphoneMuted)} disabled={busy} accessibilityRole="button" accessibilityLabel={item.microphoneMuted ? 'Unmute guest microphone' : 'Mute guest microphone'}>
                  <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 10 }}>{item.microphoneMuted ? 'Unmute mic' : 'Mute mic'}</Text>
                </TouchableOpacity>}
                {item.stage && <TouchableOpacity onPress={() => onSpotlightGuest(item.userId, !item.spotlighted)} disabled={busy} accessibilityRole="button" accessibilityLabel={item.spotlighted ? 'Remove guest spotlight' : 'Spotlight guest'}>
                  <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 10 }}>{item.spotlighted ? 'Unspotlight' : 'Spotlight'}</Text>
                </TouchableOpacity>}
                {item.stage && <TouchableOpacity onPress={() => onRemoveGuest(item.userId)} disabled={busy} accessibilityRole="button" accessibilityLabel="Move guest back to LIVE audience">
                  <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 10 }}>Move to audience</Text>
                </TouchableOpacity>}
                {item.joined && <TouchableOpacity onPress={() => onRemoveParticipant(item.userId, item.name)} disabled={busy} accessibilityRole="button" accessibilityLabel={'Remove ' + item.name + ' from this LIVE stream'}>
                  <Text style={{ color: colors.danger, fontWeight: '900', fontSize: 10 }}>Remove from LIVE</Text>
                </TouchableOpacity>}
                {(item.moderator || item.joined) && <TouchableOpacity onPress={() => onSetModerator(item.userId, !item.moderator)} accessibilityRole="button" accessibilityLabel={item.moderator ? `Remove ${item.name} as LIVE moderator` : `Make ${item.name} a LIVE moderator`}>
                  <Text style={{ color: item.moderator ? colors.danger : colors.accent, fontWeight: '800', fontSize: 10 }}>{item.moderator ? 'Remove moderator' : 'Make moderator'}</Text>
                </TouchableOpacity>}
              </View>
            )} ListEmptyComponent={<Text style={[typography.caption, { color: colors.textSecondary }]}>No viewers are currently connected.</Text>} />
          </View>
        )}
        {showGuestRequests && canManageGuests && (
          <View style={{ position: 'absolute', left: 14, right: 14, top: Platform.OS === 'android' ? 100 : 114, zIndex: 30, maxHeight: 210, padding: 14, borderRadius: 20, backgroundColor: hexToRgba(colors.surface, 0.97), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.24) }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '900', marginBottom: 6 }}>Guest requests ({guestRequests.length})</Text>
            <FlatList keyboardShouldPersistTaps="handled" data={guestRequests} keyExtractor={(item) => item.user_id} renderItem={({ item }) => (
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.border }}>
                <View style={{ width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginRight: 8, backgroundColor: item.avatarColor || colors.primary }}><Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '900' }}>{(item.name || 'G').trim().charAt(0).toUpperCase()}</Text></View>
                <View style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '800' }}>{item.name || item.user_id}</Text><Text style={{ color: colors.textSecondary, fontSize: 10, marginTop: 2 }}>Requested to join your stage</Text></View>
                <TouchableOpacity onPress={() => onReviewGuestRequest(item.user_id, 'accepted')} accessibilityRole="button" accessibilityLabel={`Approve LIVE guest request from ${item.name}`}><Text style={{ color: colors.success, fontWeight: '800', fontSize: 11, marginRight: 10 }}>Approve</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => onReviewGuestRequest(item.user_id, 'declined')} accessibilityRole="button" accessibilityLabel={`Decline LIVE guest request from ${item.name}`}><Text style={{ color: colors.danger, fontWeight: '800', fontSize: 11 }}>Decline</Text></TouchableOpacity>
              </View>
            )} ListEmptyComponent={<Text style={{ color: colors.textSecondary, fontSize: 12 }}>No pending guest requests.</Text>} />
          </View>
        )}
        {showReports && moderatorMode && (
          <View style={{ position: 'absolute', left: 14, right: 14, top: Platform.OS === 'android' ? 100 : 114, zIndex: 30, maxHeight: 210, padding: 14, borderRadius: 20, backgroundColor: hexToRgba(colors.surface, 0.97), borderWidth: 1, borderColor: hexToRgba(colors.danger, 0.22) }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '900', marginBottom: 6 }}>LIVE safety reports ({reports.length})</Text>
            <FlatList keyboardShouldPersistTaps="handled" data={reports} keyExtractor={(item) => item.id} renderItem={({ item }) => (
              <View style={{ paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.border }}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{item.reason} · {item.status}</Text>
                {!!item.details && <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{item.details}</Text>}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  {item.status === 'open' && <TouchableOpacity onPress={() => onReviewReport(item.id, 'reviewing')} accessibilityRole="button" accessibilityLabel={`Review ${item.reason} LIVE report`}><Text style={{ color: colors.accent, fontWeight: '800', fontSize: 11 }}>Review</Text></TouchableOpacity>}
                  {['open','reviewing'].includes(item.status) && <TouchableOpacity onPress={() => onReviewReport(item.id, 'resolved')} accessibilityRole="button" accessibilityLabel={`Resolve ${item.reason} LIVE report`}><Text style={{ color: colors.success, fontWeight: '800', fontSize: 11 }}>Resolve</Text></TouchableOpacity>}
                  {['open','reviewing'].includes(item.status) && <TouchableOpacity onPress={() => onReviewReport(item.id, 'dismissed')} accessibilityRole="button" accessibilityLabel={`Dismiss ${item.reason} LIVE report`}><Text style={{ color: colors.danger, fontWeight: '800', fontSize: 11 }}>Dismiss</Text></TouchableOpacity>}
                </View>
              </View>
            )} ListEmptyComponent={<Text style={{ color: colors.textSecondary, fontSize: 12 }}>No reports have been submitted.</Text>} />
          </View>
        )}
        {showComments && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 }} style={{ position: 'absolute', left: 12, right: 120, bottom: Math.max(insets.bottom + 123, Platform.OS === 'ios' ? 157 : 161), zIndex: 18, paddingHorizontal: 0, paddingTop: 0 }}>
          {Object.entries(LIVE_REACTION_EMOJI).map(([reaction, emoji]) => (
            <TouchableOpacity key={reaction} disabled={busy} onPress={() => onReact(reaction)} accessibilityRole="button" accessibilityLabel={'Send ' + reaction + ' reaction'} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.surface, 0.92), borderWidth: 1, borderColor: colors.border, paddingHorizontal: 7, borderRadius: 16 }}>
              <Text style={{ fontSize: 20 }}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, position: 'absolute', left: 12, right: 12, bottom: Math.max(insets.bottom + 12, Platform.OS === 'ios' ? 24 : 28), zIndex: 19, marginHorizontal: 0, marginTop: 0, marginBottom: 0, padding: 8, paddingBottom: 8, borderRadius: 20, backgroundColor: 'rgba(8,9,18,0.88)', borderWidth: 1, borderColor: colors.border }}>
          <TextInput value={draft} onChangeText={(v) => setDraft(v.slice(0, 500))} maxLength={500} placeholder="Say something kind…" placeholderTextColor={colors.textSecondary} style={{ flex: 1, minWidth: 0, backgroundColor: colors.surfaceAlt, color: colors.textPrimary, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11 }} />
          <TouchableOpacity disabled={busy || !draft.trim()} onPress={onComment} accessibilityRole="button" accessibilityLabel="Send LIVE comment" style={{ backgroundColor: colors.primary, padding: 12, borderRadius: 14 }}><Ionicons name="send" size={19} color={colors.onPrimary} /></TouchableOpacity>

          {!creatorMode && canRequestGuest && <TouchableOpacity disabled={busy || (guestRequestStatus === 'requested' && !guestApproved)} onPress={guestApproved ? chooseGuestMode : onRequestGuest} accessibilityRole="button" accessibilityLabel={guestApproved ? 'Choose audio or video to join LIVE as guest' : guestRequestStatus === 'requested' ? 'Guest request pending' : 'Request to join LIVE on stage'} style={{ backgroundColor: hexToRgba(colors.primary, 0.24), padding: 12, borderRadius: 14 }}><Ionicons name={guestApproved ? 'checkmark-circle-outline' : 'person-add-outline'} size={19} color={colors.onPrimary} /></TouchableOpacity>}
          {!creatorMode && <TouchableOpacity disabled={busy} onPress={onReport} accessibilityRole="button" accessibilityLabel="Report LIVE stream" style={{ backgroundColor: colors.surfaceAlt, padding: 12, borderRadius: 14 }}><Ionicons name="flag-outline" size={19} color={colors.textPrimary} /></TouchableOpacity>}
        </View>
      </View>
      {liveCaption && !showCaptionComposer ? <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 18, right: 18, bottom: Math.max(insets.bottom + 82, 108), zIndex: 28, alignItems: 'center' }}>
        <View style={{ maxWidth: 620, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 14, backgroundColor: 'rgba(4,5,12,0.88)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' }}>
          <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '800', textAlign: 'center', lineHeight: 23 }}>{liveCaption.text}</Text>
          <Text style={{ color: 'rgba(255,255,255,0.68)', fontSize: 9, fontWeight: '800', textAlign: 'center', marginTop: 4 }}>LIVE CAPTION · {liveCaption.language.toUpperCase()}</Text>
        </View>
      </View> : null}
      {showCaptionComposer && (creatorMode || moderatorMode) ? <View style={{ position: 'absolute', left: 14, right: 14, bottom: Math.max(insets.bottom + 78, 100), zIndex: 32, padding: 13, borderRadius: 18, backgroundColor: hexToRgba(colors.surface, 0.98), borderWidth: 1, borderColor: colors.primary, gap: 9 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Manual LIVE captions</Text>
          <TouchableOpacity onPress={() => setShowCaptionComposer(false)} accessibilityRole="button" accessibilityLabel="Close manual caption composer"><Ionicons name="close" size={20} color={colors.textSecondary} /></TouchableOpacity>
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 11 }}>Type a short caption for everyone in the room. It appears for 8 seconds and is not stored.</Text>
        <TextInput value={captionDraft} onChangeText={(value) => setCaptionDraft(value.slice(0, 280))} maxLength={280} multiline accessibilityLabel="Manual LIVE caption text" placeholder="Type the words being spoken…" placeholderTextColor={colors.textSecondary} style={{ minHeight: 54, maxHeight: 110, borderRadius: 12, padding: 11, backgroundColor: colors.background, color: colors.textPrimary, textAlignVertical: 'top' }} />
        <TouchableOpacity onPress={sendManualCaption} disabled={captionBusy || !captionDraft.trim()} accessibilityRole="button" accessibilityLabel="Send manual LIVE caption" accessibilityState={{ disabled: captionBusy || !captionDraft.trim(), busy: captionBusy }} style={{ minHeight: 44, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: captionBusy || !captionDraft.trim() ? 0.55 : 1 }}>
          {captionBusy ? <ActivityIndicator color={colors.onPrimary || '#FFFFFF'} /> : <Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>Send caption</Text>}
        </TouchableOpacity>
      </View> : null}
    </KeyboardAvoidingView>
  );
}

export default function LiveStreamScreen({ route, navigation }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const initialConnection = route.params?.connection && typeof route.params.connection === 'object' && !Array.isArray(route.params.connection)
    ? route.params.connection
    : null;
  const requestedStreamId = typeof route.params?.streamId === 'string'
    ? route.params.streamId
    : typeof initialConnection?.stream?.id === 'string' ? initialConnection.stream.id : null;
  const [recoveredStreamId, setRecoveredStreamId] = useState(null);
  const streamId = requestedStreamId || recoveredStreamId;
  const [connection, setConnection] = useState(initialConnection);
  const [connectionLoading, setConnectionLoading] = useState(!hasLiveConnectionCredentials(initialConnection));
  const [connectionRetry, setConnectionRetry] = useState(0);
  const creatorMode = connection?.role === 'creator';
  const moderatorMode = Boolean(creatorMode || connection?.canModerate);
  const stream = connection?.stream;
  const [timeoutClock, setTimeoutClock] = useState(Date.now());
  useEffect(() => {
    if (!creatorMode || !stream?.started_at) return undefined;
    const interval = setInterval(() => setTimeoutClock(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [creatorMode, stream?.id, stream?.started_at]);
  const timeoutRemainingMs = creatorMode ? getLiveBroadcastTimeRemaining(stream?.started_at, timeoutClock) : null;
  const timeoutLabel = timeoutRemainingMs === null ? '' : timeoutRemainingMs === 0 ? '00:00:00' : formatLiveBroadcastTimeRemaining(timeoutRemainingMs);
  const timeoutWarning = timeoutRemainingMs !== null && timeoutRemainingMs <= LIVE_BROADCAST_WARNING_MS;
  const [demotedToViewer, setDemotedToViewer] = useState(false);
  const [stageNotice, setStageNotice] = useState('');
  const publisherMode = Boolean(creatorMode || (connection?.role === 'guest' && connection?.canPublish === true && !demotedToViewer));
  const canManageGuests = Boolean(creatorMode && stream?.allow_guests);
  const canRequestGuest = Boolean(!publisherMode && stream?.allow_guests);
  const [comments, setComments] = useState([]);
  const [reports, setReports] = useState([]);
  const [showReports, setShowReports] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [showParticipants, setShowParticipants] = useState(false);
  const [guestRequests, setGuestRequests] = useState([]);
  const [showGuestRequests, setShowGuestRequests] = useState(false);
  const seenGuestRequestIds = useRef(new Set());
  const [guestApproved, setGuestApproved] = useState(false);
  const [guestRequestStatus, setGuestRequestStatus] = useState('none');
  const [floatingReactions, setFloatingReactions] = useState([]);
  const seenReactionIds = useRef(new Set());
  const commentsRefreshInFlight = useRef(false);
  const commentsRefreshQueued = useRef(false);
  const guestStatusRefreshInFlight = useRef(false);
  const guestDecisionInFlight = useRef(false);
  const guestRequestsRefreshInFlight = useRef(false);
  const replayRefreshInFlight = useRef(false);
  const reactionRequestInFlight = useRef(false);
  const lastReactionRequestAt = useRef(0);
  const studioParticipantsRefreshInFlight = useRef(false);
  const mediaVideoEnabled = Boolean(publisherMode && stream?.experience_mode !== 'audio_room' && connection?.mediaMode !== 'audio');
  const [cameraEnabled, setCameraEnabled] = useState(mediaVideoEnabled);
  useEffect(() => {
    setDemotedToViewer(false);
    setStageNotice('');
    setCameraEnabled(mediaVideoEnabled);
    setMicrophoneEnabled(publisherMode);
  }, [connection?.token, mediaVideoEnabled, publisherMode]);
  const handleDemotedToViewer = useCallback(() => {
    setDemotedToViewer(true);
    setCameraEnabled(false);
    setMicrophoneEnabled(false);
    setStageNotice('The creator moved you to the audience. You can keep watching the LIVE.');
  }, []);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(publisherMode);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [replayEnabled, setReplayEnabled] = useState(false);
  const [replayAvailability, setReplayAvailability] = useState('checking');
  const [replayQuota, setReplayQuota] = useState(null);
  const [replay, setReplay] = useState(null);
  const [replayBusy, setReplayBusy] = useState(false);
  const [error, setError] = useState('');
  const [economyOpen, setEconomyOpen] = useState(false);
  const [liveFeedSignal, setLiveFeedSignal] = useState(0);
  useEffect(() => {
    if (!route.params?.openLiveEconomy) return;
    setEconomyOpen(true);
    navigation.setParams?.({ openLiveEconomy: undefined });
  }, [route.params?.openLiveEconomy, navigation]);

  const endedRef = useRef(false);
  const leaveRef = useRef(null);
  const navigationExitPromptRef = useRef(false);
  const liveAuthOwnerRef = useRef(undefined);
  const connectionRequestRef = useRef(0);

  useEffect(() => {
    let active = true;
    const requestId = ++connectionRequestRef.current;
    if (!streamId) {
      let recoveredActiveStream = false;
      setConnection(null);
      setConnectionLoading(true);
      setError('');
      backendFetch('/live/creators/me/profile')
        .then((profile) => {
          const activeId = getActiveCreatorStreamId(profile);
          if (!activeId) throw new Error('No active LIVE broadcast was found on your creator account.');
          if (active && requestId === connectionRequestRef.current) {
            recoveredActiveStream = true;
            setRecoveredStreamId(activeId);
          }
        })
        .catch((recoveryError) => {
          if (active && requestId === connectionRequestRef.current) {
            setError(recoveryError?.message || 'Could not recover your active LIVE broadcast. Return to LIVE Hub and try again.');
          }
        })
        .finally(() => {
          if (active && requestId === connectionRequestRef.current && !recoveredActiveStream) setConnectionLoading(false);
        });
      return () => {
        active = false;
        if (connectionRequestRef.current === requestId) connectionRequestRef.current += 1;
      };
    }
    if (initialConnection?.stream?.id === streamId && initialConnection?.token && initialConnection?.livekitUrl) {
      setConnectionLoading(false);
      return undefined;
    }
    setConnection(null);
    setConnectionLoading(true);
    setError('');
    backendFetch(`/live/${streamId}/join`, { method: 'POST' })
      .then((nextConnection) => {
        if (!nextConnection?.stream?.id || nextConnection.stream.id !== streamId
            || !nextConnection?.token || !nextConnection?.livekitUrl) {
          throw new Error('The server did not return a complete LIVE room connection.');
        }
        if (active && requestId === connectionRequestRef.current) setConnection(nextConnection);
      })
      .catch((joinError) => {
        if (active && requestId === connectionRequestRef.current) {
          setError(joinError?.message || 'Could not join this LIVE stream.');
        }
      })
      .finally(() => {
        if (active && requestId === connectionRequestRef.current) setConnectionLoading(false);
      });
    return () => {
      active = false;
      if (connectionRequestRef.current === requestId) connectionRequestRef.current += 1;
    };
  }, [streamId, connectionRetry]);

  const refreshReplayQuota = useCallback(async () => {
    try {
      const result = await backendFetch('/live/replays/config');
      setReplayQuota(result?.quota || null);
    } catch (_) {
      setReplayQuota(null);
    }
  }, []);

  const refreshReplay = useCallback(async () => {
    if (!stream?.id || !creatorMode || !replayEnabled || !isAppForeground() || replayRefreshInFlight.current) return;
    replayRefreshInFlight.current = true;
    try {
      const result = await backendFetch(`/live/${stream.id}/replays`);
      const rows = Array.isArray(result?.replays) ? result.replays : [];
      const latest = rows.find((item) => ['starting', 'recording', 'processing', 'ready', 'failed'].includes(item.status));
      setReplay(latest || null);
    } catch (_) {
      // Keep the last known replay state during transient network failures.
    } finally {
      replayRefreshInFlight.current = false;
    }
  }, [stream?.id, creatorMode, replayEnabled]);

  useEffect(() => {
    if (!creatorMode) {
      setReplayEnabled(false);
      setReplayAvailability('hidden');
      setReplayQuota(null);
      return undefined;
    }
    let active = true;
    setReplayAvailability('checking');
    setReplayQuota(null);
    backendFetch('/live/replays/config')
      .then((result) => { if (active) { const enabled = Boolean(result?.enabled); setReplayEnabled(enabled); setReplayAvailability(enabled ? 'enabled' : 'disabled'); setReplayQuota(result?.quota || null); } })
      .catch(() => { if (active) { setReplayEnabled(false); setReplayAvailability('unavailable'); setReplayQuota(null); } });
    return () => { active = false; };
  }, [creatorMode]);

  useEffect(() => {
    if (!creatorMode || !replayEnabled || !stream?.id) return undefined;
    refreshReplay();
  }, [creatorMode, replayEnabled, stream?.id, refreshReplay]);

  useEffect(() => {
    if (!creatorMode || !replayEnabled || !stream?.id || !['starting', 'recording', 'processing'].includes(replay?.status)) return undefined;
    const interval = setInterval(refreshReplay, 5000);
    return () => clearInterval(interval);
  }, [creatorMode, replayEnabled, stream?.id, replay?.status, refreshReplay]);

  useEffect(() => {
    if (publisherMode) {
      setCameraEnabled(true);
      setMicrophoneEnabled(true);
    }
  }, [publisherMode]);

  const toggleCamera = (enabled) => setCameraEnabled(enabled);
  const toggleMicrophone = (enabled) => setMicrophoneEnabled(enabled);

  const returnFromLive = useCallback(() => {
    if (route.params?.returnToCreatorProfile && navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    // replace also handles direct/deep-linked LIVE entry with no prior route.
    navigation.replace('Main', { screen: 'LIVE' });
  }, [navigation, route.params?.returnToCreatorProfile]);

  const exitEndedStream = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    setBusy(false);
    setConnection(null);
    returnFromLive();
  }, [returnFromLive]);

  const refreshComments = useCallback(async () => {
    if (endedRef.current || !stream?.id || !isAppForeground()) return;
    if (commentsRefreshInFlight.current) { commentsRefreshQueued.current = true; return; }
    commentsRefreshInFlight.current = true;
    try {
      const result = await backendFetch(`/live/${stream.id}/comments`);
      if (endedRef.current) return;
      setComments(Array.isArray(result?.comments) ? result.comments : []);
      setError('');
      const incomingReactions = (Array.isArray(result?.reactions) ? result.reactions : [])
        .filter((item) => item?.id && !seenReactionIds.current.has(item.id));
      incomingReactions.forEach((item) => {
        seenReactionIds.current.add(item.id);
        if (seenReactionIds.current.size > 500) {
          seenReactionIds.current.delete(seenReactionIds.current.values().next().value);
        }
      });
      if (incomingReactions.length) {
        setFloatingReactions((current) => [...current, ...incomingReactions].slice(-16));
      }
    } catch (e) {
      if (!endedRef.current && ['LIVE stream has ended', 'LIVE stream not found'].includes(e?.message)) {
        exitEndedStream();
      } else if (!endedRef.current) {
        setError(e?.message || 'LIVE comments are unavailable.');
      }
    } finally {
      commentsRefreshInFlight.current = false;
      if (commentsRefreshQueued.current) {
        commentsRefreshQueued.current = false;
        if (!endedRef.current) void refreshComments();
      }
    }
  }, [stream?.id, exitEndedStream]);

  const handleRealtimeFeedSignal = useCallback(() => {
    setLiveFeedSignal((value) => value + 1);
    void refreshComments();
  }, [refreshComments]);

  useEffect(() => {
    AudioSession.startAudioSession().catch(() => {});
    refreshComments();
    const interval = setInterval(refreshComments, 30_000);
    return () => {
      clearInterval(interval);
      AudioSession.stopAudioSession();
    };
  }, [stream?.id, creatorMode, refreshComments]);

  useEffect(() => {
    if (!stream?.id || creatorMode || publisherMode || !stream.allow_guests) return undefined;
    let active = true;
    const checkApproval = async () => {
      if (!active || endedRef.current || !isAppForeground() || guestStatusRefreshInFlight.current) return;
      guestStatusRefreshInFlight.current = true;
      try {
        const result = await backendFetch(`/live/${stream.id}/guest-status`);
        if (active && !endedRef.current) { setGuestRequestStatus(result?.status || 'none'); setGuestApproved(result?.status === 'accepted'); }
      } catch (_) {
        // Guest approval is also delivered by push; keep the last known state on poll failure.
      } finally {
        guestStatusRefreshInFlight.current = false;
      }
    };
    checkApproval();
    const interval = setInterval(checkApproval, 6000);
    return () => { active = false; clearInterval(interval); };
  }, [stream?.id, creatorMode, publisherMode, stream?.allow_guests]);

  useEffect(() => {
    if (!navigation?.addListener || !stream?.id) return undefined;
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (endedRef.current) return;
      event.preventDefault();
      if (navigationExitPromptRef.current) return;
      if (!creatorMode) {
        leaveRef.current?.();
        return;
      }
      navigationExitPromptRef.current = true;
      Alert.alert('End LIVE broadcast?', 'Leaving the creator room will end the broadcast for everyone. Choose Stay LIVE to keep broadcasting.', [
        { text: 'Stay LIVE', style: 'cancel', onPress: () => { navigationExitPromptRef.current = false; } },
        { text: 'End LIVE', style: 'destructive', onPress: () => { navigationExitPromptRef.current = false; leaveRef.current?.(); } },
      ], { cancelable: true, onDismiss: () => { navigationExitPromptRef.current = false; } });
    });
    return unsubscribe;
  }, [navigation, stream?.id, creatorMode]);

  useEffect(() => {
    if (!canManageGuests || !stream?.id) return undefined;
    let active = true;
    const refreshGuestRequests = async () => {
      if (!active || endedRef.current || !isAppForeground() || guestRequestsRefreshInFlight.current) return;
      guestRequestsRefreshInFlight.current = true;
      try {
        const result = await backendFetch(`/live/${stream.id}/guest-requests`);
        if (!active || endedRef.current) return;
        const incoming = Array.isArray(result?.requests) ? result.requests : [];
        const incomingIds = new Set(incoming.map((item) => item.user_id));
        seenGuestRequestIds.current.forEach((userId) => {
          if (!incomingIds.has(userId)) seenGuestRequestIds.current.delete(userId);
        });
        const hasNewRequest = incoming.some((item) => !seenGuestRequestIds.current.has(item.user_id));
        incoming.forEach((item) => seenGuestRequestIds.current.add(item.user_id));
        setGuestRequests(incoming);
        // Surface each new request once; allow the creator to switch to other
        // stage controls without the poll repeatedly stealing panel focus.
        if (hasNewRequest) setShowGuestRequests(true);
      } catch (_) {
        // Avoid surfacing transient polling failures as creator-control failures.
      } finally {
        guestRequestsRefreshInFlight.current = false;
      }
    };
    refreshGuestRequests();
    const interval = setInterval(refreshGuestRequests, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [canManageGuests, stream?.id]);

  useEffect(() => {
    if (!SUPABASE_ENABLED || !supabase?.auth?.onAuthStateChange) return undefined;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user?.id || null;
      // INITIAL_SESSION establishes the owner; only a later identity change
      // should terminate an already active LIVE room.
      if (liveAuthOwnerRef.current === undefined) {
        liveAuthOwnerRef.current = nextUserId;
        return;
      }
      if (liveAuthOwnerRef.current === nextUserId) return;
      liveAuthOwnerRef.current = nextUserId;
      connectionRequestRef.current += 1;
      // Stop publisher/viewer tracks immediately and prevent the old join
      // request from restoring a connection after sign-out/account switch.
      endedRef.current = true;
      setConnection(null);
      setConnectionLoading(false);
      setCameraEnabled(false);
      setMicrophoneEnabled(false);
      setDemotedToViewer(false);
      setStageNotice('');
      setBusy(false);
      setDraft('');
      setReplayEnabled(false);
      setReplayAvailability('hidden');
      setReplayQuota(null);
      setReplay(null);
      setReplayBusy(false);
      setComments([]);
      setReports([]);
      setShowReports(false);
      setParticipants([]);
      setGuestRequests([]);
      setFloatingReactions([]);
      seenGuestRequestIds.current.clear();
      seenReactionIds.current.clear();
      setGuestApproved(false);
      setGuestRequestStatus('none');
      setShowGuestRequests(false);
      setShowParticipants(false);
      setError('Your account changed. You left this LIVE. Reopen it from LIVE Hub.');
      if (navigation?.canGoBack?.()) navigation.goBack();
    });
    return () => data?.subscription?.unsubscribe?.();
  }, [navigation]);

  const leave = async () => {
    if (!stream?.id || endedRef.current || busy) return;
    endedRef.current = true;
    setBusy(true);
    let endConfirmed = false;
    try {
      await backendFetch('/live/' + stream.id + '/' + (creatorMode ? 'end' : 'leave'), { method: 'POST' });
      endConfirmed = true;
      if (!creatorMode) {
        setBusy(false);
        returnFromLive();
        return;
      }

      const ownerId = stream.creator_id || null;
      const currentUser = await getCurrentUser().catch(() => null);
      if (!ownerId || currentUser?.id !== ownerId) {
        setBusy(false);
        returnFromLive();
        return;
      }

      const [profileResult, replayResult] = await Promise.allSettled([
        backendFetch('/live/creators/me/profile'),
        backendFetch('/live/' + stream.id + '/replays'),
      ]);
      const confirmedUser = await getCurrentUser().catch(() => null);
      if (confirmedUser?.id !== ownerId) {
        setBusy(false);
        returnFromLive();
        return;
      }

      const profileSummary = profileResult.status === 'fulfilled' ? profileResult.value : null;
      const endedStream = Array.isArray(profileSummary?.streams?.recent)
        ? profileSummary.streams.recent.find((item) => item.id === stream.id)
        : null;
      const replaySummary = replayResult.status === 'fulfilled' ? replayResult.value : null;
      const finalReplay = Array.isArray(replaySummary?.replays) ? replaySummary.replays[0] : null;
      setBusy(false);
      navigation.replace('LivePostStreamSummary', {
        streamId: stream.id,
        creatorId: ownerId,
        title: endedStream?.title || stream.title || 'Your LIVE broadcast',
        startedAt: endedStream?.started_at || stream.started_at || null,
        endedAt: endedStream?.ended_at || new Date().toISOString(),
        replayStatus: finalReplay?.status || replay?.status || null,
        replayId: finalReplay?.id || replay?.id || null,
        replayEnabled: Boolean(replayEnabled || finalReplay || replay),
      });
    } catch (error) {
      if (endConfirmed) {
        setBusy(false);
        returnFromLive();
        return;
      }
      endedRef.current = false;
      setBusy(false);
      Alert.alert(
        creatorMode ? 'Could not end LIVE' : 'Could not leave LIVE',
        error?.message || 'Your connection is still active. Check your network and try again.',
      );
    }
  };
  const confirmEnd = () => {
    if (!creatorMode || endedRef.current || busy) return;
    Alert.alert('End LIVE broadcast?', 'This will stop the broadcast for everyone. Viewers will be disconnected.', [
      { text: 'Keep broadcasting', style: 'cancel' },
      { text: 'End LIVE', style: 'destructive', onPress: () => leaveRef.current?.() },
    ]);
  };
  leaveRef.current = leave;

  const sendComment = async () => {
    if (!draft.trim() || !stream?.id) return;
    setBusy(true);
    try {
      const result = await backendFetch(`/live/${stream.id}/comment`, { method: 'POST', body: JSON.stringify({ body: draft.trim() }) });
      setComments((current) => [...current, result.comment].slice(-50));
      setDraft('');
    } catch (e) {
      Alert.alert('Comment not sent', e?.message || 'Please try again.');
    } finally { setBusy(false); }
  };

  const react = async (reaction = 'heart') => {
    if (!stream?.id || reactionRequestInFlight.current) return;
    const now = Date.now();
    // The server allows eight reactions per ten seconds. Keep client traffic
    // below that ceiling and ignore double taps while a request is in flight.
    if (now - lastReactionRequestAt.current < 1300) return;
    reactionRequestInFlight.current = true;
    lastReactionRequestAt.current = now;
    try {
      const result = await backendFetch(`/live/${stream.id}/react`, { method: 'POST', body: JSON.stringify({ reaction }) });
      if (result?.accepted) await refreshComments();
    } catch (e) {
      Alert.alert('Reaction not sent', e?.message || 'Please try again.');
    } finally {
      reactionRequestInFlight.current = false;
    }
  };
  const removeFloatingReaction = useCallback((reactionId) => {
    setFloatingReactions((current) => current.filter((item) => item.id !== reactionId));
  }, []);

  const report = () => Alert.alert('Report LIVE stream', 'Choose a reason for reporting this stream.', [
    { text: 'Harassment', onPress: () => submitReport('harassment') },
    { text: 'Hate or violence', onPress: () => submitReport('hate') },
    { text: 'Spam', onPress: () => submitReport('spam') },
    { text: 'Other', onPress: () => submitReport('other') },
    { text: 'Cancel', style: 'cancel' },
  ]);
  const submitReport = async (reason) => {
    try {
      await backendFetch(`/live/${stream.id}/report`, { method: 'POST', body: JSON.stringify({ reason }) });
      Alert.alert('Report submitted', 'Thanks for helping keep ZannyChat safe.');
    } catch (e) { Alert.alert('Report not sent', e?.message || 'Please try again.'); }
  };
  const hideComment = async (commentId) => {
    try {
      await backendFetch(`/live/${stream.id}/comments/${commentId}/hide`, { method: 'POST' });
      setComments((current) => current.filter((item) => item.id !== commentId));
    } catch (e) { Alert.alert('Could not hide comment', e?.message || 'Please try again.'); }
  };

  const loadReports = async () => {
    try {
      const result = await backendFetch(`/live/${stream.id}/reports`);
      setReports(Array.isArray(result?.reports) ? result.reports : []);
      setShowReports(true);
    } catch (e) { Alert.alert('Reports unavailable', e?.message || 'Please try again.'); }
  };

  const reviewReport = async (reportId, status) => {
    try {
      const result = await backendFetch(`/live/${stream.id}/reports/${reportId}`, {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      setReports((current) => current.map((item) => item.id === reportId ? { ...item, ...result.report } : item));
    } catch (e) { Alert.alert('Could not update report', e?.message || 'Please try again.'); }
  };

  const loadParticipants = async () => {
    try {
      const result = await backendFetch(`/live/${stream.id}/participants`);
      setParticipants(Array.isArray(result?.participants) ? result.participants : []);
      setShowParticipants(true);
    } catch (e) { Alert.alert('Participants unavailable', e?.message || 'Please try again.'); }
  };

  useEffect(() => {
    if (!creatorMode || !showParticipants || !stream?.id) return undefined;
    let active = true;
    const refreshStudioParticipants = () => {
      if (!active || !isAppForeground() || studioParticipantsRefreshInFlight.current) return;
      studioParticipantsRefreshInFlight.current = true;
      backendFetch(`/live/${stream.id}/participants`)
        .then((result) => {
          if (active) setParticipants(Array.isArray(result?.participants) ? result.participants : []);
        })
        .catch((refreshError) => {
          if (active) console.warn('[live] creator studio refresh failed:', refreshError?.message || refreshError);
        })
        .finally(() => {
          studioParticipantsRefreshInFlight.current = false;
        });
    };
    const interval = setInterval(refreshStudioParticipants, 5_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [creatorMode, showParticipants, stream?.id]);

  const loadGuestRequests = async () => {
    try {
      const result = await backendFetch(`/live/${stream.id}/guest-requests`);
      setGuestRequests(Array.isArray(result?.requests) ? result.requests : []);
      setShowGuestRequests(true);
    } catch (e) { Alert.alert('Guest requests unavailable', e?.message || 'Please try again.'); }
  };

  const confirmBlockCreator = () => {
    if (!stream?.creator_id || creatorMode) return;
    Alert.alert(
      'Block this LIVE creator?',
      'Blocking this account will end your current LIVE session and prevent future access to their content.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: async () => {
          try {
            await blockUser(stream.creator_id);
            await leave();
          } catch (error) {
            Alert.alert('Could not block creator', error?.message || 'Please try again.');
          }
        } },
      ],
    );
  };

  const markNotInterested = async () => {
    if (!stream?.id || creatorMode) return;
    try {
      await backendFetch(`/live/${stream.id}/not-interested`, { method: 'POST' });
      setStageNotice('We will show fewer LIVE streams from this creator.');
    } catch (error) {
      Alert.alert('Could not update LIVE recommendations', error?.message || 'Please try again.');
    }
  };

  const shareLiveStream = async () => {
    if (!stream?.id) return;
    const url = `https://zannychat.vercel.app/LiveStream?streamId=${encodeURIComponent(stream.id)}`;
    try {
      await Share.share({ title: stream.title || 'ZannyChat LIVE', message: `Join my LIVE on ZannyChat: ${url}`, url });
    } catch (error) {
      Alert.alert('Could not share LIVE', error?.message || 'Please try again.');
    }
  };

  const requestGuest = async () => {
    try {
      await backendFetch(`/live/${stream.id}/guest-requests`, { method: 'POST' });
      setGuestRequestStatus('requested');
      Alert.alert('Request sent', 'The creator will decide whether to bring you on stage.');
    } catch (e) { Alert.alert('Could not request guest access', e?.message || 'Please try again.'); }
  };

  const joinAsGuest = async (mediaMode = 'video') => {
    try {
      const nextConnection = await backendFetch(`/live/${stream.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ mediaMode }),
      });
      if (nextConnection?.role !== 'guest' || !nextConnection?.canPublish) {
        throw new Error('Guest access has not been approved yet.');
      }
      setDemotedToViewer(false);
      setStageNotice('');
      setConnection(nextConnection);
      setGuestApproved(false);
      setGuestRequestStatus('accepted');
    } catch (e) { Alert.alert('Could not join as guest', e?.message || 'Please try again.'); }
  };

  const decideGuestInvitation = async (status, mediaMode = 'video') => {
    if (!stream?.id || guestDecisionInFlight.current || !['accepted', 'declined'].includes(status)) return;
    guestDecisionInFlight.current = true;
    try {
      const result = await backendFetch(`/live/${stream.id}/guest-invitation`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setGuestRequestStatus(result?.status || status);
      setGuestApproved(status === 'accepted');
      if (status === 'accepted') await joinAsGuest(mediaMode);
    } catch (e) {
      Alert.alert(status === 'accepted' ? 'Could not accept invitation' : 'Could not decline invitation', e?.message || 'Please refresh LIVE and try again.');
    } finally {
      guestDecisionInFlight.current = false;
    }
  };

  const reviewGuestRequest = async (userId, status) => {
    try {
      await backendFetch(`/live/${stream.id}/guest-requests/${userId}`, {
        method: 'PATCH', body: JSON.stringify({ status }),
      });
      setGuestRequests((current) => current.filter((item) => item.user_id !== userId));
    } catch (e) { Alert.alert('Could not update guest request', e?.message || 'Please try again.'); }
  };

  const removeParticipant = (userId) => {
    const participant = participants.find((item) => item.userId === userId);
    const name = participant?.name || 'this participant';
    Alert.alert('Remove participant from LIVE?', 'This will disconnect ' + name + ' and prevent them from rejoining this stream.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        try {
          await backendFetch(`/live/${stream.id}/participants/${userId}`, { method: 'DELETE' });
          setParticipants((current) => current.filter((item) => item.userId !== userId));
        } catch (e) {
          Alert.alert('Could not remove participant', e?.message || 'Please try again.');
        }
      } },
    ]);
  };

  const setModerator = async (userId, makeModerator) => {
    try {
      await backendFetch(`/live/${stream.id}/moderators${makeModerator ? '' : `/${userId}`}`, {
        method: makeModerator ? 'POST' : 'DELETE',
        ...(makeModerator ? { body: JSON.stringify({ userId }) } : {}),
      });
      setParticipants((current) => current.flatMap((item) => item.userId === userId
        ? (makeModerator || item.joined ? [{ ...item, moderator: makeModerator }] : [])
        : [item]));
    } catch (e) { Alert.alert('Could not update moderator', e?.message || 'Please try again.'); }
  };

  const inviteGuest = async (userId) => {
    try {
      await backendFetch(`/live/${stream.id}/guests/invite`, {
        method: 'POST', body: JSON.stringify({ userId }),
      });
      setParticipants((current) => current.map((item) => item.userId === userId ? { ...item, guestInvited: true } : item));
      Alert.alert('Stage invitation sent', 'The viewer can now join as a guest.');
    } catch (e) { Alert.alert('Could not invite guest', e?.message || 'Please try again.'); }
  };

  const muteGuest = async (userId, muted) => {
    try {
      const result = await backendFetch(`/live/${stream.id}/guests/${userId}/mute`, {
        method: 'PATCH', body: JSON.stringify({ muted }),
      });
      setParticipants((current) => current.map((item) => item.userId === userId
        ? { ...item, microphoneMuted: result.microphoneMuted } : item));
    } catch (e) { Alert.alert('Could not update guest microphone', e?.message || 'Check LiveKit remote-unmute settings and try again.'); }
  };

  const removeGuest = (userId) => {
    const guest = participants.find((item) => item.userId === userId);
    Alert.alert('Remove guest from stage?', `${guest?.name || 'This guest'} will lose stage publishing access and remain watching as a viewer.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove guest', style: 'destructive', onPress: async () => {
        try {
          await backendFetch(`/live/${stream.id}/guests/${userId}`, { method: 'DELETE' });
          await loadParticipants();
        } catch (e) { Alert.alert('Could not remove guest', e?.message || 'Please try again.'); }
      } },
    ]);
  };

  const spotlightGuest = async (userId, spotlighted) => {
    try {
      await backendFetch(`/live/${stream.id}/guests/${userId}/spotlight`, {
        method: 'PATCH', body: JSON.stringify({ spotlighted }),
      });
      setParticipants((current) => current.map((item) => ({ ...item, spotlighted: spotlighted && item.userId === userId })));
    } catch (e) { Alert.alert('Could not update spotlight', e?.message || 'Please try again.'); }
  };

  const startReplay = async () => {
    if (!stream?.id || replayBusy) return;
    setReplayBusy(true);
    try {
      const result = await backendFetch(`/live/${stream.id}/replays/start`, { method: 'POST' });
      setReplay(result?.replay || null);
      await refreshReplayQuota();
      Alert.alert('Replay recording started', 'ZannyChat will stop this recording automatically after five minutes.');
    } catch (e) {
      await refreshReplayQuota();
      Alert.alert('Could not start replay', e?.message || 'Please try again.');
    } finally {
      setReplayBusy(false);
    }
  };

  const confirmStartReplay = () => {
    if (replayQuota?.canStart !== true) {
      Alert.alert('Replay temporarily unavailable', getReplayQuotaLabel(replayQuota, replay?.status || 'none'));
      return;
    }
    const quotaCopy = 'Project-wide ' + replayQuota.remainingMinutes + ' minutes remain this month. Each replay is up to five minutes and 48 MB, and expires after seven days.';
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && !window.confirm("Record this LIVE? " + quotaCopy + " Access follows this LIVE's audience settings.")) return;
      startReplay();
      return;
    }
    Alert.alert("Record this LIVE?", "A secure replay will be saved for up to seven days; Replay access follows the stream's audience settings. " + quotaCopy, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start recording', onPress: startReplay },
    ]);
  };

  const stopReplay = async () => {
    if (!stream?.id || !replay?.id || replayBusy) return;
    setReplayBusy(true);
    try {
      const result = await backendFetch(`/live/${stream.id}/replays/${replay.id}/stop`, { method: 'POST' });
      setReplay((current) => ({ ...current, ...(result?.replay || {}), status: result?.replay?.status || 'processing' }));
      refreshReplay();
      refreshReplayQuota();
    } catch (e) {
      Alert.alert('Could not stop replay', e?.message || 'The automatic five-minute stop remains active.');
    } finally {
      setReplayBusy(false);
    }
  };

  const openGuestQueue = useCallback(() => {
    if (creatorMode && stream?.id) navigation.navigate('LiveGuestQueue', { streamId: stream.id, title: stream.title || 'LIVE stage' });
  }, [creatorMode, navigation, stream?.id, stream?.title]);

  const openModeration = useCallback(() => {
    if (creatorMode && stream?.id) navigation.navigate('LiveModeration', { streamId: stream.id, title: stream.title || 'LIVE stage' });
  }, [creatorMode, navigation, stream?.id, stream?.title]);

  const openReportsWorkspace = useCallback(() => {
    if (moderatorMode && stream?.id) navigation.navigate('LiveReports', { streamId: stream.id, title: stream.title || 'LIVE stage', canManageParticipants: creatorMode });
  }, [creatorMode, moderatorMode, navigation, stream?.id, stream?.title]);

  const openCreatorProfile = useCallback(() => {
    if (!stream?.creator_id) return;
    navigation.navigate('LiveCreatorProfile', {
      participant: { id: stream.creator_id, name: route.params?.creatorName || stream.creator_name || 'LIVE Creator', avatarColor: route.params?.creatorAvatarColor || stream.creator_avatar_color },
      fromLive: true,
      currentLiveStreamId: stream.id,
      alreadyViewingLive: true,
      isCurrentUser: creatorMode,
    });
  }, [creatorMode, navigation, route.params?.creatorName, route.params?.creatorAvatarColor, stream?.creator_id, stream?.creator_name]);

  const viewReplay = () => {
    if (!replay?.id) return;
    navigation.navigate('LiveReplay', { replay: { ...replay, streamTitle: stream?.title || 'LIVE replay' } });
  };

  if (!connection || !stream) return <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, paddingHorizontal: 28 }}>
    {connectionLoading ? <ActivityIndicator size="large" color={colors.accent} /> : null}
    <Text style={{ color: colors.textPrimary, marginTop: 14, fontSize: 16, fontWeight: '800', textAlign: 'center' }}>{connectionLoading ? (requestedStreamId ? 'Connecting to LIVE…' : 'Recovering your LIVE broadcast…') : error || 'This LIVE room is unavailable.'}</Text>
    {!connectionLoading ? <TouchableOpacity onPress={() => setConnectionRetry((value) => value + 1)} accessibilityRole="button" accessibilityLabel="Retry LIVE connection" style={{ marginTop: 16, minHeight: 48, paddingHorizontal: 20, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}><Text style={{ color: colors.onPrimary, fontWeight: '900' }}>TRY AGAIN</Text></TouchableOpacity> : null}
    <TouchableOpacity onPress={() => navigation.replace('Main', { screen: 'LIVE' })} accessibilityRole="button" accessibilityLabel="Return to LIVE Hub" style={{ marginTop: 8, minHeight: 48, paddingHorizontal: 20, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt }}><Text style={{ color: colors.textPrimary, fontWeight: '800' }}>BACK TO LIVE HUB</Text></TouchableOpacity>
  </SafeAreaView>;
  return (
    <View style={{ flex: 1, backgroundColor: '#05050A' }}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      {error ? <Text accessibilityRole="alert" style={{ position: 'absolute', zIndex: 40, top: Math.max(insets.top + 72, Platform.OS === 'android' ? 88 : 104), left: 14, right: 14, color: '#FFFFFF', backgroundColor: 'rgba(110,18,34,0.82)', padding: 9, borderRadius: 12 }}>{error}</Text> : null}
      {stageNotice ? <Text accessibilityRole="status" style={{ position: 'absolute', zIndex: 39, top: Math.max(insets.top + 118, Platform.OS === 'android' ? 134 : 150), left: 14, right: 14, color: '#FFFFFF', backgroundColor: 'rgba(20,55,92,0.82)', padding: 9, borderRadius: 12 }}>{stageNotice}</Text> : null}
      {guestRequestStatus === 'pending' && !publisherMode ? (
        <View style={{ position: 'absolute', zIndex: 42, top: Math.max(insets.top + 164, Platform.OS === 'android' ? 180 : 196), left: 14, right: 14, padding: 13, borderRadius: 16, backgroundColor: 'rgba(12,11,28,0.96)', borderWidth: 1, borderColor: 'rgba(190,160,255,0.65)' }}>
          <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '900' }}>LIVE guest invitation</Text>
          <Text style={{ color: '#E6E2F4', fontSize: 12, marginTop: 4 }}>{stream?.creator_name || route.params?.creatorName || 'The LIVE creator'} invited you to join the stage. Choose whether to join before your camera or microphone is enabled.</Text>
          <View style={{ flexDirection: 'row', gap: 9, marginTop: 11 }}>
            <TouchableOpacity onPress={() => decideGuestInvitation('accepted', 'video')} accessibilityRole="button" accessibilityLabel="Accept LIVE guest invitation with video" style={{ flex: 1, minWidth: 78, minHeight: 46, borderRadius: 12, backgroundColor: '#20D9C5', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#07131B', fontSize: 11, fontWeight: '900' }}>Video Join</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => decideGuestInvitation('accepted', 'audio')} accessibilityRole="button" accessibilityLabel="Accept LIVE guest invitation with audio only" style={{ flex: 1, minWidth: 78, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.42)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>Audio Join</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => decideGuestInvitation('declined')} accessibilityRole="button" accessibilityLabel="Reject LIVE guest invitation" style={{ flex: 1, minWidth: 78, minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>Reject</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : guestApproved && !publisherMode ? <Text accessibilityRole="status" style={{ position: 'absolute', zIndex: 38, top: Math.max(insets.top + 164, Platform.OS === 'android' ? 180 : 196), left: 14, right: 14, color: '#FFFFFF', backgroundColor: 'rgba(20,55,92,0.86)', padding: 10, borderRadius: 12 }}>Your invitation is accepted. Join the stage when you are ready.</Text> : null}
      <LiveKitRoom key={connection.token} serverUrl={connection.livekitUrl} token={connection.token} connect={true} audio={publisherMode} video={mediaVideoEnabled} options={{ adaptiveStream: true, dynacast: true }} connectOptions={{ autoSubscribe: true }}>
        <LiveMedia streamId={stream.id} creatorId={stream.creator_id} creatorMode={creatorMode} timeoutLabel={timeoutLabel} timeoutWarning={timeoutWarning} timeoutExpired={timeoutRemainingMs === 0} onOpenCreatorProfile={openCreatorProfile} onOpenGuestQueue={openGuestQueue} onOpenModeration={openModeration} onOpenReports={openReportsWorkspace} onShare={shareLiveStream} onNotInterested={markNotInterested} onBlockCreator={confirmBlockCreator} onOpenEconomy={() => setEconomyOpen(true)} onOpenPresentation={({ screenShareEnabled }) => navigation.navigate('LivePresentationStudio', { streamId: stream.id, screenShareEnabled })} onOpenInteractions={() => navigation.navigate('LiveAudienceInteraction', { streamId: stream.id })} publisherMode={publisherMode} mediaMode={connection?.mediaMode || 'video'} experienceMode={stream.experience_mode || 'broadcast'} category={stream.category || 'social'} cameraEnabled={cameraEnabled} microphoneEnabled={microphoneEnabled} onToggleCamera={toggleCamera} onToggleMicrophone={toggleMicrophone} moderatorMode={moderatorMode} canManageGuests={canManageGuests} canRequestGuest={canRequestGuest} guestRequests={guestRequests} showGuestRequests={showGuestRequests} title={stream.title} comments={comments} reports={reports} showReports={showReports} participants={participants} showParticipants={showParticipants} draft={draft} setDraft={setDraft} onComment={sendComment} onReact={react} onRealtimeFeedSignal={handleRealtimeFeedSignal} floatingReactions={floatingReactions} onRemoveFloatingReaction={removeFloatingReaction} onReport={report} onHide={hideComment} onEnd={creatorMode ? confirmEnd : leave} onRequestGuest={requestGuest} guestApproved={guestApproved} guestRequestStatus={guestRequestStatus} onJoinGuest={joinAsGuest} onToggleGuestRequests={() => { setShowReports(false); setShowParticipants(false); showGuestRequests ? setShowGuestRequests(false) : loadGuestRequests(); }} onReviewGuestRequest={reviewGuestRequest} onToggleReports={() => { setShowParticipants(false); setShowGuestRequests(false); showReports ? setShowReports(false) : loadReports(); }} onReviewReport={reviewReport} onToggleParticipants={() => { setShowReports(false); setShowGuestRequests(false); showParticipants ? setShowParticipants(false) : loadParticipants(); }} onSetModerator={setModerator} onInviteGuest={inviteGuest} onMuteGuest={muteGuest} onRemoveGuest={removeGuest} onRemoveParticipant={removeParticipant} onSpotlightGuest={spotlightGuest} onDemoteToViewer={handleDemotedToViewer} replayEnabled={replayEnabled} replayAvailability={replayAvailability} replayQuota={replayQuota} replayStatus={replay?.status || 'none'} replayBusy={replayBusy} onStartReplay={confirmStartReplay} onStopReplay={stopReplay} onViewReplay={viewReplay} busy={busy} />
      </LiveKitRoom>
      {economyOpen && <LiveEconomyPanel streamId={stream.id} creatorId={stream.creator_id} creatorMode={creatorMode} navigation={navigation} feedSignal={liveFeedSignal} onClose={() => setEconomyOpen(false)} />}
      {busy && <View style={{ position: 'absolute', top: '50%', alignSelf: 'center' }}><ActivityIndicator color={colors.accent} /></View>}
    </View>
  );
}
