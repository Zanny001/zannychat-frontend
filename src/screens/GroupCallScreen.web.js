import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DeviceEventEmitter, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { CommonActions, StackActions } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Room, RoomEvent, Track } from 'livekit-client';
import { backendFetch } from '../services/backendClient';
import { supabase } from '../services/supabaseClient';
import { useTheme } from '../theme/ThemeContext';
import CallInvitePicker from '../components/CallInvitePicker';
import ConfirmActionModal from '../components/ConfirmActionModal';
import Avatar from '../components/Avatar';
import { updateCallStatus } from '../services/calls';
import { GroupCallSharingPanel, useGroupCallFileSharing } from '../components/GroupCallSharingPanel';
import GroupVideoLayoutPicker from '../components/GroupVideoLayoutPicker';
import GroupVideoLayoutSurface from '../components/GroupVideoLayoutSurface';

function getParticipantDisplayName(participant, fallback = 'Participant') {
  const name = typeof participant?.name === 'string' ? participant.name.trim() : '';
  if (name) return name;
  return participant?.isLocal ? 'You' : fallback;
}

function MediaTile({ track, name, local, colors, tileWidth, compact = false, screenShare = false }) {
  const elementRef = useRef(null);
  useEffect(() => {
    if (!track || !elementRef.current) return undefined;
    const element = track.attach();
    element.autoplay = true;
    element.playsInline = true;
    element.muted = Boolean(local);
    element.style.width = '100%';
    element.style.height = '100%';
    element.style.objectFit = screenShare ? 'contain' : 'cover';
    elementRef.current.replaceChildren(element);
    return () => {
      track.detach(element);
      elementRef.current?.replaceChildren();
    };
  }, [track, local]);
  return (
    <View style={[styles.videoTile, compact && styles.compactVideoTile, screenShare && styles.screenShareVideoTile, { width: tileWidth, backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      <View ref={elementRef} style={styles.videoElement} />
      <View style={styles.videoName}><Text style={styles.videoNameText}>{name}</Text></View>
    </View>
  );
}

export default function GroupCallScreenWeb({ route, navigation }) {
  const { roomId, directCallId = null, directCall = null, conversationId, conversationName = 'Group call', callType = 'audio', wasMinimized = false, connection: initialConnection = null } = route.params || {};
  const { colors, typography } = useTheme();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const compactViewport = viewportHeight < 760;
  const compactCallViewport = viewportHeight < 650 || viewportWidth < 340;
  const videoTileWidth = viewportWidth < 360 ? '100%' : viewportWidth >= 1000 ? '31%' : '47%';
  const [connection, setConnection] = useState(null);
  const [status, setStatus] = useState('Connecting…');
  const [errorText, setErrorText] = useState('');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(callType !== 'video');
  const [screenShareBusy, setScreenShareBusy] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [videoLayout, setVideoLayout] = useState('auto');
  const [stableActiveSpeakerIdentity, setStableActiveSpeakerIdentity] = useState(null);
  const [floatingSelfView, setFloatingSelfView] = useState(true);
  const [splitSwapped, setSplitSwapped] = useState(false);
  const [selfViewCorner, setSelfViewCorner] = useState(0);
  const [isVideo, setIsVideo] = useState(callType === 'video');
  const [cameraFacingMode, setCameraFacingMode] = useState('user');
  const [moderationState, setModerationState] = useState(null);
  const [moderationSheetVisible, setModerationSheetVisible] = useState(false);
  const [moderationBusy, setModerationBusy] = useState(false);
  const [hostTransferTargetId, setHostTransferTargetId] = useState(null);
  const cameraSwitchInProgressRef = useRef(false);
  const [remoteVideoTracks, setRemoteVideoTracks] = useState([]);
  const [participantIds, setParticipantIds] = useState([]);
  const [activeSpeakerIdentity, setActiveSpeakerIdentity] = useState(null);
  const [pinnedParticipantId, setPinnedParticipantId] = useState(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [invitePickerVisible, setInvitePickerVisible] = useState(false);
  const [confirmingEndRoom, setConfirmingEndRoom] = useState(false);
  const [canInvite, setCanInvite] = useState(false);
  const [canEnd, setCanEnd] = useState(false);
  const roomRef = useRef(null);
  const joinedRoomIdRef = useRef(roomId || null);
  const remoteAudioRef = useRef(null);
  const remoteAudioTracksRef = useRef(new Map());
  const activeRef = useRef(false);
  const endedRef = useRef(false);
  const minimizedRef = useRef(wasMinimized);
  const miniPlayerAnnouncedRef = useRef(false);
  const requestedVideo = callType === 'video';
  const isVideoMode = isVideo;
  const canInviteNow = canInvite && status === 'Connected';
  const localSpeakingPermission = moderationState?.participants?.find((entry) => entry.user_id === roomRef.current?.localParticipant?.identity)?.can_speak;
  const handleSharingError = useCallback((message) => setErrorText(message), []);
  const { sharedFiles, transfer, shareFile, openSharedFile, presentFile, closePresentation, presentedFile, presentedFileId } = useGroupCallFileSharing(roomRef.current, handleSharingError);
  const localCanSpeak = Boolean(directCallId) || localSpeakingPermission === true;

  const refreshModerationState = useCallback(async () => {
    if (directCallId || !connection?.roomId || roomRef.current?.state !== 'connected') return null;
    const state = await backendFetch(`/group-calls/${connection.roomId}/moderation/state`, { method: 'GET' });
    setModerationState(state);
    return state;
  }, [connection?.roomId, directCallId]);

  useEffect(() => {
    if (directCallId || status !== 'Connected' || !connection?.roomId) {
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
  }, [connection?.roomId, directCallId, refreshModerationState, status]);

  useEffect(() => {
    if (!roomId && !directCallId && !conversationId) {
      setStatus('Unavailable');
      setErrorText('This group conversation is missing.');
      return undefined;
    }
    let active = true;
    activeRef.current = true;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;

    const refreshParticipants = () => {
      if (!active) return;
      setParticipantIds([room.localParticipant.identity, ...Array.from(room.remoteParticipants.values()).map((p) => p.identity)].filter(Boolean));
    };
    const onTrackSubscribed = (track, _publication, participant) => {
      if (track.kind === Track.Kind.Audio) {
        const previousElement = remoteAudioTracksRef.current.get(track.sid);
        if (previousElement) {
          track.detach(previousElement);
          previousElement.remove?.();
        }
        const element = track.attach();
        element.autoplay = true;
        element.playsInline = true;
        element.muted = false;
        element.volume = 1;
        element.setAttribute?.('autoplay', '');
        element.setAttribute?.('playsinline', '');
        const audioContainer = remoteAudioRef.current;
        if (audioContainer && element.parentNode !== audioContainer) audioContainer.appendChild(element);
        remoteAudioTracksRef.current.set(track.sid, element);
        // Browsers may reject autoplay until a user gesture. Surface the
        // existing audio-unlock action instead of silently losing remote audio.
        const playback = element.play?.();
        if (playback?.catch) playback.catch(() => { if (active) setAudioBlocked(true); });
      } else if (track.kind === Track.Kind.Video) {
        setRemoteVideoTracks((current) => current.some((entry) => entry.track.sid === track.sid)
          ? current.map((entry) => entry.track.sid === track.sid
            ? { ...entry, track, participant, isMuted: Boolean(track.isMuted) }
            : entry)
          : [...current, { track, participant, isMuted: Boolean(track.isMuted) }]);
      }
      refreshParticipants();
      setAudioBlocked(!room.canPlaybackAudio);
    };
    const updateRemoteVideoMuteState = (publication, participant, isMuted) => {
      const trackSid = publication?.trackSid || publication?.sid || publication?.track?.sid;
      if (publication?.kind !== Track.Kind.Video) return;
      if (publication?.source && publication.source !== Track.Source.Camera) return;
      if (!trackSid && !participant?.identity) return;
      setRemoteVideoTracks((current) => current.map((entry) => (
        (trackSid && entry.track.sid === trackSid) || (!trackSid && entry.participant?.identity === participant.identity)
          ? { ...entry, isMuted }
          : entry
      )));
    };
    const onTrackMuted = (publication, participant) => {
      updateRemoteVideoMuteState(publication, participant, true);
      refreshParticipants();
    };
    const onTrackUnmuted = (publication, participant) => {
      updateRemoteVideoMuteState(publication, participant, false);
      refreshParticipants();
    };
    const onTrackUnsubscribed = (track) => {
      const detached = track.detach();
      (Array.isArray(detached) ? detached : [detached]).filter(Boolean).forEach((element) => element.remove?.());
      remoteAudioTracksRef.current.delete(track.sid);
      if (track.kind === Track.Kind.Video) setRemoteVideoTracks((current) => current.filter((entry) => entry.track.sid !== track.sid));
      refreshParticipants();
    };
    const syncScreenShareState = () => {
      if (!active) return;
      setScreenSharing(Boolean(room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track));
    };
    room.on(RoomEvent.LocalTrackPublished, syncScreenShareState);
    room.on(RoomEvent.LocalTrackUnpublished, syncScreenShareState);
    room.on(RoomEvent.TrackSubscribed, onTrackSubscribed);
    room.on(RoomEvent.TrackMuted, onTrackMuted);
    room.on(RoomEvent.TrackUnmuted, onTrackUnmuted);
    room.on(RoomEvent.TrackUnsubscribed, onTrackUnsubscribed);
    room.on(RoomEvent.ParticipantConnected, refreshParticipants);
    room.on(RoomEvent.ParticipantDisconnected, refreshParticipants);
    const onActiveSpeakersChanged = (speakers) => {
      if (active) setActiveSpeakerIdentity(speakers?.[0]?.identity || null);
    };
    room.on(RoomEvent.ActiveSpeakersChanged, onActiveSpeakersChanged);
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => setAudioBlocked(!room.canPlaybackAudio));
    room.on(RoomEvent.Reconnecting, () => { if (active) setStatus('Reconnecting…'); });
    room.on(RoomEvent.Reconnected, () => { if (active) setStatus('Connected'); });
    room.on(RoomEvent.Disconnected, () => { if (active && !endedRef.current) setStatus('Disconnected'); });

    (async () => {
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
        result = await backendFetch('/group-calls', {
          method: 'POST',
          body: JSON.stringify({ conversationId, callType }),
        });
      }
      if (!active) {
        if (result?.room?.id && !directCallId) await backendFetch(`/group-calls/${result.room.id}/leave`, { method: 'POST' }).catch(() => {});
        return;
      }
      const connected = { ...result, roomId: result.roomId || result.room.id, callType: result.callType || result.room.call_type || callType };
      joinedRoomIdRef.current = connected.roomId;
      setConnection(connected);
      setIsVideo(connected.callType === 'video');
      setCameraOff(connected.callType !== 'video');
      await room.connect(connected.livekitUrl, connected.token);
      if (!active) return;
      await room.localParticipant.setMicrophoneEnabled(true);
      if (connected.callType === 'video') {
        try {
          await room.localParticipant.setCameraEnabled(true);
          setCameraOff(false);
        } catch (_) {
          setCameraOff(true);
          setErrorText('Camera access is unavailable. You can continue with audio.');
        }
      }
      refreshParticipants();
      setAudioBlocked(!room.canPlaybackAudio);
      setStatus('Connected');
    })().catch(async (error) => {
      if (!active) return;
      // A failed browser media startup must not leave an accepted direct call
      // appearing active after the caller has lost its media connection.
      const activeRoomId = joinedRoomIdRef.current;
      if (directCallId && activeRoomId) {
        await updateCallStatus(directCallId, 'ended').catch(() => {});
      } else if (activeRoomId) {
        await backendFetch(`/group-calls/${activeRoomId}/leave`, { method: 'POST' }).catch(() => {});
      }
      try { room.disconnect(); } catch (_) {}
      const permissionMessage = error?.name === 'NotAllowedError'
        ? 'Chrome blocked microphone or camera access. Allow ZannyChat to use your microphone and camera in site settings, then start a new call.'
        : error?.name === 'NotFoundError'
          ? 'No usable microphone or camera was found on this device.'
          : error?.name === 'NotReadableError'
            ? 'Your microphone or camera is busy in another app. Close other apps using it and try again.'
            : error?.name === 'OverconstrainedError'
              ? 'This device cannot provide the requested call quality. Try again with another camera or microphone.'
              : error?.message || 'Could not connect to this call. Check your connection and try again.';
      setStatus('Unavailable');
      setErrorText(permissionMessage);
    });

    return () => {
      active = false;
      activeRef.current = false;
      room.off(RoomEvent.ActiveSpeakersChanged, onActiveSpeakersChanged);
      room.removeAllListeners();
      for (const [trackSid, element] of remoteAudioTracksRef.current) {
        try {
          const publication = Array.from(room.remoteParticipants.values())
            .flatMap((participant) => Array.from(participant.trackPublications.values()))
            .find((entry) => entry.trackSid === trackSid || entry.track?.sid === trackSid);
          publication?.track?.detach(element);
        } catch (_) {}
        element.remove?.();
      }
      remoteAudioTracksRef.current.clear();
      room.disconnect();
      for (const publication of room.localParticipant.trackPublications.values()) publication.track?.stop?.();
      const activeRoomId = joinedRoomIdRef.current;
      if (!directCallId && !endedRef.current && activeRoomId) backendFetch(`/group-calls/${activeRoomId}/leave`, { method: 'POST' }).catch(() => {});
      roomRef.current = null;
    };
  }, [roomId, directCallId, directCall, requestedVideo, initialConnection, conversationId, callType]);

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

  useEffect(() => {
    if (!connection?.roomId || status !== 'Connected') return undefined;
    let active = true;
    const heartbeat = async () => {
      try {
        let result;
        if (directCallId) {
          if (!supabase) throw new Error('Supabase is unavailable for call presence.');
          result = await supabase.rpc('heartbeat_call_session', { p_call_id: directCallId });
          if (result?.error) throw result.error;
        } else {
          result = await backendFetch(`/group-calls/${connection.roomId}/heartbeat`, { method: 'POST' });
        }
        return result;
      } catch (error) {
        if (active) console.warn('[calls] presence heartbeat failed:', error?.message || error);
        return null;
      }
    };
    heartbeat();
    const interval = setInterval(heartbeat, 30_000);
    return () => { active = false; clearInterval(interval); };
  }, [connection?.roomId, directCallId, status]);

  const toggleHandRaised = async () => {
    const userId = roomRef.current?.localParticipant?.identity;
    if (!userId || !connection?.roomId) return;
    const current = moderationState?.participants?.find((entry) => entry.user_id === userId);
    const raised = !Boolean(current?.hand_raised_at);
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${connection.roomId}/moderation/hand`, {
        method: 'POST', body: JSON.stringify({ raised }),
      });
      await refreshModerationState();
    } catch (_) {
      setErrorText('Your hand state could not be updated. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const transferHost = async () => {
    if (!hostTransferTargetId || !connection?.roomId) return;
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${connection.roomId}/moderation/host-transfer`, {
        method: 'POST', body: JSON.stringify({ userId: hostTransferTargetId }),
      });
      setHostTransferTargetId(null);
      setModerationSheetVisible(false);
      await refreshModerationState();
    } catch (_) {
      setErrorText('Room ownership was not changed. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const dismissRaisedHand = async (userId) => {
    if (!connection?.roomId) return;
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${connection.roomId}/moderation/hand/${encodeURIComponent(userId)}/dismiss`, {
        method: 'POST',
      });
      await refreshModerationState();
    } catch (_) {
      setErrorText('The raised-hand request was not dismissed. Please try again.');
    } finally {
      setModerationBusy(false);
    }
  };

  const updateModeratorRole = async (userId, enabled) => {
    if (!connection?.roomId) return;
    setModerationBusy(true);
    try {
      await backendFetch(`/group-calls/${connection.roomId}/moderation/moderators/${encodeURIComponent(userId)}`, {
        method: 'PUT', body: JSON.stringify({ enabled }),
      });
      await refreshModerationState();
    } catch (_) {
      setErrorText('The participant role could not be updated. Please try again.');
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
          if (result?.mediaRemovalPending) Alert.alert('Removal recorded', 'Room access is revoked, but the media disconnect is pending. Retry the removal action if the participant remains connected.');
        } catch (_) {
          Alert.alert('Could not remove participant', 'The room did not confirm the removal. Please try again.');
        } finally {
          setModerationBusy(false);
        }
      } },
    ]);
  };

  const toggleMute = useCallback(async () => {
    if (!localCanSpeak) return;
    const next = !muted;
    try {
      await roomRef.current?.localParticipant.setMicrophoneEnabled(!next);
      setMuted(next);
    } catch (error) { setErrorText(error?.message || 'Could not change microphone state.'); }
  }, [localCanSpeak, muted]);

  const toggleCamera = useCallback(async () => {
    if (!localCanSpeak) return;
    const next = !cameraOff;
    try {
      await roomRef.current?.localParticipant.setCameraEnabled(!next);
      setCameraOff(next);
    } catch (error) { setErrorText(error?.message || 'Could not change camera state.'); }
  }, [cameraOff, localCanSpeak]);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!isVideoMode || screenShareBusy || !room || room.state !== 'connected') return;
    setScreenShareBusy(true);
    try {
      const anotherParticipantSharing = remoteVideoTracks.some((entry) => entry.track?.source === Track.Source.ScreenShare && entry.participant?.identity !== room.localParticipant.identity);
      if (!screenSharing && anotherParticipantSharing) {
        setErrorText('Another participant is already sharing. Wait until their presentation ends.');
        return;
      }
      await room.localParticipant.setScreenShareEnabled(!screenSharing, { audio: true, contentHint: 'detail' });
      setScreenSharing(!screenSharing);
      setErrorText('');
    } catch (error) {
      setErrorText(error?.name === 'NotAllowedError'
        ? 'Screen sharing was cancelled or denied. Your call is still active; choose Share screen and allow browser capture when ready.'
        : error?.message || 'Could not start screen sharing. Your call is still active.');
    } finally {
      setScreenShareBusy(false);
    }
  }, [isVideoMode, screenShareBusy, screenSharing, remoteVideoTracks]);

  const switchCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!localCanSpeak || cameraSwitchInProgressRef.current || cameraOff || !isVideo || !activeRef.current || !room || room.state !== 'connected') return;
    const videoTrack = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
    if (!videoTrack || typeof videoTrack.restartTrack !== 'function') {
      setErrorText('Camera switching is unavailable on this device. Your call can continue.');
      return;
    }
    const nextFacingMode = cameraFacingMode === 'user' ? 'environment' : 'user';
    cameraSwitchInProgressRef.current = true;
    try {
      await videoTrack.restartTrack({ facingMode: nextFacingMode });
      setCameraFacingMode(nextFacingMode);
      setErrorText('');
    } catch (_) {
      setErrorText('Could not switch camera. Your current camera is still active.');
    } finally {
      cameraSwitchInProgressRef.current = false;
    }
  }, [cameraFacingMode, cameraOff, isVideo, localCanSpeak]);

  const enableAudio = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.startAudio();
      const playbackResults = await Promise.allSettled(
        Array.from(remoteAudioTracksRef.current.values()).map((element) => element.play?.())
      );
      const rejectedPlayback = playbackResults.some((result) => result.status === 'rejected');
      setAudioBlocked(!room.canPlaybackAudio || rejectedPlayback);
    } catch (_) { setAudioBlocked(true); }
  }, []);

  const returnFromCall = useCallback(() => {
    const id = directCallId || connection?.roomId || joinedRoomIdRef.current;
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
  }, [directCallId, connection?.roomId, navigation, route.key]);

  const minimizeCall = useCallback(() => {
    const id = directCallId || connection?.roomId || joinedRoomIdRef.current;
    if (!id || !roomRef.current || minimizedRef.current) return;
    minimizedRef.current = true;
    miniPlayerAnnouncedRef.current = true;
    DeviceEventEmitter.emit('zannychat:call-mini-player', {
      id,
      routeName: 'GroupCall',
      title: conversationName || 'Group call',
      callType: connection?.callType || callType,
      status,
      isGroup: !directCallId,
      endLabel: directCallId ? 'End call' : (canEnd ? 'End room' : 'Leave call'),
    });
    navigation.push('Main');
  }, [directCallId, connection?.roomId, conversationName, callType, status, canEnd, navigation]);

  const endCall = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    const activeRoom = roomRef.current;
    // Disconnect and stop local capture, then leave immediately. Server state
    // is updated asynchronously so an offline API cannot trap the user in-call.
    try { activeRoom?.disconnect(); } catch (_) {}
    try {
      for (const publication of activeRoom?.localParticipant?.trackPublications?.values?.() || []) {
        publication.track?.stop?.();
      }
    } catch (_) {}
    const activeRoomId = connection?.roomId || joinedRoomIdRef.current || roomId;
    returnFromCall();
    const persistLeave = directCallId
      ? updateCallStatus(directCallId, 'ended')
      : activeRoomId
        ? backendFetch(`/group-calls/${activeRoomId}/${canEnd ? 'end' : 'leave'}`, { method: 'POST' })
        : Promise.resolve();
    Promise.resolve(persistLeave).catch((error) => {
      // Heartbeats stop on unmount; backend stale-session cleanup is the
      // fallback if the best-effort leave request cannot reach the server.
      console.warn('[calls] local room disconnected; server leave update failed:', error?.message || error);
    });
  }, [canEnd, connection?.roomId, directCallId, returnFromCall, roomId]);

  useEffect(() => {
    if (!wasMinimized || !minimizedRef.current || miniPlayerAnnouncedRef.current) return;
    const id = directCallId || connection?.roomId || roomId || joinedRoomIdRef.current;
    if (!id) return;
    miniPlayerAnnouncedRef.current = true;
    DeviceEventEmitter.emit('zannychat:call-mini-player', {
      id,
      routeName: 'GroupCall',
      title: conversationName || 'Group call',
      callType: connection?.callType || callType,
      status: connection ? status : 'Connecting…',
      isGroup: !directCallId,
      endLabel: directCallId ? 'End call' : (canEnd ? 'End room' : 'Leave call'),
    });
  }, [wasMinimized, directCallId, connection?.roomId, roomId, conversationName, callType, status, canEnd]);

  useEffect(() => {
    const focus = navigation.addListener('focus', () => {
      if (minimizedRef.current) {
        minimizedRef.current = false;
        DeviceEventEmitter.emit('zannychat:call-mini-player-restored', { id: directCallId || connection?.roomId || joinedRoomIdRef.current });
      }
    });
    return focus;
  }, [navigation, directCallId, connection?.roomId]);

  useEffect(() => {
    const id = directCallId || connection?.roomId || joinedRoomIdRef.current;
    if (id) DeviceEventEmitter.emit('zannychat:call-mini-player-status', { id, status });
  }, [directCallId, connection?.roomId, status]);

  useEffect(() => {
    const endRequest = DeviceEventEmitter.addListener('zannychat:call-mini-player-end', ({ id } = {}) => {
      const currentId = directCallId || connection?.roomId || joinedRoomIdRef.current;
      if (id && id === currentId && minimizedRef.current) endCall();
    });
    return () => endRequest.remove();
  }, [directCallId, connection?.roomId, endCall]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove', () => {
      if (minimizedRef.current) {
        minimizedRef.current = false;
        DeviceEventEmitter.emit('zannychat:call-mini-player-restored', { id: directCallId || connection?.roomId || joinedRoomIdRef.current });
      }
    });
    return unsubscribe;
  }, [navigation, directCallId, connection?.roomId]);

  const requestEndCall = useCallback(() => {
    if (!directCallId && canEnd) {
      setConfirmingEndRoom(true);
      return;
    }
    return endCall();
  }, [directCallId, canEnd, endCall]);

  const confirmEndRoom = useCallback(() => {
    setConfirmingEndRoom(false);
    return endCall();
  }, [endCall]);

  const invitePerson = useCallback(async (person) => {
    if (directCallId) {
      endedRef.current = true;
      let result;
      try {
        result = await backendFetch(`/group-calls/upgrade/${directCallId}`, {
          method: 'POST',
          body: JSON.stringify({ userIds: [person.id], callType: connection?.callType || callType }),
        });
      } catch (error) {
        endedRef.current = false;
        throw error;
      }
      if (!result?.room?.id) {
        endedRef.current = false;
        throw new Error('Could not upgrade this call to a conference.');
      }
      navigation.replace('GroupCall', {
        roomId: result.room.id,
        connection: result,
        conversationId: result.room.conversation_id || conversationId,
        conversationName: 'Group call',
        wasMinimized: minimizedRef.current,
        callType: result.room.call_type || callType,
      });
      return;
    }
    await backendFetch(`/group-calls/${connection.roomId}/invite`, {
      method: 'POST',
      body: JSON.stringify({ userIds: [person.id] }),
    });
  }, [callType, connection?.callType, connection?.roomId, conversationId, directCallId, navigation]);

  useEffect(() => {
    if (!directCallId || !supabase) return undefined;
    let active = true;
    const handleCallUpdate = (next) => {
      if (!active || !next || endedRef.current) return;
      if (next.group_room_id) {
        endedRef.current = true;
        navigation.replace('GroupCall', {
          roomId: next.group_room_id,
          conversationId: next.conversation_id || conversationId,
          conversationName: 'Group call',
          wasMinimized: minimizedRef.current,
          callType: next.call_type || callType,
        });
      } else if (['declined', 'cancelled', 'ended', 'missed', 'failed'].includes(next.status)) {
        endedRef.current = true;
        returnFromCall();
      }
    };
    const channel = supabase.channel(`direct-livekit-call-web:${directCallId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'call_sessions', filter: `id=eq.${directCallId}` }, (event) => handleCallUpdate(event?.new))
      .subscribe((channelStatus) => {
        if (channelStatus === 'SUBSCRIBED') {
          supabase.from('call_sessions').select('id,conversation_id,call_type,status,group_room_id')
            .eq('id', directCallId).maybeSingle()
            .then(({ data }) => { if (data) handleCallUpdate(data); }).catch(() => {});
        }
      });
    return () => { active = false; supabase.removeChannel(channel); };
  }, [callType, conversationId, directCallId, navigation, returnFromCall]);

  const localCameraTrack = roomRef.current?.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
  const localScreenShareTrack = roomRef.current?.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.videoTrack;
  useEffect(() => {
    const timer = setTimeout(() => setStableActiveSpeakerIdentity(activeSpeakerIdentity), activeSpeakerIdentity ? 240 : 900);
    return () => clearTimeout(timer);
  }, [activeSpeakerIdentity]);

  const activeSpeaker = activeSpeakerIdentity
    ? (activeSpeakerIdentity === roomRef.current?.localParticipant?.identity
      ? roomRef.current?.localParticipant
      : roomRef.current?.remoteParticipants?.get(activeSpeakerIdentity))
    : null;
  const featuredSpeaker = activeSpeaker || (directCallId ? roomRef.current?.remoteParticipants?.values?.().next?.().value || roomRef.current?.localParticipant || null : null);
  const remoteVideoTracksView = remoteVideoTracks;
  const remoteScreenShareEntry = remoteVideoTracksView.find((entry) => entry.track?.source === Track.Source.ScreenShare && !entry.isMuted) || null;
  const localParticipant = roomRef.current?.localParticipant || null;
  const remoteParticipants = roomRef.current ? Array.from(roomRef.current.remoteParticipants.values()) : [];
  const activeScreenShareTrack = localScreenShareTrack
    ? { track: localScreenShareTrack, participant: localParticipant, isLocal: true }
    : remoteScreenShareEntry ? { ...remoteScreenShareEntry, isLocal: false } : null;
  const videoParticipantEntries = [
    ...(localParticipant ? [{
      identity: localParticipant.identity,
      participant: localParticipant,
      track: !cameraOff ? localCameraTrack : null,
      isLocal: true,
      cameraOff: cameraOff || localParticipant.isCameraEnabled === false,
    }] : []),
    ...remoteParticipants.map((participant) => {
      const publication = remoteVideoTracksView.find((entry) => entry.participant?.identity === participant.identity && entry.track?.source === Track.Source.Camera);
      return {
        identity: participant.identity,
        participant,
        track: publication && !publication.isMuted ? publication.track : null,
        isLocal: false,
        cameraOff: participant.isCameraEnabled === false || Boolean(publication?.isMuted),
      };
    }),
  ];
  const pinnedVideoParticipant = videoParticipantEntries.find((entry) => entry.identity === pinnedParticipantId) || null;
  const galleryVideoParticipantEntries = pinnedVideoParticipant
    ? videoParticipantEntries.filter((entry) => entry.identity !== pinnedParticipantId)
    : videoParticipantEntries;
  const localParticipantIdentity = localParticipant?.identity;
  const shouldFloatSelfView = floatingSelfView && pinnedParticipantId !== localParticipantIdentity;
  const galleryDisplayVideoParticipantEntries = galleryVideoParticipantEntries.filter((entry) => !(shouldFloatSelfView && entry.isLocal));
  const layoutEntries = videoParticipantEntries.map((entry) => ({
    ...entry,
    name: getParticipantDisplayName(entry.participant, entry.isLocal ? 'You' : 'Participant'),
    isSpeaking: Boolean(entry.participant?.isSpeaking || entry.identity === activeSpeakerIdentity),
  }));

  useEffect(() => {
    if (pinnedParticipantId && !participantIds.includes(pinnedParticipantId)) {
      setPinnedParticipantId(null);
    }
  }, [participantIds, pinnedParticipantId]);


  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={styles.headerCopy}>
          <Text style={[typography.title, { color: colors.textPrimary }]}>{directCallId ? (callType === 'video' ? 'Private video call' : 'Private audio call') : (conversationName || 'Group call')}</Text>
          <Text style={[typography.small, { color: colors.textSecondary }]}>{directCallId ? status : `${status} · ${participantIds.length || 1}${moderationState?.capacity ? `/${moderationState.capacity}` : ''} connected`}</Text>
        </View>
        <TouchableOpacity
          onPress={minimizeCall}
          disabled={!connection}
          accessibilityRole="button"
          accessibilityLabel="Minimize call"
          style={[styles.minimizeButton, { backgroundColor: colors.surface, borderColor: colors.border }, !connection && { opacity: 0.4 }]}
        >
          <Ionicons name="chevron-down" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {!directCallId && isVideoMode ? (
        <View style={styles.rosterStrip} accessibilityLabel={`Call participants, ${participantIds.length} connected`}>
          <Text style={[typography.caption, styles.rosterEyebrow, { color: colors.textSecondary }]}>IN THE ROOM</Text>
          <View style={styles.rosterChips}>
            {participantIds.map((identity) => {
              const participant = identity === roomRef.current?.localParticipant?.identity
                ? roomRef.current?.localParticipant
                : roomRef.current?.remoteParticipants?.get(identity);
              return (
                <View key={identity} style={[styles.rosterChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={[styles.rosterPresence, { backgroundColor: colors.online }]} />
                  <Text style={[typography.small, styles.rosterName, { color: colors.textPrimary }]} numberOfLines={1}>
                    {getParticipantDisplayName(participant, identity === roomRef.current?.localParticipant?.identity ? 'You' : 'Participant')}
                  </Text>
                  <Ionicons
                    name={participant?.isMicrophoneEnabled === false ? 'mic-off-outline' : 'mic-outline'}
                    size={13}
                    color={participant?.isMicrophoneEnabled === false ? colors.warning || colors.gold : colors.textSecondary}
                    accessibilityLabel={participant?.isMicrophoneEnabled === false ? 'Microphone muted' : 'Microphone on'}
                  />
                  {isVideoMode ? (
                  <Ionicons
                    name={participant?.isCameraEnabled ? 'videocam-outline' : 'videocam-off-outline'}
                    size={13}
                    color={participant?.isCameraEnabled ? colors.primary : colors.textSecondary}
                    accessibilityLabel={participant?.isCameraEnabled ? 'Camera on' : 'Camera off'}
                  />
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {errorText ? <Text style={[typography.small, styles.error, { color: colors.danger }]}>{errorText}</Text> : null}

      {isVideoMode && !directCallId ? (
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
          screenShareUnavailable={Boolean(activeScreenShareTrack && !screenSharing)}
          onToggleScreenShare={toggleScreenShare}
        />
      ) : null}

      {isVideoMode && !directCallId ? (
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
        <View style={[styles.screenShareStage, { borderColor: colors.accent || colors.primary, backgroundColor: colors.surface }]}>
          <MediaTile
            track={activeScreenShareTrack.track}
            name={activeScreenShareTrack.isLocal ? 'You are sharing your screen' : `${getParticipantDisplayName(activeScreenShareTrack.participant)} is sharing`}
            local={activeScreenShareTrack.isLocal}
            colors={colors}
            tileWidth="100%"
            compact={compactViewport}
            screenShare
          />
          <View style={styles.screenShareCaption}><Ionicons name="desktop-outline" size={14} color={colors.onPrimary} /><Text style={[typography.small, { color: colors.onPrimary, fontWeight: '800' }]}>LIVE SCREEN · {activeScreenShareTrack.isLocal ? 'YOU ARE SHARING' : getParticipantDisplayName(activeScreenShareTrack.participant)}</Text></View>
        </View>
      ) : null}

      {(isVideoMode || localCameraTrack || remoteVideoTracksView.length > 0) ? (
        <>
          <View style={{ flex: 1, width: '100%', position: 'relative' }}>
          {(directCallId || videoLayout === 'gallery') && pinnedVideoParticipant ? (
            <TouchableOpacity
              onPress={() => setPinnedParticipantId(null)}
              accessibilityRole="button"
              accessibilityLabel={`Unpin ${getParticipantDisplayName(pinnedVideoParticipant.participant, pinnedVideoParticipant.isLocal ? 'You' : 'Participant')}`}
              style={[styles.pinnedVideoTile, compactViewport && styles.compactPinnedVideoTile, { backgroundColor: colors.surface, borderColor: colors.primary }]}
            >
              {pinnedVideoParticipant.track ? (
                <MediaTile
                  track={pinnedVideoParticipant.track}
                  name={getParticipantDisplayName(pinnedVideoParticipant.participant, pinnedVideoParticipant.isLocal ? 'You' : 'Participant')}
                  local={pinnedVideoParticipant.isLocal}
                  colors={colors}
                  tileWidth="100%"
                  compact={compactViewport}
                />
              ) : (
                <View style={[styles.placeholderTile, { width: '100%', maxHeight: 420, backgroundColor: colors.surface, borderColor: colors.primary }]}>
                  <Avatar name={getParticipantDisplayName(pinnedVideoParticipant.participant, pinnedVideoParticipant.isLocal ? 'You' : 'Participant')} color={colors.primary} size={76} />
                  <Text style={[typography.small, { color: colors.textSecondary }]}>
                    {pinnedVideoParticipant.cameraOff ? 'Camera is off' : 'Connecting video…'}
                  </Text>
                </View>
              )}
              <View style={styles.pinLabel}><Text style={styles.pinLabelText}>PINNED · TAP TO UNPIN</Text></View>
            </TouchableOpacity>
          ) : null}
          {(directCallId || videoLayout === 'gallery') ? (
          <ScrollView contentContainerStyle={styles.videoGrid}>
            {galleryDisplayVideoParticipantEntries.map((entry) => (
              <TouchableOpacity
                key={entry.identity}
                onPress={() => setPinnedParticipantId(entry.identity)}
                accessibilityRole="button"
                accessibilityLabel={`Pin ${getParticipantDisplayName(entry.participant, entry.isLocal ? 'You' : 'Participant')} video`}
              >
                {entry.track ? (
                  <MediaTile
                    track={entry.track}
                    name={getParticipantDisplayName(entry.participant, entry.isLocal ? 'You' : 'Participant')}
                    local={entry.isLocal}
                    colors={colors}
                    tileWidth={videoTileWidth}
                    compact={compactViewport}
                  />
                ) : (
                  <View style={[styles.placeholderTile, compactViewport && styles.compactPlaceholderTile, { width: videoTileWidth, backgroundColor: colors.surface, borderColor: colors.border }]}>
                    <Avatar name={getParticipantDisplayName(entry.participant, entry.isLocal ? 'You' : 'Participant')} color={colors.primary} size={68} />
                    <Ionicons name="videocam-off" size={20} color={colors.textSecondary} />
                    <Text style={[typography.small, { color: colors.textSecondary }]}>
                      {entry.cameraOff ? (entry.isLocal ? 'Your camera is off' : `${entry.participant?.name || 'Participant'} camera is off`) : 'Connecting video…'}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            ))}
            {galleryDisplayVideoParticipantEntries.length <= 1 && !pinnedVideoParticipant ? (
              <View style={[styles.placeholderTile, { width: videoTileWidth, backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Ionicons name="people" size={28} color={colors.textSecondary} />
                <Text style={[typography.small, { color: colors.textSecondary }]}>Waiting for other participants…</Text>
              </View>
            ) : null}
          </ScrollView>
          ) : null}
          {!directCallId ? <GroupVideoLayoutSurface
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
          {directCallId ? <Text style={[typography.caption, styles.privateCallEyebrow, { color: colors.accent || colors.primary }]}>PRIVATE AUDIO CALL</Text> : (
            <>
              <View style={styles.groupAudioAura} pointerEvents="none">
                <View style={[styles.groupAudioAuraOuter, { borderColor: hexToRgba(colors.primary, 0.14), backgroundColor: hexToRgba(colors.primary, 0.025) }]} />
                <View style={[styles.groupAudioAuraInner, { borderColor: hexToRgba(colors.accent || colors.primary, 0.22) }]} />
              </View>
              <View style={styles.groupAudioEyebrow}>
                <View style={[styles.groupAudioLiveDot, { backgroundColor: status === 'Connected' ? colors.online : status.startsWith('Reconnecting') ? colors.warning || colors.gold : colors.textSecondary }]} />
                <Text style={[styles.groupAudioEyebrowText, { color: colors.accent || colors.primary }]}>CROWN AURORA · GROUP AUDIO</Text>
              </View>
            </>
          )}
          <View style={directCallId ? [styles.privateAvatarStage, compactCallViewport && styles.privateAvatarStageCompact] : null}>
            {directCallId ? <View style={[styles.privateAvatarAuraOuter, compactCallViewport && styles.privateAvatarAuraOuterCompact, { borderColor: hexToRgba(colors.primary, 0.14), backgroundColor: hexToRgba(colors.primary, 0.035) }]} /> : null}
            {directCallId ? <View style={[styles.privateAvatarAuraInner, compactCallViewport && styles.privateAvatarAuraInnerCompact, { borderColor: hexToRgba(colors.accent || colors.primary, 0.24) }]} /> : null}
            <View style={[styles.speakerAvatarRing, directCallId && styles.privateSpeakerAvatarRing, { backgroundColor: hexToRgba(colors.primary, activeSpeaker ? 0.16 : 0.07), borderColor: activeSpeaker ? colors.primary : colors.border }]}>
              {featuredSpeaker ? <Avatar name={getParticipantDisplayName(featuredSpeaker, directCallId ? 'Contact' : 'Participant')} color={colors.primary} size={directCallId ? (compactCallViewport ? 76 : 92) : 104} /> : <Ionicons name="people" size={42} color={colors.textSecondary} />}
            </View>
          </View>
          <Text numberOfLines={2} style={[typography.title, styles.featuredSpeakerName, { color: colors.textPrimary }]}>{featuredSpeaker ? getParticipantDisplayName(featuredSpeaker, directCallId ? 'Contact' : 'Participant') : (directCallId ? 'Private call' : 'Voice conference')}</Text>
          {!directCallId ? (
            <Text style={[typography.caption, styles.groupAudioCount, { color: colors.textSecondary }]}>
              {participantIds.length || 1} of {moderationState?.capacity || 16} in this room
            </Text>
          ) : null}
          <View accessibilityLiveRegion="polite" style={[styles.speakerStatus, directCallId && styles.privateSpeakerStatus, { backgroundColor: hexToRgba(activeSpeaker ? colors.primary : colors.surfaceAlt, 0.16), borderColor: activeSpeaker ? hexToRgba(colors.primary, 0.45) : colors.border }]}>
            <Ionicons name={activeSpeaker ? 'volume-high' : 'headset-outline'} size={14} color={activeSpeaker ? colors.primary : colors.textSecondary} />
            <Text style={[typography.small, { color: activeSpeaker ? colors.primary : colors.textSecondary }]}>{activeSpeaker ? (activeSpeaker.isLocal ? 'You are speaking' : 'Speaking now') : (directCallId ? (status === 'Connected' ? 'Connected' : status) : 'The room is listening')}</Text>
          </View>
          <Text style={[typography.small, { color: colors.textSecondary }]}>{directCallId ? 'One-to-one call' : `${participantIds.length || 1}${moderationState?.capacity ? ` of ${moderationState.capacity}` : ''} participants connected`}</Text>
          {!directCallId ? (
            <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', maxWidth: 340 }]}>
              {localCanSpeak ? 'Everyone can hear you while your microphone is on. Raising a hand does not change your microphone.' : localSpeakingPermission === false ? 'You are in listener mode. You can hear the room, but your microphone is currently disabled by the room host.' : 'Checking room permissions before enabling your microphone.'}
            </Text>
          ) : null}
          {!directCallId ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.participantConstellation}>
              {videoParticipantEntries.map((entry) => {
                const participant = entry.participant;
                const roomParticipant = moderationState?.participants?.find((item) => item.user_id === entry.identity);
                const role = roomParticipant?.role;
                const isRaised = Boolean(roomParticipant?.hand_raised_at);
                const isHost = role === 'host';
                const isModerator = role === 'moderator';
                const name = getParticipantDisplayName(participant, entry.isLocal ? 'You' : 'Participant');
                return (
                  <TouchableOpacity
                    key={entry.identity}
                    disabled={!moderationState}
                    onPress={() => setModerationSheetVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel={`${name}${isHost ? ', host' : isModerator ? ', moderator' : ''}${isRaised ? ', hand raised' : ''}${participant?.isSpeaking ? ', speaking' : ''}`}
                    style={[
                      styles.participantConstellationCard,
                      { backgroundColor: participant?.isSpeaking ? hexToRgba(colors.primary, 0.13) : hexToRgba(colors.surface, 0.82), borderColor: participant?.isSpeaking ? colors.primary : colors.border },
                    ]}
                  >
                    <View style={styles.participantConstellationAvatar}>
                      <Avatar name={name} color={colors.primary} size={46} />
                      {participant?.isSpeaking ? <View style={[styles.participantSpeakingDot, { backgroundColor: colors.online, borderColor: colors.background }]} /> : null}
                    </View>
                    <Text numberOfLines={1} style={[typography.small, styles.participantConstellationName, { color: colors.textPrimary }]}>{name}{entry.isLocal ? ' · You' : ''}</Text>
                    <View style={styles.participantConstellationMeta}>
                      {roomParticipant ? (
                        <Text style={[styles.participantConstellationRole, { color: isHost ? colors.gold || colors.warning : isModerator ? colors.accent || colors.primary : colors.textSecondary }]}>
                          {isHost ? 'HOST' : isModerator ? 'MOD' : 'MEMBER'}
                        </Text>
                      ) : null}
                      {isRaised ? <Ionicons name="hand-left" size={14} color={colors.accent || colors.primary} /> : null}
                      <Ionicons name={participant?.isMicrophoneEnabled === false ? 'mic-off-outline' : 'mic-outline'} size={14} color={participant?.isMicrophoneEnabled === false ? colors.warning || colors.gold : colors.textSecondary} />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          ) : null}
        </View>
      )}

      <View ref={remoteAudioRef} style={styles.hiddenAudio} />
      {audioBlocked ? (
        <TouchableOpacity onPress={enableAudio} accessibilityRole="button" accessibilityLabel="Enable call audio" style={[styles.audioUnlock, { backgroundColor: colors.primary }]}>
          <Ionicons name="volume-high" size={17} color={colors.onPrimary} />
          <Text style={[typography.small, { color: colors.onPrimary, fontWeight: '800' }]}>Tap to hear participants</Text>
        </TouchableOpacity>
      ) : null}

      <View style={[styles.controls, { backgroundColor: hexToRgba(colors.surface, 0.86), borderColor: colors.border }]}>
        <TouchableOpacity onPress={toggleMute} disabled={!localCanSpeak} accessibilityRole="button" accessibilityLabel={!localCanSpeak ? (localSpeakingPermission === false ? 'Microphone disabled by host' : 'Checking microphone permission') : muted ? 'Unmute microphone' : 'Mute microphone'} style={[styles.control, { backgroundColor: muted ? colors.primary : colors.surface, borderColor: colors.border }, !localCanSpeak && { opacity: 0.45 }]}>
          <Ionicons name={muted ? 'mic-off' : 'mic'} size={21} color={muted ? colors.onPrimary : colors.textPrimary} />
          <Text style={[typography.small, { color: muted ? colors.onPrimary : colors.textPrimary }]}>{muted ? 'Unmute' : 'Mute'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={toggleCamera} disabled={!localCanSpeak} accessibilityRole="button" accessibilityLabel={!localCanSpeak ? 'Camera unavailable while microphone publishing is restricted' : cameraOff ? 'Turn camera on' : 'Turn camera off'} style={[styles.control, { backgroundColor: isVideo && cameraOff ? colors.primary : colors.surface, borderColor: colors.border }, !localCanSpeak && { opacity: 0.45 }]}>
            <Ionicons name={cameraOff ? 'videocam-off' : 'videocam'} size={21} color={isVideo && cameraOff ? colors.onPrimary : colors.textPrimary} />
            <Text style={[typography.small, { color: isVideo && cameraOff ? colors.onPrimary : colors.textPrimary }]}>{cameraOff ? 'Switch to video' : 'Switch to audio'}</Text>
        </TouchableOpacity>
        {isVideo && !cameraOff ? (
          <TouchableOpacity onPress={switchCamera} disabled={!localCanSpeak} accessibilityRole="button" accessibilityLabel={cameraFacingMode === 'user' ? 'Switch to rear camera' : 'Switch to front camera'} style={[styles.control, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="camera-reverse" size={21} color={colors.textPrimary} />
            <Text style={[typography.small, { color: colors.textPrimary }]}>Flip camera</Text>
          </TouchableOpacity>
        ) : null}
        {!directCallId && moderationState ? (
          <>
            <TouchableOpacity
              onPress={toggleHandRaised}
              disabled={moderationBusy}
              accessibilityRole="button"
              accessibilityLabel={moderationState.participants?.find((entry) => entry.user_id === roomRef.current?.localParticipant?.identity)?.hand_raised_at ? 'Lower hand' : 'Raise hand'}
              accessibilityState={{ selected: Boolean(moderationState.participants?.find((entry) => entry.user_id === roomRef.current?.localParticipant?.identity)?.hand_raised_at), disabled: moderationBusy }}
              style={[styles.control, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name={moderationState.participants?.find((entry) => entry.user_id === roomRef.current?.localParticipant?.identity)?.hand_raised_at ? 'hand-left' : 'hand-left-outline'} size={21} color={colors.textPrimary} />
              <Text style={[typography.small, { color: colors.textPrimary }]}>{moderationState.participants?.find((entry) => entry.user_id === roomRef.current?.localParticipant?.identity)?.hand_raised_at ? 'Lower hand' : 'Raise hand'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setModerationSheetVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Open participants and host tools"
              style={[styles.control, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="people-outline" size={21} color={colors.textPrimary} />
              <Text style={[typography.small, { color: colors.textPrimary }]}>Participants</Text>
            </TouchableOpacity>
          </>
        ) : null}
        {canInviteNow ? (
          <TouchableOpacity onPress={() => setInvitePickerVisible(true)} accessibilityRole="button" accessibilityLabel="Add people to call" style={[styles.control, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="person-add" size={21} color={colors.textPrimary} />
            <Text style={[typography.small, { color: colors.textPrimary }]}>Add people</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={requestEndCall} accessibilityRole="button" accessibilityLabel={canEnd ? 'End call' : 'Leave call'} style={[styles.control, { backgroundColor: colors.danger, borderColor: colors.danger }]}>
          <Ionicons name="call" size={21} color={colors.onDanger} style={{ transform: [{ rotate: '135deg' }] }} />
          <Text style={[typography.small, { color: colors.onDanger }]}>{canEnd ? 'End call' : 'Leave'}</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={moderationSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModerationSheetVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            onPress={() => setModerationSheetVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close participants"
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border, maxHeight: '82%', width: '92%', maxWidth: 560 }]}>
            <View style={styles.modalHeading}>
              <View>
                <Text style={[typography.title, { color: colors.textPrimary }]}>Participants</Text>
                <Text style={[typography.small, { color: colors.textSecondary, marginTop: 4 }]}>
                  {moderationState?.participants?.length || 0}{moderationState?.capacity ? ` of ${moderationState.capacity}` : ''} connected · {moderationState?.participants?.filter((entry) => entry.hand_raised_at).length || 0} hands raised
                </Text>
              </View>
              <TouchableOpacity onPress={() => setModerationSheetVisible(false)} accessibilityRole="button" accessibilityLabel="Close participants" style={styles.modalClose}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flexGrow: 0, maxHeight: 430 }}>
              {(moderationState?.participants || []).map((item) => {
                const participant = item.user_id === roomRef.current?.localParticipant?.identity
                  ? roomRef.current?.localParticipant
                  : roomRef.current?.remoteParticipants?.get(item.user_id);
                const isLocal = item.user_id === roomRef.current?.localParticipant?.identity;
                const displayName = getParticipantDisplayName(participant, isLocal ? 'You' : 'Participant');
                const isHost = item.role === 'host';
                const isModerator = item.role === 'moderator';
                return (
                  <View key={item.user_id} style={[styles.modalParticipantRow, { borderBottomColor: colors.border }]}>
                    <Avatar name={displayName} color={colors.primary} size={38} />
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <Text numberOfLines={1} style={[typography.bodyStrong, { color: colors.textPrimary }]}>{displayName}{isLocal ? ' · You' : ''}</Text>
                      <Text style={[typography.small, { color: item.hand_raised_at ? colors.accent || colors.primary : colors.textSecondary }]}>
                        {isHost ? 'Host' : isModerator ? 'Moderator' : 'Member'}{item.can_speak === false ? ' · Listener' : ' · Speaker access'}{item.hand_raised_at ? ' · Hand raised' : ''}
                      </Text>
                    </View>
                    {moderationState.viewerRole === 'host' && !isLocal && !isHost ? (
                      <TouchableOpacity
                        disabled={moderationBusy}
                        onPress={() => updateModeratorRole(item.user_id, !isModerator)}
                        accessibilityRole="button"
                        accessibilityLabel={isModerator ? `Remove moderator role from ${displayName}` : `Make ${displayName} a moderator`}
                        style={styles.modalClose}
                      >
                        <Ionicons name={isModerator ? 'shield-checkmark' : 'shield-outline'} size={19} color={colors.accent || colors.primary} />
                      </TouchableOpacity>
                    ) : null}
                    {moderationState.viewerRole === 'host' && !isLocal && !isHost ? (
                      <TouchableOpacity
                        disabled={moderationBusy}
                        onPress={() => { setModerationSheetVisible(false); setHostTransferTargetId(item.user_id); }}
                        accessibilityRole="button"
                        accessibilityLabel={`Transfer host to ${displayName}`}
                        style={styles.modalClose}
                      >
                        <Ionicons name="swap-horizontal" size={20} color={colors.accent || colors.primary} />
                      </TouchableOpacity>
                    ) : null}
                    {['host','moderator'].includes(moderationState.viewerRole) && !isLocal && item.role !== 'host' && (moderationState.viewerRole === 'host' || item.role === 'member') ? (
                      <>
                        <TouchableOpacity
                          disabled={moderationBusy}
                          onPress={() => muteParticipant(item.user_id)}
                          accessibilityRole="button"
                          accessibilityLabel={item.can_speak === false ? `Retry mute for ${displayName}` : `Mute ${displayName} in the room`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="mic-off-outline" size={19} color={colors.warning || colors.gold} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={moderationBusy || item.can_speak === true}
                          onPress={() => updateParticipantSpeakingPermission(item.user_id, true)}
                          accessibilityRole="button"
                          accessibilityLabel={`Allow ${displayName} to choose to speak`}
                          accessibilityState={{ selected: item.can_speak === true, disabled: moderationBusy || item.can_speak === true }}
                          style={styles.modalClose}
                        >
                          <Ionicons name="mic-outline" size={19} color={item.can_speak === false ? colors.accent || colors.primary : colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={moderationBusy}
                          onPress={() => removeParticipant(item.user_id, displayName)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${displayName} from the room`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="person-remove-outline" size={19} color={colors.danger || colors.warning} />
                        </TouchableOpacity>
                      </>
                    ) : null}
                    {['host','moderator'].includes(moderationState.viewerRole) && !isLocal && item.role !== 'host' && (moderationState.viewerRole === 'host' || item.role === 'member') ? (
                      <>
                        <TouchableOpacity
                          disabled={moderationBusy}
                          onPress={() => muteParticipant(item.user_id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Mute ${displayName} in the room`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="mic-off-outline" size={19} color={colors.warning || colors.gold} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={moderationBusy || item.can_speak === true}
                          onPress={() => updateParticipantSpeakingPermission(item.user_id, true)}
                          accessibilityRole="button"
                          accessibilityLabel={`Allow ${displayName} to choose to speak`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="mic-outline" size={19} color={item.can_speak === false ? colors.accent || colors.primary : colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={moderationBusy}
                          onPress={() => removeParticipant(item.user_id, displayName)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${displayName} from the room`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="person-remove-outline" size={19} color={colors.danger || colors.warning} />
                        </TouchableOpacity>
                      </>
                    ) : null}
                    {['host','moderator'].includes(moderationState.viewerRole) && !isLocal && item.role !== 'host' && (moderationState.viewerRole === 'host' || item.role === 'member') ? (
                      <>
                        <TouchableOpacity
                          disabled={moderationBusy || item.can_speak === false}
                          onPress={() => muteParticipant(item.user_id)}
                          accessibilityRole="button"
                          accessibilityLabel={`Mute ${displayName} in the room`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="mic-off-outline" size={19} color={colors.warning || colors.gold} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={moderationBusy || item.can_speak === true}
                          onPress={() => updateParticipantSpeakingPermission(item.user_id, true)}
                          accessibilityRole="button"
                          accessibilityLabel={`Allow ${displayName} to choose to speak`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="mic-outline" size={19} color={item.can_speak === false ? colors.accent || colors.primary : colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={moderationBusy}
                          onPress={() => removeParticipant(item.user_id, displayName)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${displayName} from the room`}
                          style={styles.modalClose}
                        >
                          <Ionicons name="person-remove-outline" size={19} color={colors.danger || colors.warning} />
                        </TouchableOpacity>
                      </>
                    ) : null}
                    {['host','moderator'].includes(moderationState.viewerRole) && !isLocal && item.hand_raised_at && (moderationState.viewerRole === 'host' || item.role === 'member') ? (
                      <TouchableOpacity
                        disabled={moderationBusy}
                        onPress={() => dismissRaisedHand(item.user_id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Dismiss hand raised by ${displayName}`}
                        style={styles.modalClose}
                      >
                        <Ionicons name="hand-left" size={19} color={colors.warning || colors.gold} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
            {(moderationState.pendingRemovalParticipants || []).map((item) => (
              <View key={item.user_id} style={[styles.modalParticipantRow, { borderBottomColor: colors.border }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Removal disconnect pending</Text>
                  <Text style={[typography.small, { color: colors.textSecondary }]}>Room access is revoked. Retry the LiveKit disconnect.</Text>
                </View>
                <TouchableOpacity disabled={moderationBusy} onPress={() => retryParticipantRemoval(item.user_id)}
                  accessibilityRole="button" accessibilityLabel="Retry participant disconnect" style={styles.modalClose}>
                  <Ionicons name="refresh" size={19} color={colors.accent || colors.primary} />
                </TouchableOpacity>
              </View>
            ))}
            <TouchableOpacity onPress={() => setModerationSheetVisible(false)} style={styles.modalDone} accessibilityRole="button" accessibilityLabel="Close participants list">
              <Text style={[typography.bodyStrong, { color: colors.textSecondary }]}>Done</Text>
            </TouchableOpacity>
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
  safe: { flex: 1, minHeight: '100%' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(4,7,18,0.68)', justifyContent: 'flex-end', alignItems: 'center', padding: 14 },
  modalCard: { width: '100%', borderWidth: 1, borderRadius: 22, padding: 18, gap: 12, shadowColor: '#000000', shadowOpacity: 0.28, shadowRadius: 24, elevation: 14 },
  modalHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 10 },
  modalClose: { width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(128,140,170,0.25)', alignItems: 'center', justifyContent: 'center' },
  modalParticipantRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  modalDone: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128,140,170,0.25)' },
  header: { minHeight: 68, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  headerCopy: { flex: 1, gap: 4 },
  minimizeButton: { width: 48, height: 48, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  error: { paddingHorizontal: 18, paddingTop: 10 },
  participantConstellation: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  participantConstellationCard: { width: 116, minHeight: 126, borderWidth: 1, borderRadius: 18, padding: 10, alignItems: 'center', justifyContent: 'center', gap: 6 },
  participantConstellationAvatar: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
  participantSpeakingDot: { position: 'absolute', right: 0, bottom: 1, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  participantConstellationName: { maxWidth: 96, fontWeight: '700', textAlign: 'center' },
  participantConstellationMeta: { minHeight: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  participantConstellationRole: { fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  rosterStrip: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8, gap: 7, width: '100%', maxWidth: 760, alignSelf: 'center' },
  rosterEyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 1.2 },
  rosterChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7 },
  rosterChip: { maxWidth: '48%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  rosterPresence: { width: 6, height: 6, borderRadius: 3 },
  rosterName: { maxWidth: 150, fontSize: 11, fontWeight: '700' },
  videoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 14, justifyContent: 'center' },
  pinnedVideoTile: { width: '100%', maxWidth: 760, minHeight: 260, maxHeight: 440, alignSelf: 'center', borderWidth: 2, borderRadius: 20, overflow: 'hidden', marginHorizontal: 14, marginTop: 10 },
  compactPinnedVideoTile: { minHeight: 176, maxHeight: 280 },
  pinLabel: { position: 'absolute', left: 10, top: 10, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: 'rgba(8,11,24,0.78)' },
  pinLabelText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  videoTile: { width: '47%', minWidth: 145, aspectRatio: 9 / 16, maxHeight: 330, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  screenShareStage: { width: '100%', maxWidth: 1120, height: 250, maxHeight: 420, alignSelf: 'center', borderWidth: 1, borderRadius: 18, overflow: 'hidden', marginHorizontal: 12, marginVertical: 6 },
  screenShareVideoTile: { width: '100%', minWidth: 0, aspectRatio: 16 / 9, maxHeight: 400, borderRadius: 16 },
  screenShareCaption: { position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: 'rgba(7,10,24,0.82)' },
  compactVideoTile: { maxHeight: 250 },
  compactPlaceholderTile: { maxHeight: 250 },
  videoElement: { flex: 1, width: '100%', minHeight: 180 },
  videoName: { position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  videoNameText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  placeholderTile: { width: '47%', minWidth: 145, aspectRatio: 9 / 16, maxHeight: 330, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 9 },
  audioStage: { flex: 1, minHeight: 260, alignItems: 'center', justifyContent: 'center', gap: 12 },
  privateCallEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 2, marginBottom: 2 },
  privateAvatarStage: { width: 164, height: 164, alignItems: 'center', justifyContent: 'center' },
  privateAvatarStageCompact: { width: 134, height: 134 },
  privateAvatarAuraOuter: { position: 'absolute', width: 160, height: 160, borderRadius: 82, borderWidth: 1 },
  privateAvatarAuraOuterCompact: { width: 132, height: 132, borderRadius: 68 },
  privateAvatarAuraInner: { position: 'absolute', width: 132, height: 132, borderRadius: 68, borderWidth: 1, borderStyle: 'dashed' },
  privateAvatarAuraInnerCompact: { width: 108, height: 108, borderRadius: 56 },
  privateSpeakerAvatarRing: { width: 124, height: 124, borderRadius: 62, borderWidth: 1 },
  featuredSpeakerName: { maxWidth: '88%', textAlign: 'center' },
  privateSpeakerStatus: { paddingHorizontal: 15, paddingVertical: 9 },
  groupAudioAura: { position: 'absolute', width: 194, height: 194, top: '50%', marginTop: -112, alignItems: 'center', justifyContent: 'center' },
  groupAudioAuraOuter: { position: 'absolute', width: 190, height: 190, borderRadius: 95, borderWidth: 1 },
  groupAudioAuraInner: { position: 'absolute', width: 158, height: 158, borderRadius: 79, borderWidth: 1, borderStyle: 'dashed' },
  groupAudioEyebrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, marginBottom: 18, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(139, 118, 255, 0.22)', backgroundColor: 'rgba(139, 118, 255, 0.07)' },
  groupAudioLiveDot: { width: 7, height: 7, borderRadius: 4, shadowColor: '#36D6A0', shadowOpacity: 0.55, shadowRadius: 7, elevation: 2 },
  groupAudioEyebrowText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  groupAudioCount: { marginTop: 7, fontSize: 11, letterSpacing: 0.3, textAlign: 'center' },
  speakerAvatarRing: { width: 124, height: 124, borderRadius: 62, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  speakerStatus: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  hiddenAudio: { width: 0, height: 0, overflow: 'hidden' },
  audioUnlock: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 13, marginBottom: 8 },
  controls: { width: '100%', maxWidth: 680, alignSelf: 'center', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 9, marginHorizontal: 12, marginBottom: 14, paddingHorizontal: 12, paddingVertical: 14, borderWidth: 1, borderRadius: 28 },
  control: { minWidth: 68, minHeight: 64, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7 },
});
