import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, DeviceEventEmitter, FlatList, Platform, StatusBar, StyleSheet, Text, Pressable, View, Modal, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AudioSession, LiveKitRoom, VideoTrack, isTrackReference, useRoomContext, useTracks, useParticipants } from '@livekit/react-native';
import { RoomEvent, Track } from 'livekit-client';
import { backendFetch } from '../services/backendClient';
import { supabase } from '../services/supabaseClient';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import CallInvitePicker from '../components/CallInvitePicker';
import ConfirmActionModal from '../components/ConfirmActionModal';
import Avatar from '../components/Avatar';
import { updateCallStatus } from '../services/calls';
import { GroupCallSharingPanel, useGroupCallFileSharing } from '../components/GroupCallSharingPanel';
import GroupVideoLayoutPicker from '../components/GroupVideoLayoutPicker';
import GroupVideoLayoutSurface from '../components/GroupVideoLayoutSurface';
import { collectLiveKitCallQualitySample, getCallQualityGrade } from '../utils/callQuality';
import { endNativeCall, fulfillNativeIncomingConnected, reportNativeCallEnded, reportNativeOutgoingConnected, setNativeMuted } from '../services/nativeCallSystem';

function GroupRoomContent({ roomId, callType, onEnd, onAddPeople, canInvite, onParticipantsChange, endLabel, nativeCallId, nativeRequestId, isCaller, onRoomConnected, directCall, qualityCallId }) {
  const room = useRoomContext();
  const { colors, typography, layout } = useTheme();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const compactViewport = viewportHeight < 760;
  const videoColumns = viewportWidth < 360 ? 1 : viewportWidth >= 1000 ? 3 : 2;
  const cameraTracks = useTracks([Track.Source.Camera]);
  const screenShareTracks = useTracks([Track.Source.ScreenShare]);
  const participants = useParticipants();
  const [, setParticipantMediaRevision] = useState(0);
  const [muted, setMuted] = useState(false);
  const [audioOutputLabel, setAudioOutputLabel] = useState('Audio');
  const [audioOutputOptions, setAudioOutputOptions] = useState([]);
  const [audioOutputPickerVisible, setAudioOutputPickerVisible] = useState(false);
  const [cameraOff, setCameraOff] = useState(callType !== 'video');
  const [screenShareBusy, setScreenShareBusy] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [videoLayout, setVideoLayout] = useState('auto');
  const [stableActiveSpeakerIdentity, setStableActiveSpeakerIdentity] = useState(null);
  const [floatingSelfView, setFloatingSelfView] = useState(true);
  const [splitSwapped, setSplitSwapped] = useState(false);
  const [selfViewCorner, setSelfViewCorner] = useState(0);
  const [pinnedParticipantId, setPinnedParticipantId] = useState(null);
  const [isVideo] = useState(callType === 'video');
  const [cameraFacingMode, setCameraFacingMode] = useState('user');
  const [moderationState, setModerationState] = useState(null);
  const [moderationSheetVisible, setModerationSheetVisible] = useState(false);
  const [moderationBusy, setModerationBusy] = useState(false);
  const [hostTransferTargetId, setHostTransferTargetId] = useState(null);
  const cameraSwitchInProgressRef = useRef(false);
  const [connectionState, setConnectionState] = useState('Connecting…');
  const [qualitySummary, setQualitySummary] = useState(null);
  const qualityStartedAtRef = useRef(Date.now());
  const qualityConnectedAtRef = useRef(null);
  const qualitySampleBusyRef = useRef(false);
  const canInviteNow = canInvite && connectionState === 'Connected';
  const localSpeakingPermission = moderationState?.participants?.find((entry) => entry.user_id === room.localParticipant?.identity)?.can_speak;
  const localCanSpeak = directCall || localSpeakingPermission === true;
  const handleSharingError = useCallback((message) => Alert.alert('Group sharing', message), []);
  const { sharedFiles, transfer, shareFile, openSharedFile, presentFile, closePresentation, presentedFile, presentedFileId } = useGroupCallFileSharing(room, handleSharingError);
  const activeScreenShareTrack = screenShareTracks.find(isTrackReference) || null;

  useEffect(() => {
    setScreenSharing(Boolean(activeScreenShareTrack));
  }, [activeScreenShareTrack]);

  useEffect(() => {
    const refreshMediaState = () => setParticipantMediaRevision((revision) => revision + 1);
    room.on(RoomEvent.TrackMuted, refreshMediaState);
    room.on(RoomEvent.TrackUnmuted, refreshMediaState);
    return () => {
      room.off(RoomEvent.TrackMuted, refreshMediaState);
      room.off(RoomEvent.TrackUnmuted, refreshMediaState);
    };
  }, [room]);

  useEffect(() => {
    onParticipantsChange?.(participants.map((participant) => participant.identity));
  }, [participants, onParticipantsChange]);

  const refreshModerationState = useCallback(async () => {
    if (directCall || !roomId || room.state !== 'connected') return null;
    const state = await backendFetch(`/group-calls/${roomId}/moderation/state`, { method: 'GET' });
    setModerationState(state);
    return state;
  }, [directCall, room, roomId]);

  useEffect(() => {
    if (directCall || connectionState !== 'Connected' || !roomId) {
      setModerationState(null);
      return undefined;
    }
    let active = true;
    const refresh = () => refreshModerationState().catch((error) => {
      if (active) console.warn('[group-calls] moderation state refresh failed:', error?.message || error);
    });
    refresh();
    const interval = setInterval(refresh, 15_000);
    return () => { active = false; clearInterval(interval); };
  }, [connectionState, directCall, refreshModerationState, roomId]);

  useEffect(() => {
    if (connectionState !== 'Connected' || !roomId) return undefined;
    let active = true;
    const heartbeat = () => {
      if (!active || room.state !== 'connected') return;
      backendFetch(`/group-calls/${roomId}/heartbeat`, { method: 'POST' })
        .catch((error) => { if (active) console.warn('[group-calls] presence heartbeat failed:', error?.message || error); });
    };
    heartbeat();
    const interval = setInterval(heartbeat, 30_000);
    return () => { active = false; clearInterval(interval); };
  }, [connectionState, room, roomId]);

  useEffect(() => {
    const id = qualityCallId || roomId;
    if (id) DeviceEventEmitter.emit('zannychat:call-mini-player-status', { id, status: connectionState });
  }, [qualityCallId, roomId, connectionState]);

  useEffect(() => {
    const onConnected = () => {
      setConnectionState('Connected');
      onRoomConnected?.();
    };
    const onReconnecting = () => { setConnectionState('Reconnecting…'); setQualitySummary(null); };
    const onReconnected = () => { setConnectionState('Connected'); setQualitySummary(null); };
    const onDisconnected = () => { setConnectionState('Disconnected'); setQualitySummary(null); }
    room.on(RoomEvent.Connected, onConnected);
    if (room.state === 'connected') { setConnectionState('Connected'); onRoomConnected?.(); }
    room.on(RoomEvent.Reconnecting, onReconnecting);
    room.on(RoomEvent.Reconnected, onReconnected);
    room.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      room.off(RoomEvent.Connected, onConnected);
      room.off(RoomEvent.Reconnecting, onReconnecting);
      room.off(RoomEvent.Reconnected, onReconnected);
      room.off(RoomEvent.Disconnected, onDisconnected);
    };
  }, [room, onRoomConnected]);

  useEffect(() => {
    if (!directCall || !qualityCallId) return undefined;
    let active = true;
    let initialSent = false;
    const sendSample = async (sampleType) => {
      if (qualitySampleBusyRef.current || (!active && sampleType !== 'final')) return;
      qualitySampleBusyRef.current = true;
      try {
        const connectionSetupMs = qualityConnectedAtRef.current
          ? Math.max(0, Math.min(120000, qualityConnectedAtRef.current - qualityStartedAtRef.current))
          : null;
        const sample = await collectLiveKitCallQualitySample(room, {
          platform: Platform.OS,
          sampleType,
          connectionSetupMs,
        });
        if (!active && sampleType !== 'final') return;
        if (sampleType !== 'final') setQualitySummary(room.state === 'connected' ? sample : null);
        await backendFetch('/calls/' + encodeURIComponent(qualityCallId) + '/quality', {
          method: 'POST',
          body: JSON.stringify(sample),
        });
      } catch (error) {
        console.warn('[calls] call quality sample was not accepted:', error?.message || error);
      } finally {
        qualitySampleBusyRef.current = false;
      }
    };
    const onConnected = () => {
      if (!qualityConnectedAtRef.current) qualityConnectedAtRef.current = Date.now();
      if (!initialSent) {
        initialSent = true;
        sendSample('initial');
      }
    };
    const onReconnected = () => sendSample('periodic');
    if (room.state === 'connected') onConnected();
    else room.on(RoomEvent.Connected, onConnected);
    room.on(RoomEvent.Reconnected, onReconnected);
    const interval = setInterval(() => {
      if (room.state === 'connected') sendSample('periodic');
    }, 60_000);
    return () => {
      active = false;
      clearInterval(interval);
      room.off(RoomEvent.Connected, onConnected);
      room.off(RoomEvent.Reconnected, onReconnected);
      sendSample('final');
    };
  }, [directCall, qualityCallId, room]);

  useEffect(() => {
    if (!nativeCallId) return undefined;
    const subscription = DeviceEventEmitter.addListener('zannychat:native-call-muted', ({ id, isMuted }) => {
      if (id !== nativeCallId) return;
      room.localParticipant.setMicrophoneEnabled(!isMuted).then(() => setMuted(Boolean(isMuted))).catch(() => {});
    });
    return () => subscription.remove();
  }, [nativeCallId, room]);

  const toggleHandRaised = async () => {
    const userId = room.localParticipant.identity;
    const current = moderationState?.participants?.find((entry) => entry.user_id === userId);
    const raised = !Boolean(current?.hand_raised_at);
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${roomId}/moderation/hand`, {
        method: 'POST', body: JSON.stringify({ raised }),
      });
      await refreshModerationState();
    } catch (_) {
      Alert.alert('Could not update hand', 'Your hand state was not changed. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const transferHost = async () => {
    if (!hostTransferTargetId) return;
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${roomId}/moderation/host-transfer`, {
        method: 'POST', body: JSON.stringify({ userId: hostTransferTargetId }),
      });
      setHostTransferTargetId(null);
      setModerationSheetVisible(false);
      await refreshModerationState();
    } catch (_) {
      Alert.alert('Could not transfer host', 'Room ownership was not changed. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const dismissRaisedHand = async (userId) => {
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${roomId}/moderation/hand/${encodeURIComponent(userId)}/dismiss`, {
        method: 'POST',
      });
      await refreshModerationState();
    } catch (_) {
      Alert.alert('Could not update hand queue', 'The raised-hand request was not dismissed. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const updateModeratorRole = async (userId, enabled) => {
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${roomId}/moderation/moderators/${encodeURIComponent(userId)}`, {
        method: 'PUT', body: JSON.stringify({ enabled }),
      });
      await refreshModerationState();
    } catch (_) {
      Alert.alert('Could not update role', 'The participant role was not changed. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const updateParticipantSpeakingPermission = async (userId, enabled) => {
    setModerationBusy(true);
    try {
      const result = await backendFetch(`/group-calls/${roomId}/moderation/participants/${encodeURIComponent(userId)}/speaking-permission`, {
        method: 'POST', body: JSON.stringify({ enabled }),
      });
      await refreshModerationState();
      if (result?.syncPending) Alert.alert('Permission queued', 'The participant is reconnecting. The room will apply this speaking permission when they return.');
    } catch (_) {
      Alert.alert('Could not update speaking access', 'The participant’s microphone permission was not changed. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const muteParticipant = async (userId) => {
    setModerationBusy(true);
    try {
      const result = await backendFetch(`/group-calls/${roomId}/moderation/participants/${encodeURIComponent(userId)}/mute`, { method: 'POST' });
      await refreshModerationState();
      if (result?.syncPending) Alert.alert('Mute queued', 'The participant is reconnecting. The room will enforce listener mode when they return.');
    } catch (_) {
      Alert.alert('Could not mute participant', 'The audio room did not confirm the mute. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const retryParticipantRemoval = async (userId) => {
    setModerationBusy(true);
    try {
      const result = await backendFetch(`/group-calls/${roomId}/moderation/participants/${encodeURIComponent(userId)}/remove`, { method: 'POST' });
      await refreshModerationState();
      if (result?.mediaRemovalPending) Alert.alert('Disconnect still pending', 'LiveKit has not confirmed the disconnect. The room will keep retrying in the background.');
    } catch (_) {
      Alert.alert('Disconnect retry failed', 'LiveKit has not confirmed the disconnect. You can retry again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const removeParticipant = (userId, displayName) => {
    Alert.alert('Remove participant?', `${displayName} will be disconnected and blocked from rejoining this room.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        setModerationBusy(true);
        try {
          const result = await backendFetch(`/group-calls/${roomId}/moderation/participants/${encodeURIComponent(userId)}/remove`, { method: 'POST' });
          await refreshModerationState();
          if (result?.mediaRemovalPending) {
            Alert.alert('Removal recorded', 'Room access is revoked, but the media disconnect is pending. Retry the removal action if the participant remains connected.');
          }
        } catch (_) {
          Alert.alert('Could not remove participant', 'The room did not confirm the removal. Please try again.');
        } finally {
          setModerationBusy(false);
        }
      } },
    ]);
  };

  const toggleMute = async () => {
    if (!localCanSpeak) return;
    const next = !muted;
    try {
      await room.localParticipant.setMicrophoneEnabled(!next);
      if (nativeCallId) setNativeMuted(nativeCallId, next).catch(() => {});
      setMuted(next);
    } catch (_) {
      Alert.alert('Microphone unavailable', 'Check microphone permission and try again.');
    }
  };
  const toggleCamera = async () => {
    if (!localCanSpeak) return;
    try {
      await room.localParticipant.setCameraEnabled(cameraOff);
      setCameraOff(!cameraOff);
    } catch (_) {
      Alert.alert('Camera unavailable', 'Check camera permission and try again.');
    }
  };

  const toggleScreenShare = async () => {
    if (Platform.OS === 'ios') {
      Alert.alert('Screen sharing not available yet', 'iOS screen sharing requires a ReplayKit Broadcast Upload Extension and signed native configuration. This build does not include that extension. You can still share files with everyone in the call.');
      return;
    }
    if (!isVideo || screenShareBusy || room.state !== 'connected') return;
    setScreenShareBusy(true);
    try {
      if (!screenSharing && screenShareTracks.some((entry) => entry.participant?.identity !== room.localParticipant.identity)) {
        Alert.alert('Another participant is presenting', 'Wait until the current screen share ends before starting yours.');
        return;
      }
      await room.localParticipant.setScreenShareEnabled(!screenSharing);
    } catch (error) {
      Alert.alert('Screen sharing unavailable', Platform.OS === 'ios'
        ? 'ZannyChat could not start in-app screen capture. Check screen-recording permission and try again.'
        : 'ZannyChat could not start screen capture. Check the system screen-sharing prompt and try again.');
    } finally {
      setScreenShareBusy(false);
    }
  };

  const switchCamera = async () => {
    if (!localCanSpeak || cameraSwitchInProgressRef.current || cameraOff || !isVideo || room.state !== 'connected') return;
    const publication = room.localParticipant.getTrackPublication(Track.Source.Camera);
    const videoTrack = publication?.videoTrack;
    if (!videoTrack || typeof videoTrack.restartTrack !== 'function') {
      Alert.alert('Camera switching unavailable', 'This device does not support switching cameras during a group call.');
      return;
    }
    const nextFacingMode = cameraFacingMode === 'user' ? 'environment' : 'user';
    cameraSwitchInProgressRef.current = true;
    try {
      await videoTrack.restartTrack({ facingMode: nextFacingMode });
      setCameraFacingMode(nextFacingMode);
    } catch (_) {
      Alert.alert('Could not switch camera', 'Your current camera is still active. Please try again.');
    } finally {
      cameraSwitchInProgressRef.current = false;
    }
  };

  const chooseAudioOutput = async () => {
    try {
      if (Platform.OS === 'ios') {
        await AudioSession.showAudioRoutePicker();
        return;
      }
      const outputs = await AudioSession.getAudioOutputs();
      const choices = [...new Set((Array.isArray(outputs) ? outputs : []).filter((output) => typeof output === 'string' && output.length > 0))];
      if (!choices.length) {
        Alert.alert('Audio output', 'No alternate audio output is currently available.');
        return;
      }
      setAudioOutputOptions(choices);
      setAudioOutputPickerVisible(true);
    } catch (_) {
      Alert.alert('Audio output unavailable', 'Could not load available audio outputs.');
    }
  };

  const selectAudioOutput = async (output) => {
    const labels = {
      speaker: 'Speaker',
      earpiece: 'Phone earpiece',
      bluetooth: 'Bluetooth',
      wired_headset: 'Wired headset',
      headphones: 'Headphones',
      usb: 'USB audio',
    };
    try {
      await AudioSession.selectAudioOutput(output);
      setAudioOutputLabel(labels[output] || output.replace(/[_-]/g, ' '));
      setAudioOutputPickerVisible(false);
    } catch (_) {
      Alert.alert('Audio output unavailable', 'Your current audio route is unchanged. Try another available output.');
    }
  };

  const tracks = cameraTracks.filter(isTrackReference);
  const tracksByIdentity = new Map(tracks.map((track) => [track.participant.identity, track]));
  const videoParticipants = participants.map((participant) => ({ participant, track: tracksByIdentity.get(participant.identity) || null }));
  const layoutEntries = videoParticipants.map(({ participant, track }) => ({
    identity: participant.identity,
    participant,
    track,
    name: getParticipantDisplayName(participant),
    isLocal: Boolean(participant.isLocal),
    cameraOff: participant.isCameraEnabled === false || !track,
    isSpeaking: Boolean(participant.isSpeaking),
  }));
  const pinnedVideoParticipant = videoParticipants.find((entry) => entry.participant.identity === pinnedParticipantId) || null;
  const galleryVideoParticipants = pinnedVideoParticipant
    ? videoParticipants.filter((entry) => entry.participant.identity !== pinnedParticipantId)
    : videoParticipants;
  const localParticipantIdentity = room.localParticipant?.identity;
  const shouldFloatSelfView = floatingSelfView && pinnedParticipantId !== localParticipantIdentity;
  const galleryDisplayVideoParticipants = galleryVideoParticipants.filter((entry) => !(shouldFloatSelfView && entry.participant.isLocal));
  const activeSpeaker = participants.find((participant) => participant.isSpeaking) || null;
  const activeSpeakerCandidateIdentity = activeSpeaker?.identity || null;
  useEffect(() => {
    const timer = setTimeout(() => setStableActiveSpeakerIdentity(activeSpeakerCandidateIdentity), activeSpeakerCandidateIdentity ? 240 : 900);
    return () => clearTimeout(timer);
  }, [activeSpeakerCandidateIdentity]);
  const featuredSpeaker = activeSpeaker || (directCall ? participants.find((participant) => !participant.isLocal) || participants.find((participant) => participant.isLocal) || null : null);
  const privateAudioQualityGrade = directCall && !isVideo ? getCallQualityGrade(qualitySummary) : null;
  const privateAudioQualityLabel = privateAudioQualityGrade === 'good' ? 'Good connection'
    : privateAudioQualityGrade === 'fair' ? 'Fair connection'
      : privateAudioQualityGrade === 'poor' ? 'Poor connection' : 'Measuring connection';
  const privateAudioQualityColor = privateAudioQualityGrade === 'good' ? colors.success || colors.online
    : privateAudioQualityGrade === 'fair' ? colors.warning || colors.gold
      : privateAudioQualityGrade === 'poor' ? colors.danger : colors.textSecondary;

  useEffect(() => {
    if (pinnedParticipantId && !participants.some((participant) => participant.identity === pinnedParticipantId)) {
      setPinnedParticipantId(null);
    }
  }, [participants, pinnedParticipantId]);
  const controlStyle = (pressed, active = false, destructive = false) => [
    styles.control,
    { backgroundColor: destructive ? colors.danger : active ? colors.primary : colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, shadowColor: destructive ? colors.danger : active ? colors.primary : colors.textPrimary, shadowOpacity: destructive || active ? 0.28 : 0.1, shadowRadius: active ? 13 : 7, shadowOffset: { width: 0, height: 5 }, elevation: active || destructive ? 5 : 2 },
    pressed && { opacity: 0.76, transform: [{ scale: 0.97 }] },
  ];

  return (
    <View style={[styles.room, { backgroundColor: colors.background }]}>
      <View style={styles.connectionRow} accessibilityLiveRegion="polite">
        <View style={[styles.connectionDot, { backgroundColor: connectionState === 'Connected' ? colors.online : colors.warning || colors.gold }]} />
        <Text style={[styles.connectionText, typography.small, { color: colors.textSecondary }]}>{connectionState}</Text>
        <Text style={[styles.connectionText, { color: colors.textSecondary }]}>{moderationState?.capacity ? `· ${participants.length}/${moderationState.capacity} connected` : `· ${participants.length} connected`}</Text>
        {directCall && !isVideo ? (
          <View accessibilityRole="text" accessibilityLabel={privateAudioQualityLabel} style={[styles.qualityPill, { borderColor: hexToRgba(privateAudioQualityColor, 0.38), backgroundColor: hexToRgba(privateAudioQualityColor, 0.12) }]}>
            <Ionicons name={privateAudioQualityGrade === 'poor' ? 'alert-circle-outline' : 'pulse-outline'} size={12} color={privateAudioQualityColor} />
            <Text style={[styles.connectionText, { color: privateAudioQualityColor }]}>{privateAudioQualityLabel}</Text>
          </View>
        ) : null}
      </View>

      {isVideo ? (
        <View style={styles.rosterStrip} accessibilityLabel={`Call participants, ${participants.length} connected`}>
        <Text style={[styles.rosterEyebrow, typography.caption, { color: colors.textSecondary }]}>IN THE ROOM</Text>
        <View style={styles.rosterChips}>
          {participants.map((participant) => (
            <View key={participant.identity} style={[styles.rosterChip, { backgroundColor: colors.surfaceAlt, borderColor: colors.border || colors.surfaceAlt }]}>
              <View style={[styles.rosterPresence, { backgroundColor: colors.online }]} />
              <Text style={[styles.rosterName, typography.small, { color: colors.textPrimary }]} numberOfLines={1}>
                {getParticipantDisplayName(participant)}
              </Text>
              <Ionicons
                name={participant.isMicrophoneEnabled === false ? 'mic-off-outline' : 'mic-outline'}
                size={13}
                color={participant.isMicrophoneEnabled === false ? colors.warning || colors.gold : colors.textSecondary}
                accessibilityLabel={participant.isMicrophoneEnabled === false ? 'Microphone muted' : 'Microphone on'}
              />
              <Ionicons
                name={participant.isCameraEnabled ? 'videocam-outline' : 'videocam-off-outline'}
                size={13}
                color={participant.isCameraEnabled ? colors.primary : colors.textSecondary}
                accessibilityLabel={participant.isCameraEnabled ? 'Camera on' : 'Camera off'}
              />
            </View>
          ))}
        </View>
      </View>
      ) : null}

      {isVideo && !directCall ? (
        <GroupCallSharingPanel
          colors={colors}
          typography={typography}
          sharedFiles={sharedFiles}
          transfer={transfer}
          onShareFile={shareFile}
          onOpenFile={openSharedFile}
          onPresentFile={presentFile}
          onClosePresentation={closePresentation}
          presentedFile={presentedFile}
          presentationPending={Boolean(presentedFileId && !presentedFile)}
          screenSharing={screenSharing}
          screenShareBusy={screenShareBusy}
          screenShareUnavailable={Platform.OS === 'ios' || Boolean(activeScreenShareTrack && !screenSharing)}
          screenShareUnavailableReason={Platform.OS === 'ios'
            ? 'iOS screen sharing needs a ReplayKit Broadcast Upload Extension, which is not included in this build.'
            : activeScreenShareTrack && !screenSharing ? 'Another participant is currently sharing their screen.' : ''}
          onToggleScreenShare={toggleScreenShare}
        />
      ) : null}

      {isVideo && !directCall ? (
        <GroupVideoLayoutPicker
          value={videoLayout}
          onChange={setVideoLayout}
          width={viewportWidth}
          colors={colors}
          typography={typography}
          floatingSelfView={shouldFloatSelfView}
          onToggleFloatingSelfView={() => setFloatingSelfView((value) => !value)}
          onSwap={() => setSplitSwapped((value) => !value)}
        />
      ) : null}

      {activeScreenShareTrack ? (
        <View style={[styles.screenShareStage, { borderColor: colors.accent || colors.primary, backgroundColor: colors.surfaceAlt }]}>
          <VideoTrack trackRef={activeScreenShareTrack} style={styles.screenShareVideo} objectFit="contain" />
          <View style={styles.screenShareCaption}>
            <Ionicons name="desktop-outline" size={14} color={colors.onPrimary} />
            <Text style={[typography.small, { color: colors.onPrimary, fontWeight: '800' }]}>LIVE SCREEN · {activeScreenShareTrack.participant?.isLocal ? 'YOU ARE SHARING' : getParticipantDisplayName(activeScreenShareTrack.participant)}</Text>
          </View>
        </View>
      ) : null}

      {(isVideo || tracks.length > 0) ? (
        <>
        <View style={{ flex: 1, width: '100%', position: 'relative' }}>
        {(directCall || videoLayout === 'gallery') && pinnedVideoParticipant ? (
          <Pressable
            onPress={() => setPinnedParticipantId(null)}
            accessibilityRole="button"
            accessibilityLabel={`Unpin ${getParticipantDisplayName(pinnedVideoParticipant.participant)}`}
            style={[styles.pinnedTile, compactViewport && styles.compactPinnedTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.primary }]}
          >
            {pinnedVideoParticipant.track ? (
              <VideoTrack trackRef={pinnedVideoParticipant.track} style={compactViewport ? styles.compactVideo : styles.video} />
            ) : (
              <View style={[styles.videoPlaceholder, compactViewport && styles.compactVideoPlaceholder]}>
                <Avatar name={getParticipantDisplayName(pinnedVideoParticipant.participant)} color={colors.primary} size={76} />
                <Text style={[typography.small, styles.placeholderLabel, { color: colors.textSecondary }]}>
                  {pinnedVideoParticipant.participant.isCameraEnabled === false ? 'Camera off' : 'Video unavailable'}
                </Text>
              </View>
            )}
            <View style={styles.tileCaption}>
              <View style={styles.tileCaptionRow}>
                <Text style={[styles.tileName, typography.small]} numberOfLines={1}>{getParticipantDisplayName(pinnedVideoParticipant.participant)}</Text>
                <Text style={styles.speakingLabel}>PINNED · TAP TO UNPIN</Text>
              </View>
            </View>
          </Pressable>
        ) : null}
        {(directCall || videoLayout === 'gallery') ? (
        <FlatList
          key={`group-video-grid-${videoColumns}`}
          style={{ width: '100%', maxWidth: layout.mediaStageMaxWidth, alignSelf: 'center', flexGrow: 1, maxHeight: activeScreenShareTrack ? 154 : undefined }}
          data={galleryDisplayVideoParticipants}
          keyExtractor={(item) => item.participant.identity}
          numColumns={videoColumns}
          contentContainerStyle={styles.tiles}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setPinnedParticipantId(item.participant.identity)}
              accessibilityRole="button"
              accessibilityLabel={`Pin ${getParticipantDisplayName(item.participant)} video`}
              style={[styles.tile, compactViewport && styles.compactTile, { backgroundColor: colors.surfaceAlt, borderColor: item.participant.isSpeaking ? colors.accent : colors.border }]}
            >
              {item.track ? (
                <VideoTrack trackRef={item.track} style={compactViewport ? styles.compactVideo : styles.video} />
              ) : (
                <View style={[styles.videoPlaceholder, compactViewport && styles.compactVideoPlaceholder]}>
                  <Avatar name={getParticipantDisplayName(item.participant)} color={colors.primary} size={68} />
                  <Text style={[typography.small, styles.placeholderLabel, { color: colors.textSecondary }]}>
                    {item.participant.isCameraEnabled === false ? 'Camera off' : 'Video unavailable'}
                  </Text>
                </View>
              )}
              <View style={styles.tileCaption}>
                <View style={styles.tileCaptionRow}><Text style={[styles.tileName, typography.small]} numberOfLines={1}>{getParticipantDisplayName(item.participant)}</Text>{item.participant.isSpeaking ? <Text style={styles.speakingLabel}>SPEAKING</Text> : null}</View>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            pinnedVideoParticipant ? (
              <View style={styles.videoEmpty}>
                <Text style={[styles.empty, typography.body, { color: colors.textSecondary }]}>Pinned participant is in focus. Select the featured video to return to the gallery.</Text>
              </View>
            ) : (
            <View style={styles.videoEmpty}>
              <Ionicons name="videocam-off-outline" size={30} color={colors.textSecondary} />
              <Text style={[styles.empty, typography.body, { color: colors.textSecondary }]}>Waiting for participants to turn on video…</Text>
            </View>
            )
          }
        />
        ) : null}
        {!directCall ? <GroupVideoLayoutSurface
          mode={videoLayout}
          entries={layoutEntries}
          activeSpeakerIdentity={stableActiveSpeakerIdentity}
          pinnedParticipantId={pinnedParticipantId}
          floatingSelfView={floatingSelfView}
          splitSwapped={splitSwapped}
          selfViewCorner={selfViewCorner}
          onPin={(identity) => setPinnedParticipantId((current) => current === identity ? null : identity)}
          onMovePip={() => setSelfViewCorner((current) => (current + 1) % 4)}
          colors={colors}
          typography={typography}
          width={viewportWidth}
          compact={compactViewport}
        /> : null}
        </View>
        </>
      ) : (
        <View style={styles.audioStage}>
          {!directCall ? (
            <>
              <View style={styles.groupAudioAura} pointerEvents="none">
                <View style={[styles.groupAudioAuraOuter, { borderColor: hexToRgba(colors.primary, 0.14), backgroundColor: hexToRgba(colors.primary, 0.025) }]} />
                <View style={[styles.groupAudioAuraInner, { borderColor: hexToRgba(colors.accent || colors.primary, 0.22) }]} />
              </View>
              <View style={styles.groupAudioEyebrow}>
                <View style={[styles.groupAudioLiveDot, { backgroundColor: connectionState === 'Connected' ? colors.online : connectionState.startsWith('Reconnecting') ? colors.warning || colors.gold : colors.textSecondary }]} />
                <Text style={[styles.groupAudioEyebrowText, { color: colors.accent || colors.primary }]}>CROWN AURORA · GROUP AUDIO</Text>
              </View>
            </>
          ) : null}
          <View
            style={[
              styles.speakerAvatarRing,
              {
                borderColor: activeSpeaker ? colors.primary : colors.border,
                backgroundColor: hexToRgba(colors.primary, activeSpeaker ? 0.16 : 0.07),
                shadowColor: colors.primary,
              },
            ]}
          >
            {featuredSpeaker ? (
              <Avatar
                name={getParticipantDisplayName(featuredSpeaker, directCall ? 'Contact' : 'Participant')}
                color={colors.primary}
                size={104}
              />
            ) : (
              <Ionicons name="people" size={42} color={colors.textSecondary} />
            )}
          </View>
          <Text style={[styles.audioTitle, typography.title, { color: colors.textPrimary }]}>
            {featuredSpeaker ? getParticipantDisplayName(featuredSpeaker, directCall ? 'Contact' : 'Participant') : (directCall ? 'Voice call' : 'Group audio call')}
          </Text>
          {!directCall ? (
            <Text style={[styles.groupAudioCount, typography.caption, { color: colors.textSecondary }]}>
              {participants.length} of {moderationState?.capacity || 16} in this room
            </Text>
          ) : null}
          <View style={[styles.speakerStatus, { backgroundColor: hexToRgba(activeSpeaker ? colors.primary : colors.surfaceAlt, 0.16), borderColor: activeSpeaker ? hexToRgba(colors.primary, 0.45) : colors.border }]}>
            <Ionicons name={activeSpeaker ? 'volume-high' : 'headset-outline'} size={14} color={activeSpeaker ? colors.primary : colors.textSecondary} />
            <Text style={[styles.speakerStatusText, typography.small, { color: activeSpeaker ? colors.primary : colors.textSecondary }]}>
              {activeSpeaker ? (activeSpeaker.isLocal ? 'You are speaking' : 'Speaking now') : (directCall ? 'Private audio call' : 'The room is listening')}
            </Text>
          </View>
          <Text style={[styles.audioHint, typography.body, { color: colors.textSecondary }]}>{directCall ? 'Your voice is shared with the person on this call when your microphone is on.' : !localCanSpeak ? (localSpeakingPermission === false ? 'You are in listener mode. You can hear the room, but your microphone is currently disabled by the room host.' : 'Checking room permissions before enabling your microphone.') : 'Everyone can hear you while your microphone is on. Raising a hand does not change your microphone.'}</Text>
          {!directCall ? (
            <FlatList
              horizontal
              data={participants}
              keyExtractor={(participant) => participant.identity}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.participantConstellation}
              renderItem={({ item: participant }) => {
                const roomParticipant = moderationState?.participants?.find((entry) => entry.user_id === participant.identity);
                const role = roomParticipant?.role;
                const isRaised = Boolean(roomParticipant?.hand_raised_at);
                const isHost = role === 'host';
                const isModerator = role === 'moderator';
                return (
                  <Pressable
                    disabled={!moderationState}
                    onPress={() => setModerationSheetVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel={`${getParticipantDisplayName(participant)}${isHost ? ', host' : isModerator ? ', moderator' : ''}${isRaised ? ', hand raised' : ''}${participant.isSpeaking ? ', speaking' : ''}`}
                    style={({ pressed }) => [
                      styles.participantConstellationCard,
                      {
                        backgroundColor: participant.isSpeaking ? hexToRgba(colors.primary, 0.13) : hexToRgba(colors.surfaceAlt, 0.78),
                        borderColor: participant.isSpeaking ? colors.primary : colors.border,
                      },
                      pressed && { opacity: 0.82, transform: [{ scale: 0.98 }] },
                    ]}
                  >
                    <View style={styles.participantConstellationAvatar}>
                      <Avatar name={getParticipantDisplayName(participant)} color={colors.primary} size={46} />
                      {participant.isSpeaking ? <View style={[styles.participantSpeakingDot, { backgroundColor: colors.online, borderColor: colors.background }]} /> : null}
                    </View>
                    <Text numberOfLines={1} style={[styles.participantConstellationName, typography.small, { color: colors.textPrimary }]}>
                      {getParticipantDisplayName(participant)}
                    </Text>
                    <View style={styles.participantConstellationMeta}>
                      {roomParticipant ? (
                        <Text style={[styles.participantConstellationRole, { color: isHost ? colors.gold || colors.warning : isModerator ? colors.accent || colors.primary : colors.textSecondary }]}>
                          {isHost ? 'HOST' : isModerator ? 'MOD' : 'MEMBER'}
                        </Text>
                      ) : null}
                      {isRaised ? <Ionicons name="hand-left" size={14} color={colors.accent || colors.primary} /> : null}
                      <Ionicons name={participant.isMicrophoneEnabled === false ? 'mic-off-outline' : 'mic-outline'} size={14} color={participant.isMicrophoneEnabled === false ? colors.warning || colors.gold : colors.textSecondary} />
                    </View>
                  </Pressable>
                );
              }}
            />
          ) : null}
        </View>
      )}

      <View style={[styles.controls, { width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', backgroundColor: hexToRgba(colors.surface, 0.84), borderColor: colors.border }]}>
        <Pressable
          onPress={toggleMute}
          disabled={!localCanSpeak}
          accessibilityRole="button"
          accessibilityLabel={!localCanSpeak ? (localSpeakingPermission === false ? 'Microphone disabled by host' : 'Checking microphone permission') : muted ? 'Unmute microphone' : 'Mute microphone'}
          accessibilityState={{ selected: muted, disabled: !localCanSpeak }}
          style={({ pressed }) => [controlStyle(pressed, muted), !localCanSpeak && { opacity: 0.45 }]}
        >
          <Ionicons name={muted ? 'mic-off' : 'mic'} size={23} color={muted ? colors.onPrimary : colors.textPrimary} />
          <Text style={[styles.controlLabel, typography.small, { color: muted ? colors.onPrimary : colors.textPrimary }]}>{muted ? 'Unmute' : 'Mute'}</Text>
        </Pressable>
        <Pressable
          onPress={chooseAudioOutput}
          accessibilityRole="button"
          accessibilityLabel="Choose audio output"
          style={({ pressed }) => controlStyle(pressed)}
        >
          <Ionicons name="volume-high-outline" size={23} color={colors.textPrimary} />
          <Text style={[styles.controlLabel, typography.small, { color: colors.textPrimary }]}>{audioOutputLabel}</Text>
        </Pressable>
        <Pressable
            onPress={toggleCamera}
            disabled={!localCanSpeak}
            accessibilityRole="button"
            accessibilityLabel={!localCanSpeak ? 'Camera unavailable while microphone publishing is restricted' : cameraOff ? 'Turn camera on' : 'Turn camera off'}
            accessibilityState={{ selected: cameraOff, disabled: !localCanSpeak }}
            style={({ pressed }) => [controlStyle(pressed, isVideo && cameraOff), !localCanSpeak && { opacity: 0.45 }]}
          >
            <Ionicons name={cameraOff ? 'videocam-off' : 'videocam'} size={23} color={isVideo && cameraOff ? colors.onPrimary : colors.textPrimary} />
            <Text style={[styles.controlLabel, typography.small, { color: isVideo && cameraOff ? colors.onPrimary : colors.textPrimary }]}>{cameraOff ? 'Switch to video' : 'Switch to audio'}</Text>
        </Pressable>
        {isVideo && !cameraOff && (
          <Pressable
            onPress={switchCamera}
            disabled={!localCanSpeak}
            accessibilityRole="button"
            accessibilityLabel={cameraFacingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'}
            style={({ pressed }) => controlStyle(pressed)}
          >
            <Ionicons name="camera-reverse" size={22} color={colors.textPrimary} />
            <Text style={[styles.controlLabel, typography.small, { color: colors.textPrimary }]}>Flip camera</Text>
          </Pressable>
        )}
        {!directCall && moderationState ? (
          <>
            <Pressable
              onPress={toggleHandRaised}
              disabled={moderationBusy}
              accessibilityRole="button"
              accessibilityLabel={moderationState.participants?.find((entry) => entry.user_id === room.localParticipant.identity)?.hand_raised_at ? 'Lower hand' : 'Raise hand'}
              accessibilityState={{ selected: Boolean(moderationState.participants?.find((entry) => entry.user_id === room.localParticipant.identity)?.hand_raised_at), disabled: moderationBusy }}
              style={({ pressed }) => controlStyle(pressed, Boolean(moderationState.participants?.find((entry) => entry.user_id === room.localParticipant.identity)?.hand_raised_at))}
            >
              <Ionicons name={moderationState.participants?.find((entry) => entry.user_id === room.localParticipant.identity)?.hand_raised_at ? 'hand-left' : 'hand-left-outline'} size={22} color={colors.textPrimary} />
              <Text style={[styles.controlLabel, typography.small, { color: colors.textPrimary }]}>{moderationState.participants?.find((entry) => entry.user_id === room.localParticipant.identity)?.hand_raised_at ? 'Lower hand' : 'Raise hand'}</Text>
            </Pressable>
            <Pressable
              onPress={() => setModerationSheetVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Open participants and host tools"
              style={({ pressed }) => controlStyle(pressed)}
            >
              <Ionicons name="people-outline" size={22} color={colors.textPrimary} />
              <Text style={[styles.controlLabel, typography.small, { color: colors.textPrimary }]}>Participants</Text>
            </Pressable>
          </>
        ) : null}
        {canInviteNow && (
          <Pressable
            onPress={onAddPeople}
            accessibilityRole="button"
            accessibilityLabel="Add people to call"
            style={({ pressed }) => controlStyle(pressed, false)}
          >
            <Ionicons name="person-add" size={22} color={colors.textPrimary} />
            <Text style={[styles.controlLabel, typography.small, { color: colors.textPrimary }]}>Add people</Text>
          </Pressable>
        )}
        <Pressable
          onPress={onEnd}
          accessibilityRole="button"
          accessibilityLabel={endLabel === 'End call' ? 'End call' : 'Leave group call'}
          style={({ pressed }) => controlStyle(pressed, false, true)}
        >
          <Ionicons name="call" size={23} color={colors.onDanger} style={{ transform: [{ rotate: '135deg' }] }} />
          <Text style={[styles.controlLabel, typography.small, { color: colors.onDanger }]}>{endLabel || 'Leave'}</Text>
        </Pressable>
      </View>
      <Modal
        visible={moderationSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModerationSheetVisible(false)}
      >
        <View style={styles.audioPickerOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setModerationSheetVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close participants"
          />
          <View style={[styles.audioPickerCard, { backgroundColor: colors.surfaceElevated || colors.surface, borderColor: colors.border, shadowColor: colors.shadow, maxHeight: '82%', width: '92%', maxWidth: 560 }]}>
            <View style={styles.audioPickerHeading}>
              <View>
                <Text style={[typography.title, { color: colors.textPrimary }]}>Participants</Text>
                <Text style={[typography.small, { color: colors.textSecondary, marginTop: 4 }]}>
                  {moderationState?.participants?.length || 0}{moderationState?.capacity ? ` of ${moderationState.capacity}` : ''} connected · {moderationState?.participants?.filter((entry) => entry.hand_raised_at).length || 0} hands raised
                </Text>
              </View>
              <Pressable
                onPress={() => setModerationSheetVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close participants"
                style={styles.audioPickerClose}
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            <FlatList
              data={moderationState?.participants || []}
              keyExtractor={(entry) => entry.user_id}
              style={{ flexGrow: 0, maxHeight: 430 }}
              renderItem={({ item }) => {
                const participant = participants.find((entry) => entry.identity === item.user_id);
                const isLocal = item.user_id === room.localParticipant.identity;
                const displayName = participant ? getParticipantDisplayName(participant) : 'Participant';
                const isHost = item.role === 'host';
                const isModerator = item.role === 'moderator';
                return (
                  <View style={[styles.audioPickerOption, { borderColor: colors.border, alignItems: 'center' }]}>
                    <Avatar name={displayName} color={colors.primary} size={38} />
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <Text numberOfLines={1} style={[typography.bodyStrong, { color: colors.textPrimary }]}>{displayName}</Text>
                      <Text style={[typography.small, { color: item.hand_raised_at ? colors.accent || colors.primary : colors.textSecondary }]}>
                        {isHost ? 'Host' : isModerator ? 'Moderator' : 'Member'}{item.can_speak === false ? ' · Listener' : ' · Speaker access'}{item.hand_raised_at ? ' · Hand raised' : ''}
                      </Text>
                    </View>
                    {moderationState.viewerRole === 'host' && !isLocal && !isHost ? (
                      <Pressable
                        disabled={moderationBusy}
                        onPress={() => updateModeratorRole(item.user_id, !isModerator)}
                        accessibilityRole="button"
                        accessibilityLabel={isModerator ? `Remove moderator role from ${displayName}` : `Make ${displayName} a moderator`}
                        style={({ pressed }) => [styles.audioPickerClose, { width: 48, height: 48 }, pressed && { opacity: 0.7 }]}
                      >
                        <Ionicons name={isModerator ? 'shield-checkmark' : 'shield-outline'} size={19} color={colors.accent || colors.primary} />
                      </Pressable>
                    ) : null}
                    {moderationState.viewerRole === 'host' && !isLocal && !isHost ? (
                      <Pressable
                        disabled={moderationBusy}
                        onPress={() => { setModerationSheetVisible(false); setHostTransferTargetId(item.user_id); }}
                        accessibilityRole="button"
                        accessibilityLabel={`Transfer host to ${displayName}`}
                        style={({ pressed }) => [styles.audioPickerClose, { width: 48, height: 48 }, pressed && { opacity: 0.7 }]}
                      >
                        <Ionicons name="swap-horizontal" size={20} color={colors.accent || colors.primary} />
                      </Pressable>
                    ) : null}
                    {['host','moderator'].includes(moderationState.viewerRole) && !isLocal && item.role !== 'host' && (moderationState.viewerRole === 'host' || item.role === 'member') ? (
                      <>
                        <Pressable
                          disabled={moderationBusy}
                          onPress={() => muteParticipant(item.user_id)}
                          accessibilityRole="button"
                          accessibilityLabel={item.can_speak === false ? `Retry mute for ${displayName}` : `Mute ${displayName} in the room`}
                          style={({ pressed }) => [styles.audioPickerClose, { width: 48, height: 48 }, pressed && { opacity: 0.7 }]}
                        >
                          <Ionicons name="mic-off-outline" size={19} color={colors.warning || colors.gold} />
                        </Pressable>
                        <Pressable
                          disabled={moderationBusy || item.can_speak === true}
                          onPress={() => updateParticipantSpeakingPermission(item.user_id, true)}
                          accessibilityRole="button"
                          accessibilityLabel={`Allow ${displayName} to choose to speak`}
                          accessibilityState={{ selected: item.can_speak === true, disabled: moderationBusy || item.can_speak === true }}
                          style={({ pressed }) => [styles.audioPickerClose, { width: 48, height: 48 }, pressed && { opacity: 0.7 }]}
                        >
                          <Ionicons name="mic-outline" size={19} color={item.can_speak === false ? colors.accent || colors.primary : colors.textSecondary} />
                        </Pressable>
                        <Pressable
                          disabled={moderationBusy}
                          onPress={() => removeParticipant(item.user_id, displayName)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${displayName} from the room`}
                          style={({ pressed }) => [styles.audioPickerClose, { width: 48, height: 48 }, pressed && { opacity: 0.7 }]}
                        >
                          <Ionicons name="person-remove-outline" size={19} color={colors.danger || colors.warning} />
                        </Pressable>
                      </>
                    ) : null}
                    {['host','moderator'].includes(moderationState.viewerRole) && !isLocal && item.hand_raised_at && (moderationState.viewerRole === 'host' || item.role === 'member') ? (
                      <Pressable
                        disabled={moderationBusy}
                        onPress={() => dismissRaisedHand(item.user_id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Dismiss hand raised by ${displayName}`}
                        style={({ pressed }) => [styles.audioPickerClose, { width: 48, height: 48 }, pressed && { opacity: 0.7 }]}
                      >
                        <Ionicons name="hand-left" size={19} color={colors.warning || colors.gold} />
                      </Pressable>
                    ) : null}
                  </View>
                );
              }}
            />
            {(moderationState.pendingRemovalParticipants || []).map((item) => (
              <View key={item.user_id} style={[styles.modalParticipantRow, { borderBottomColor: colors.border }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Removal disconnect pending</Text>
                  <Text style={[typography.small, { color: colors.textSecondary }]}>Room access is revoked. Retry the LiveKit disconnect.</Text>
                </View>
                <Pressable disabled={moderationBusy} onPress={() => retryParticipantRemoval(item.user_id)}
                  accessibilityRole="button" accessibilityLabel="Retry participant disconnect"
                  style={({ pressed }) => [styles.audioPickerClose, { width: 48, height: 48 }, pressed && { opacity: 0.7 }]}>
                  <Ionicons name="refresh" size={19} color={colors.accent || colors.primary} />
                </Pressable>
              </View>
            ))}
            <Pressable onPress={() => setModerationSheetVisible(false)} style={styles.audioPickerCancel} accessibilityRole="button" accessibilityLabel="Close participants list">
              <Text style={[typography.bodyStrong, { color: colors.textSecondary }]}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <ConfirmActionModal
        visible={Boolean(hostTransferTargetId)}
        title="Transfer host role?"
        message="You will become a moderator. The selected participant will become the host and take control of room management."
        confirmLabel="Transfer host"
        cancelLabel="Keep host"
        onCancel={() => setHostTransferTargetId(null)}
        onConfirm={transferHost}
      />
      <Modal
        visible={audioOutputPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAudioOutputPickerVisible(false)}
      >
        <View style={styles.audioPickerOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAudioOutputPickerVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close audio output options"
          />
          <View style={[styles.audioPickerCard, { backgroundColor: colors.surfaceElevated || colors.surface, borderColor: colors.border, shadowColor: colors.shadow }]}>
            <View style={styles.audioPickerHeading}>
              <View>
                <Text style={[typography.title, { color: colors.textPrimary }]}>Audio output</Text>
                <Text style={[typography.small, { color: colors.textSecondary, marginTop: 4 }]}>Choose an output available on this device.</Text>
              </View>
              <Pressable
                onPress={() => setAudioOutputPickerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close audio output options"
                style={styles.audioPickerClose}
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
            {audioOutputOptions.map((output) => {
              const labels = { speaker: 'Speaker', earpiece: 'Phone earpiece', bluetooth: 'Bluetooth', wired_headset: 'Wired headset', headphones: 'Headphones', usb: 'USB audio' };
              return (
                <Pressable
                  key={output}
                  onPress={() => selectAudioOutput(output)}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${labels[output] || output.replace(/[_-]/g, ' ')} audio output`}
                  style={({ pressed }) => [styles.audioPickerOption, { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
                >
                  <Ionicons name={output === 'speaker' ? 'volume-high-outline' : output === 'earpiece' ? 'phone-portrait-outline' : 'headset-outline'} size={19} color={colors.accent || colors.primary} />
                  <Text style={[typography.bodyStrong, styles.audioPickerOptionText, { color: colors.textPrimary }]}>{labels[output] || output.replace(/[_-]/g, ' ')}</Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                </Pressable>
              );
            })}
            <Pressable onPress={() => setAudioOutputPickerVisible(false)} style={styles.audioPickerCancel} accessibilityRole="button" accessibilityLabel="Cancel audio output selection">
              <Text style={[typography.bodyStrong, { color: colors.textSecondary }]}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function getParticipantDisplayName(participant, fallback = 'Participant') {
  const name = typeof participant?.name === 'string' ? participant.name.trim() : '';
  if (name) return name;
  return participant?.isLocal ? 'You' : fallback;
}

export default function GroupCallScreen({ route, navigation }) {
  const { conversationId, conversationName = 'Group', callType = 'audio', roomId = null, directCallId = null, directCall = null, nativeCallId = null, nativeRequestId = null, isCaller = false, wasMinimized = false, connection: initialConnection = null } = route.params || {};
  const { colors, resolvedMode, typography } = useTheme();
  const [connection, setConnection] = useState(null);
  const [errorText, setErrorText] = useState('');
  const [busy, setBusy] = useState(true);
  const [invitePickerVisible, setInvitePickerVisible] = useState(false);
  const [confirmingEndRoom, setConfirmingEndRoom] = useState(false);
  const [canInvite, setCanInvite] = useState(false);
  const [canEnd, setCanEnd] = useState(false);
  const [participantIds, setParticipantIds] = useState([]);
  const endingRef = useRef(false);
  const minimizedRef = useRef(wasMinimized);
  const miniPlayerAnnouncedRef = useRef(false);
  const connectionRef = useRef(null);
  const nativeConnectedRef = useRef(false);
  const preserveAudioSessionRef = useRef(false);
  const handleParticipantsChange = useCallback((ids) => setParticipantIds(ids), []);

  useEffect(() => {
    let active = true;
    AudioSession.startAudioSession().catch(() => {});
    const connect = async () => {
      try {
        let result;
        if (directCallId) {
          result = initialConnection?.callId === directCallId && initialConnection?.token && initialConnection?.livekitUrl
            ? initialConnection
            : await backendFetch(`/calls/${directCallId}/livekit-token`, { method: 'POST' });
          const sourceCall = directCall || {};
          result = {
            ...result,
            room: {
              id: directCallId,
              conversation_id: sourceCall.conversation_id || conversationId,
              host_user_id: sourceCall.caller_id,
              source_call_id: directCallId,
              call_type: result.callType || sourceCall.call_type || callType,
            },
          };
        } else if (roomId) {
          result = initialConnection?.room?.id === roomId && initialConnection?.token && initialConnection?.livekitUrl
            ? initialConnection
            : await backendFetch(`/group-calls/${roomId}/join`, { method: 'POST' });
        } else {
          if (!conversationId) throw new Error('This group conversation is missing.');
          result = await backendFetch('/group-calls', {
            method: 'POST',
            body: JSON.stringify({ conversationId, callType }),
          });
        }
        if (active) {
          const connected = { ...result, roomId: result.roomId || result.room.id, callType: result.callType || result.room.call_type || callType };
          connectionRef.current = connected;
          setConnection(connected);
        } else if (result?.room?.id && !directCallId) {
          await backendFetch(`/group-calls/${result.room.id}/leave`, { method: 'POST' }).catch(() => {});
        }
      } catch (error) {
        if (active) setErrorText(error?.message || 'Group calling is not configured yet.');
      } finally {
        if (active) setBusy(false);
      }
    };
    connect();
    return () => {
      active = false;
      if (!preserveAudioSessionRef.current) AudioSession.stopAudioSession();
      const current = connectionRef.current;
      if (current?.roomId && !directCallId && !endingRef.current) {
        backendFetch(`/group-calls/${current.roomId}/leave`, { method: 'POST' }).catch(() => {});
      }
    };
  }, [conversationId, roomId, directCallId, directCall, initialConnection]);

  useEffect(() => {
    if (!connection?.room) return undefined;
    let active = true;
    (async () => {
      if (directCallId) {
        setCanInvite(true);
        setCanEnd(true);
        return;
      }
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth?.user?.id;
      if (!active || !userId) return;
      if (connection.room.source_call_id) {
        setCanInvite(connection.room.host_user_id === userId);
        setCanEnd(true);
        return;
      }
      const { data: membership } = await supabase.from('conversation_participants')
        .select('is_admin')
        .eq('conversation_id', connection.room.conversation_id || conversationId)
        .eq('user_id', userId)
        .maybeSingle();
      if (!active) return;
      const manager = connection.room.host_user_id === userId || membership?.is_admin === true;
      setCanInvite(manager);
      setCanEnd(manager);
    })().catch(() => {});
    return () => { active = false; };
  }, [connection?.room?.id, conversationId, directCallId]);

  const requestEndCall = useCallback(() => {
    if (!directCallId && canEnd) {
      setConfirmingEndRoom(true);
      return;
    }
    return endCallRef.current?.();
  }, [directCallId, canEnd]);

  const confirmEndRoom = useCallback(() => {
    setConfirmingEndRoom(false);
    return endCallRef.current?.();
  }, []);

  const invitePerson = async (person) => {
    if (directCallId) {
      endingRef.current = true;
      try {
        const result = await backendFetch(`/group-calls/upgrade/${directCallId}`, {
          method: 'POST',
          body: JSON.stringify({ userIds: [person.id], callType: connection?.callType || callType }),
        });
        if (!result?.room?.id) throw new Error('Could not upgrade this call to a conference.');
        preserveAudioSessionRef.current = true;
        navigation.replace('GroupCall', {
          roomId: result.room.id,
          connection: result,
          conversationId: result.room.conversation_id || conversationId,
          conversationName: 'Group call',
          wasMinimized: minimizedRef.current,
          callType: result.room.call_type || callType,
        });
      } catch (error) {
        endingRef.current = false;
        throw error;
      }
      return;
    }
    await backendFetch(`/group-calls/${connection.roomId}/invite`, {
      method: 'POST',
      body: JSON.stringify({ userIds: [person.id] }),
    });
  };

  const returnFromCall = useCallback(() => {
    const id = directCallId || connectionRef.current?.roomId;
    if (minimizedRef.current) {
      minimizedRef.current = false;
      DeviceEventEmitter.emit('zannychat:call-mini-player-restored', { id });
      const state = navigation.getState?.();
      const callIndex = state?.routes?.findIndex((item) => item.key === route.key) ?? -1;
      if (callIndex >= 0) {
        const routes = state.routes.filter((_, index) => index !== callIndex);
        if (routes.length) {
          const nextIndex = Math.max(0, Math.min(routes.length - 1, state.index - (callIndex <= state.index ? 1 : 0)));
          navigation.dispatch(CommonActions.reset({ index: nextIndex, routes }));
        } else {
          navigation.navigate('Main');
        }
      } else {
        navigation.dispatch(StackActions.pop(2));
      }
      return;
    }
    navigation.goBack();
  }, [directCallId, navigation, route.key]);

  const minimizeCall = useCallback(() => {
    const id = directCallId || connectionRef.current?.roomId;
    if (!id || !connectionRef.current?.roomId || minimizedRef.current) return;
    minimizedRef.current = true;
    miniPlayerAnnouncedRef.current = true;
    DeviceEventEmitter.emit('zannychat:call-mini-player', {
      id,
      routeName: 'GroupCall',
      title: conversationName || 'Group call',
      callType: connectionRef.current?.callType || callType,
      status: 'Connecting…',
      isGroup: !directCallId,
      endLabel: directCallId ? 'End call' : (canEnd ? 'End room' : 'Leave call'),
    });
    navigation.push('Main');
  }, [directCallId, conversationName, callType, navigation]);

  const endCallRef = useRef(null);

  const endCall = async () => {
    if (endingRef.current) return;
    if (!connection) { returnFromCall(); return; }
    endingRef.current = true;
    try {
      if (directCallId) {
        await updateCallStatus(directCallId, 'ended');
        if (nativeCallId) await endNativeCall(nativeCallId).catch(() => {});
      } else {
        await backendFetch(`/group-calls/${connection.roomId}/${canEnd ? 'end' : 'leave'}`, { method: 'POST' });
      }
    } catch (error) {
      // Let unmount cleanup retry a group participant leave if needed.
      endingRef.current = false;
      setErrorText(error?.message || 'The call could not be ended on the server. Leaving this device now.');
    } finally {
      returnFromCall();
    }
  };
  endCallRef.current = endCall;

  useEffect(() => {
    if (!wasMinimized || !minimizedRef.current || miniPlayerAnnouncedRef.current) return;
    const id = directCallId || connection?.roomId || roomId;
    if (!id) return;
    miniPlayerAnnouncedRef.current = true;
    DeviceEventEmitter.emit('zannychat:call-mini-player', {
      id,
      routeName: 'GroupCall',
      title: conversationName || 'Group call',
      callType: connection?.callType || callType,
      status: 'Connecting…',
      isGroup: !directCallId,
      endLabel: directCallId ? 'End call' : (canEnd ? 'End room' : 'Leave call'),
    });
  }, [wasMinimized, directCallId, connection?.roomId, roomId, conversationName, callType, canEnd]);

  useEffect(() => {
    const focus = navigation.addListener('focus', () => {
      if (minimizedRef.current) {
        minimizedRef.current = false;
        DeviceEventEmitter.emit('zannychat:call-mini-player-restored', { id: directCallId || connectionRef.current?.roomId });
      }
    });
    return focus;
  }, [navigation, directCallId]);

  useEffect(() => {
    const endRequest = DeviceEventEmitter.addListener('zannychat:call-mini-player-end', ({ id } = {}) => {
      const currentId = directCallId || connectionRef.current?.roomId;
      if (id && id === currentId && minimizedRef.current) endCallRef.current?.();
    });
    return () => endRequest.remove();
  }, [directCallId]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      if (minimizedRef.current) {
        minimizedRef.current = false;
        DeviceEventEmitter.emit('zannychat:call-mini-player-restored', { id: directCallId || connectionRef.current?.roomId });
      }
    });
    return unsubscribe;
  }, [navigation, directCallId]);

  const handleRoomConnected = useCallback(() => {
    if (nativeConnectedRef.current) return;
    if (isCaller && nativeCallId) {
      nativeConnectedRef.current = true;
      reportNativeOutgoingConnected(nativeCallId).catch(() => {});
    } else if (nativeRequestId) {
      nativeConnectedRef.current = true;
      fulfillNativeIncomingConnected(nativeRequestId).catch(() => {});
    }
  }, [isCaller, nativeCallId, nativeRequestId]);

  useEffect(() => {
    if (!directCallId || !supabase) return undefined;
    let active = true;
    const heartbeat = () => supabase.rpc('heartbeat_call_session', { p_call_id: directCallId })
      .then(({ error }) => {
        if (active && error && /expired|unauthorized|participant/i.test(error.message || '')) {
          setErrorText('This call session expired. Please start a new call.');
          updateCallStatus(directCallId, 'ended').catch(() => {});
        }
      }).catch(() => {});
    heartbeat();
    const timer = setInterval(heartbeat, 30_000);
    const handleCallUpdate = (next) => {
      if (!active || !next || endingRef.current) return;
      if (next.group_room_id) {
        endingRef.current = true;
        preserveAudioSessionRef.current = true;
        navigation.replace('GroupCall', {
          roomId: next.group_room_id,
          conversationId: next.conversation_id || conversationId,
          conversationName: 'Group call',
          wasMinimized: minimizedRef.current,
          callType: next.call_type || callType,
        });
      } else if (['declined', 'cancelled', 'ended', 'missed', 'failed'].includes(next.status)) {
        endingRef.current = true;
        if (nativeCallId) reportNativeCallEnded(nativeCallId, 'remoteEnded').catch(() => {});
        returnFromCall();
      }
    };
    const channel = supabase.channel(`direct-livekit-call:${directCallId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'call_sessions', filter: `id=eq.${directCallId}` }, (event) => handleCallUpdate(event?.new))
      .subscribe((channelStatus) => {
        if (channelStatus === 'SUBSCRIBED') {
          supabase.from('call_sessions').select('id,conversation_id,call_type,status,group_room_id')
            .eq('id', directCallId).maybeSingle()
            .then(({ data }) => { if (data) handleCallUpdate(data); }).catch(() => {});
        }
      });
    return () => {
      active = false;
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [callType, conversationId, directCallId, navigation, nativeCallId, returnFromCall]);

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={resolvedMode === 'light' ? 'dark-content' : 'light-content'} />
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <Text style={[styles.brand, typography.small, { color: colors.primary }]}>ZannyChat</Text>
          <Pressable
            onPress={minimizeCall}
            disabled={!connection}
            accessibilityRole="button"
            accessibilityLabel="Minimize call"
            accessibilityHint={(connection?.callType || callType) === 'video' ? 'Video call controls' : 'Audio call controls'}
            hitSlop={10}
            style={({ pressed }) => [styles.minimizeButton, { backgroundColor: colors.surface, borderColor: colors.border }, pressed && { opacity: 0.75 }, !connection && { opacity: 0.4 }]}
          >
            <Ionicons name="chevron-down" size={20} color={colors.textPrimary} />
          </Pressable>
        </View>
        <Text style={[styles.title, typography.title, { color: colors.textPrimary }]} numberOfLines={1}>{conversationName}</Text>
        <Text style={[styles.subtitle, typography.caption, { color: colors.textSecondary }]}>
          {directCallId ? ((connection?.callType || callType) === 'video' ? 'Private video call' : 'Private audio call') : ((connection?.callType || callType) === 'video' ? 'Group video call' : 'Group audio call')}
        </Text>
      </View>
      {busy ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.empty, { color: colors.textSecondary }]}>{directCallId ? ((connection?.callType || callType) === 'video' ? 'Preparing your private video call…' : 'Preparing your private audio call…') : 'Preparing your group call…'}</Text>
        </View>
      ) : errorText ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={40} color={colors.danger} />
          <Text style={[styles.error, typography.bodyStrong, { color: colors.textPrimary }]}>{errorText}</Text>
          <Text style={[styles.empty, { color: colors.textSecondary }]}>{directCallId ? 'Private calling needs a configured LiveKit media service. Please try again when the service is available.' : 'Group media requires a configured LiveKit SFU and server credentials.'}</Text>
          <Pressable onPress={() => navigation.goBack()} style={({ pressed }) => [styles.back, { backgroundColor: colors.primary }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel="Go back">
            <Text style={[styles.backText, typography.small, { color: colors.onPrimary }]}>Go back</Text>
          </Pressable>
        </View>
      ) : connection ? (
        <LiveKitRoom serverUrl={connection.livekitUrl} token={connection.token} connect={true} audio={true} video={connection.callType === 'video'} options={{ adaptiveStream: true, dynacast: true }}>
          <GroupRoomContent roomId={directCallId ? null : connection.roomId} callType={connection.callType} onEnd={requestEndCall} onAddPeople={() => setInvitePickerVisible(true)} canInvite={canInvite} onParticipantsChange={handleParticipantsChange} endLabel={canEnd ? 'End call' : 'Leave'} nativeCallId={nativeCallId} nativeRequestId={nativeRequestId} isCaller={isCaller} onRoomConnected={handleRoomConnected} directCall={Boolean(directCallId)} qualityCallId={directCallId} />
        </LiveKitRoom>
      ) : null}
      {connection?.room ? (
        <>
        <ConfirmActionModal
          visible={confirmingEndRoom}
          title="End room for everyone?"
          message="All participants will be disconnected from this room."
          confirmLabel="End room"
          cancelLabel="Keep room"
          onCancel={() => setConfirmingEndRoom(false)}
          onConfirm={confirmEndRoom}
        />
        <CallInvitePicker
          visible={invitePickerVisible}
          onClose={() => setInvitePickerVisible(false)}
          onInvite={invitePerson}
          conversationId={connection.room.conversation_id || conversationId}
          roomId={directCallId ? null : connection.roomId}
          filterToConversationMembers={!directCallId && !connection.room.source_call_id}
          excludeIds={participantIds}
          title="Add people to call"
        />
        </>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { alignItems: 'center', paddingTop: 8, paddingBottom: 10, paddingHorizontal: 20 },
  headerTopRow: { width: '100%', minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  minimizeButton: { width: 48, height: 48, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase' },
  title: { fontSize: 22, fontWeight: '800', marginTop: 8, maxWidth: '100%', textAlign: 'center' },
  subtitle: { fontSize: 13, marginTop: 4 },
  room: { flex: 1, justifyContent: 'space-between' },
  connectionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  connectionDot: { width: 7, height: 7, borderRadius: 4 },
  connectionText: { fontSize: 12, fontWeight: '600' },
  qualityPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 12, borderWidth: 1 },
  rosterStrip: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 10, gap: 7, width: '100%', maxWidth: 760, alignSelf: 'center' },
  rosterEyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 1.2 },
  rosterChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7 },
  rosterChip: { maxWidth: '48%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  rosterPresence: { width: 6, height: 6, borderRadius: 3 },
  rosterName: { maxWidth: 150, fontSize: 11, fontWeight: '700' },
  tiles: { padding: 8, gap: 8, flexGrow: 1 },
  tile: { flex: 1, minHeight: 190, margin: 4, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  pinnedTile: { width: '100%', minHeight: 250, maxHeight: 420, borderRadius: 22, borderWidth: 2, overflow: 'hidden', marginHorizontal: 8, marginTop: 8 },
  compactPinnedTile: { minHeight: 176, maxHeight: 280 },
  compactTile: { minHeight: 136 },
  compactVideo: { minHeight: 136 },
  compactVideoPlaceholder: { minHeight: 136 },
  video: { flex: 1, minHeight: 190 },
  screenShareStage: { width: '100%', maxWidth: 1120, height: 250, maxHeight: 380, alignSelf: 'center', borderWidth: 1, borderRadius: 18, overflow: 'hidden', marginHorizontal: 10, marginVertical: 6 },
  screenShareVideo: { flex: 1, minHeight: 210 },
  screenShareCaption: { position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: 'rgba(7,10,24,0.82)' },
  videoPlaceholder: { flex: 1, minHeight: 190, alignItems: 'center', justifyContent: 'center', gap: 10 },
  placeholderLabel: { textAlign: 'center', paddingHorizontal: 8 },
  tileCaption: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 9, backgroundColor: 'rgba(0,0,0,0.58)' },
  tileCaptionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  speakingLabel: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  tileName: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  videoEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  empty: { textAlign: 'center', padding: 16, lineHeight: 21 },
  audioStage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  groupAudioAura: { position: 'absolute', width: 194, height: 194, top: '50%', marginTop: -122, alignItems: 'center', justifyContent: 'center' },
  groupAudioAuraOuter: { position: 'absolute', width: 190, height: 190, borderRadius: 95, borderWidth: 1 },
  groupAudioAuraInner: { position: 'absolute', width: 158, height: 158, borderRadius: 79, borderWidth: 1, borderStyle: 'dashed' },
  groupAudioEyebrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginBottom: 18, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(139, 118, 255, 0.22)', backgroundColor: 'rgba(139, 118, 255, 0.07)' },
  groupAudioLiveDot: { width: 7, height: 7, borderRadius: 4, shadowColor: '#36D6A0', shadowOpacity: 0.55, shadowRadius: 7, elevation: 2 },
  groupAudioEyebrowText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  groupAudioCount: { marginTop: 7, fontSize: 11, letterSpacing: 0.3, textAlign: 'center' },
  speakerAvatarRing: { width: 124, height: 124, borderRadius: 62, borderWidth: 2, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  speakerStatus: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, marginTop: 12 },
  speakerStatusText: { fontSize: 11, fontWeight: '800' },
  audioTitle: { fontSize: 21, fontWeight: '800', marginTop: 20, textAlign: 'center' },
  audioHint: { marginTop: 8, textAlign: 'center', lineHeight: 20, maxWidth: 300 },
  participantConstellation: { paddingHorizontal: 16, paddingVertical: 8, gap: 10, alignItems: 'center' },
  participantConstellationCard: { width: 116, minHeight: 126, borderWidth: 1, borderRadius: 18, padding: 10, alignItems: 'center', justifyContent: 'center', gap: 6 },
  participantConstellationAvatar: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
  participantSpeakingDot: { position: 'absolute', right: 0, bottom: 1, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  participantConstellationName: { maxWidth: 96, fontWeight: '700', textAlign: 'center' },
  participantConstellationMeta: { minHeight: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  participantConstellationRole: { fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  participantList: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 22 },
  participantChip: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, paddingVertical: 7, paddingHorizontal: 10 },
  participantName: { fontSize: 12, fontWeight: '600', maxWidth: 180 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 9, marginHorizontal: 12, marginBottom: 14, padding: 12, paddingBottom: 16, borderRadius: 28, borderWidth: 1 },
  audioPickerOverlay: { flex: 1, backgroundColor: 'rgba(4,6,18,0.72)', justifyContent: 'center', alignItems: 'center', padding: 22 },
  audioPickerCard: { width: '100%', maxWidth: 380, borderRadius: 26, borderWidth: 1, padding: 18, shadowOpacity: 0.28, shadowRadius: 28, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  audioPickerHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 },
  audioPickerClose: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  audioPickerOption: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, marginTop: 8 },
  audioPickerOptionText: { flex: 1 },
  audioPickerCancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  control: { minWidth: 68, minHeight: 68, borderRadius: 22, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8 },
  controlLabel: { fontSize: 11, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  error: { fontSize: 17, fontWeight: '700', textAlign: 'center', marginTop: 16, maxWidth: '100%' },
  back: { marginTop: 22, paddingVertical: 12, paddingHorizontal: 22, borderRadius: 14 },
  backText: { color: '#FFFFFF', fontWeight: '800' },
});
