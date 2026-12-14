import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CommonActions, StackActions } from '@react-navigation/native';
import { AccessibilityInfo, Animated, DeviceEventEmitter, ActivityIndicator, Alert, PanResponder, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { RTCView, mediaDevices, RTCPeerConnection, RTCSessionDescription, RTCIceCandidate, MediaStream } from '@livekit/react-native-webrtc';
import { AudioSession } from '@livekit/react-native';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import Avatar from '../components/Avatar';
import CallInvitePicker from '../components/CallInvitePicker';
import { sendCallSignal, subscribeToCallSession, subscribeToCallSignals, updateCallStatus } from '../services/calls';
import { backendFetch } from '../services/backendClient';
import { endNativeCall, failNativeIncomingConnected, fulfillNativeIncomingConnected, isNativeCallUiAvailable, prepareAudioSessionForCall, reportNativeCallEnded, reportNativeOutgoingConnected, restoreAudioSession, setAudioSessionPortOverride, setNativeMuted, setRTCAudioSessionConfiguration } from '../services/nativeCallSystem';
import { supabase } from '../services/supabaseClient';
import { formatCallDuration, getCallEndStatus, isTerminalCallStatus } from '../utils/callPolicy';
import { getIceNetworkNotice } from '../utils/callNetworkStatus';
import { describePeerConnectionQuality, summarizePeerConnectionQuality } from '../utils/peerConnectionQuality.js';

const FALLBACK_ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export default function CallScreen({ route, navigation }) {
  const { colors, typography, resolvedMode, layout } = useTheme();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const compactCallViewport = viewportHeight < 650 || viewportWidth < 340;
  const activeAvatarSize = compactCallViewport ? 76 : 108;
  const selfViewWidth = Math.min(156, Math.max(104, viewportWidth * 0.29));
  const selfViewHeight = Math.round(selfViewWidth * 1.42);
  const { call: initialCall, callId, conversationId, callType = 'audio', isCaller = false, participantName = 'ZannyChat contact', avatarColor, avatarUrl, nativeCallId = null, nativeRequestId = null } = route.params || {};
  const [activeCallType, setActiveCallType] = useState(initialCall?.call_type || callType);
  const [remoteVideoActive, setRemoteVideoActive] = useState(false);
  const immersiveVideo = activeCallType === 'video' || remoteVideoActive;
  const foreground = immersiveVideo ? '#FFFFFF' : colors.textPrimary;
  const secondaryForeground = immersiveVideo ? '#C4C2D2' : colors.textSecondary;
  const [call, setCall] = useState(initialCall || { id: callId, conversation_id: conversationId, call_type: callType, status: isCaller ? 'ringing' : 'accepted' });
  const [phase, setPhase] = useState(isCaller ? 'Calling…' : 'Connecting…');
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState((initialCall?.call_type || callType) === 'video');
  const [audioOutputLabel, setAudioOutputLabel] = useState((initialCall?.call_type || callType) === 'video' ? 'Speaker' : 'Default audio');
  const [cameraOff, setCameraOff] = useState((initialCall?.call_type || callType) !== 'video');
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [remoteSpeaking, setRemoteSpeaking] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const connectedAtRef = useRef(null);
  const [errorText, setErrorText] = useState('');
  const [networkNotice, setNetworkNotice] = useState('');
  const [cameraNotice, setCameraNotice] = useState('');
  const [qualitySnapshot, setQualitySnapshot] = useState(null);
  const [videoControlsVisible, setVideoControlsVisible] = useState(true);
  const [videoLayout, setVideoLayout] = useState('floating-self');
  const [videoFeedsSwapped, setVideoFeedsSwapped] = useState(false);
  const [screenReaderEnabled, setScreenReaderEnabled] = useState(false);
  const [reduceMotionEnabled, setReduceMotionEnabled] = useState(false);
  const videoControlsTimerRef = useRef(null);
  const videoControlsOpacity = useRef(new Animated.Value(1)).current;
  const selfViewPosition = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const selfViewOffsetRef = useRef({ x: 0, y: 0 });
  const [invitePickerVisible, setInvitePickerVisible] = useState(false);
  const pcRef = useRef(null);
  const cameraSwitchInProgressRef = useRef(false);
  const localRef = useRef(null);
  const remoteRef = useRef(null);
  const remoteDescriptionReady = useRef(false);
  const queuedIce = useRef([]);
  const seenSignals = useRef(new Set());
  const offerStarted = useRef(false);
  const iceRestartInProgress = useRef(false);
  const disconnectTimerRef = useRef(null);
  const activeRef = useRef(true);
  const nativeConnectedRef = useRef(false);
  const nativeEndedRef = useRef(false);
  const releaseCallAudioSessionRef = useRef(async () => {});
  const upgradeNavigatedRef = useRef(false);
  const endingRef = useRef(false);
  const minimizedRef = useRef(false);
  const callIdRef = useRef(initialCall?.id || callId);
  const callRef = useRef(initialCall || { id: callId, conversation_id: conversationId, call_type: callType, status: isCaller ? 'ringing' : 'accepted' });
  const callTypeRef = useRef(initialCall?.call_type || callType);
  const revealVideoControls = useCallback(() => {
    setVideoControlsVisible(true);
    if (videoControlsTimerRef.current) clearTimeout(videoControlsTimerRef.current);
    videoControlsTimerRef.current = null;
    if (immersiveVideo && phase === 'Connected' && !screenReaderEnabled) videoControlsTimerRef.current = setTimeout(() => setVideoControlsVisible(false), 4800);
  }, [immersiveVideo, phase, screenReaderEnabled]);
  const selfViewPanResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 5 || Math.abs(gesture.dy) > 5,
    onPanResponderGrant: () => {
      revealVideoControls();
      selfViewPosition.stopAnimation();
      selfViewPosition.setOffset(selfViewOffsetRef.current);
      selfViewPosition.setValue({ x: 0, y: 0 });
    },
    onPanResponderMove: (_, gesture) => selfViewPosition.setValue({ x: gesture.dx, y: gesture.dy }),
    onPanResponderRelease: (_, gesture) => {
      const maxLeft = -Math.max(0, viewportWidth - selfViewWidth - 32);
      const maxDown = Math.max(0, viewportHeight - selfViewHeight - 250 - 76);
      const next = {
        x: selfViewOffsetRef.current.x + gesture.dx < maxLeft / 2 ? maxLeft : 0,
        y: selfViewOffsetRef.current.y + gesture.dy > maxDown / 2 ? maxDown : 0,
      };
      selfViewOffsetRef.current = next;
      selfViewPosition.setOffset({ x: 0, y: 0 });
      if (reduceMotionEnabled) selfViewPosition.setValue(next);
      else Animated.spring(selfViewPosition, { toValue: next, useNativeDriver: true, stiffness: 220, damping: 24, mass: 0.8 }).start();
    },
    onPanResponderTerminate: () => {
      selfViewPosition.setOffset({ x: 0, y: 0 });
      selfViewPosition.setValue(selfViewOffsetRef.current);
    },
    onPanResponderTerminationRequest: () => false,
  }), [selfViewPosition, viewportWidth, viewportHeight, selfViewWidth, selfViewHeight, reduceMotionEnabled, revealVideoControls]);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled?.().then((enabled) => { if (active) setScreenReaderEnabled(Boolean(enabled)); }).catch(() => {});
    AccessibilityInfo.isReduceMotionEnabled?.().then((enabled) => { if (active) setReduceMotionEnabled(Boolean(enabled)); }).catch(() => {});
    const screenReaderSubscription = AccessibilityInfo.addEventListener?.('screenReaderChanged', setScreenReaderEnabled);
    const reduceMotionSubscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduceMotionEnabled);
    return () => {
      active = false;
      screenReaderSubscription?.remove?.();
      reduceMotionSubscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    const maxLeft = -Math.max(0, viewportWidth - selfViewWidth - 32);
    const maxDown = Math.max(0, viewportHeight - selfViewHeight - 250 - 76);
    const next = { x: Math.max(maxLeft, Math.min(0, selfViewOffsetRef.current.x)), y: Math.max(0, Math.min(maxDown, selfViewOffsetRef.current.y)) };
    selfViewOffsetRef.current = next;
    selfViewPosition.setOffset({ x: 0, y: 0 });
    selfViewPosition.setValue(next);
  }, [selfViewPosition, viewportWidth, viewportHeight, selfViewWidth, selfViewHeight]);

  useEffect(() => {
    const animation = Animated.timing(videoControlsOpacity, { toValue: videoControlsVisible ? 1 : 0, duration: 220, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [videoControlsOpacity, videoControlsVisible]);

  useEffect(() => {
    revealVideoControls();
    return () => {
      if (videoControlsTimerRef.current) clearTimeout(videoControlsTimerRef.current);
      videoControlsTimerRef.current = null;
    };
  }, [revealVideoControls]);

  const navigateToConference = useCallback(async (room, connectionResult = null) => {
    if (!room?.id || upgradeNavigatedRef.current) return;
    upgradeNavigatedRef.current = true;
    endingRef.current = true;
    if (nativeCallId && !nativeEndedRef.current) {
      nativeEndedRef.current = true;
      await reportNativeCallEnded(nativeCallId, 'remoteEnded').catch(() => {});
    }
    await releaseCallAudioSessionRef.current().catch(() => {});
    navigation.replace('GroupCall', {
      roomId: room.id,
      connection: connectionResult,
      conversationId: room.conversation_id || conversationId,
      conversationName: 'Group call',
      callType: room.call_type || callType,
      wasMinimized: minimizedRef.current,
    });
  }, [callType, conversationId, navigation, nativeCallId, participantName]);

  const navigateToDirectLiveKit = useCallback(async (currentCall, connectionResult) => {
    if (!activeRef.current || endingRef.current || !currentCall?.id || !connectionResult?.token || !connectionResult?.livekitUrl || !connectionResult?.roomId || upgradeNavigatedRef.current) return false;
    const { data: latestCall, error: latestCallError } = await supabase.from('call_sessions')
      .select('id,conversation_id,call_type,status,group_room_id')
      .eq('id', currentCall.id).maybeSingle();
    if (!activeRef.current || endingRef.current) return false;
    if (latestCallError || !latestCall) {
      endingRef.current = true;
      if (activeRef.current) setErrorText('Could not verify that this call is still active. Please start a new call.');
      navigation.goBack();
      return false;
    }
    if (latestCall.status !== 'accepted') {
      endingRef.current = true;
      navigation.goBack();
      return false;
    }
    if (latestCall.group_room_id) {
      await navigateToConference({ id: latestCall.group_room_id, conversation_id: latestCall.conversation_id, call_type: latestCall.call_type });
      return true;
    }
    upgradeNavigatedRef.current = true;
    endingRef.current = true;
    await releaseCallAudioSessionRef.current().catch(() => {});
    navigation.replace('GroupCall', {
      directCallId: currentCall.id,
      directCall: { ...currentCall, ...latestCall },
      connection: connectionResult,
      conversationId: latestCall.conversation_id || conversationId,
      conversationName: participantName,
      callType: latestCall.call_type || callType,
      nativeCallId,
      nativeRequestId,
      wasMinimized: minimizedRef.current,
      isCaller,
    });
    return true;
  }, [callType, conversationId, isCaller, navigation, navigateToConference, nativeCallId, nativeRequestId, participantName]);

  const returnFromCall = useCallback(() => {
    const id = callRef.current?.id;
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
  }, [navigation, route.key]);

  const minimizeCall = useCallback(() => {
    const current = callRef.current || call;
    if (!current?.id || minimizedRef.current) return;
    minimizedRef.current = true;
    DeviceEventEmitter.emit('zannychat:call-mini-player', {
      id: current.id,
      routeName: 'Call',
      title: participantName || 'ZannyChat contact',
      callType: activeCallType,
      status: phase,
      avatarColor,
      avatarUrl,
      isGroup: false,
    });
    navigation.push('Main');
  }, [call, navigation, participantName, activeCallType, phase, avatarColor, avatarUrl]);

  const endCall = useCallback(async (reason = 'ended') => {
    if (endingRef.current) return;
    endingRef.current = true;
    let endStatePersisted = false;
    try {
      const current = callRef.current || call;
      if (current?.id && ['ringing', 'accepted'].includes(current.status)) {
        const status = getCallEndStatus({ reason, isCaller, status: current.status });
        try {
          const updated = await updateCallStatus(current.id, status);
          callRef.current = { ...current, ...updated };
          endStatePersisted = true;
        } catch (_) {
          // Re-enable the beforeRemove fallback below if this first write fails.
        }
        if (nativeCallId) endNativeCall(nativeCallId).catch(() => {});
      } else {
        endStatePersisted = true;
      }
    } finally {
      if (!endStatePersisted) endingRef.current = false;
      returnFromCall();
    }
  }, [call, isCaller, navigation, nativeCallId, returnFromCall]);

  useEffect(() => {
    const focus = navigation.addListener('focus', () => {
      if (minimizedRef.current) {
        minimizedRef.current = false;
        DeviceEventEmitter.emit('zannychat:call-mini-player-restored', { id: callRef.current?.id });
      }
    });
    return focus;
  }, [navigation]);

  useEffect(() => {
    if (call?.id) DeviceEventEmitter.emit('zannychat:call-mini-player-status', { id: call.id, status: phase });
  }, [call?.id, phase]);

  useEffect(() => {
    const endRequest = DeviceEventEmitter.addListener('zannychat:call-mini-player-end', ({ id } = {}) => {
      if (id && id === callRef.current?.id && minimizedRef.current) endCall('ended');
    });
    return () => endRequest.remove();
  }, [endCall]);

  useEffect(() => {
    if (!navigation?.addListener) return undefined;
    const unsubscribe = navigation.addListener('beforeRemove', (event) => {
      if (endingRef.current) return;
      const current = callRef.current || call;
      if (!current?.id || isTerminalCallStatus(current.status)) return;
      const status = getCallEndStatus({ reason: 'ended', isCaller, status: current.status });
      event.preventDefault();
      endingRef.current = true;
      updateCallStatus(current.id, status)
        .then((updated) => { callRef.current = { ...current, ...updated }; })
        .catch(() => {})
        .finally(() => {
          if (nativeCallId) endNativeCall(nativeCallId).catch(() => {});
          if (minimizedRef.current) {
            minimizedRef.current = false;
            DeviceEventEmitter.emit('zannychat:call-mini-player-restored', { id: current.id });
          }
          navigation.dispatch(event.data.action);
        });
    });
    return unsubscribe;
  }, [call, isCaller, navigation, nativeCallId]);

  useEffect(() => {
    activeRef.current = true;
    let unsubscribeSignals = () => {};
    let unsubscribeSession = () => {};
    let mountedStream;
    let pc;
    let signalingReady = false;
    let currentStatus = call?.status;
    let maybeStartOffer = async () => {};
    let releaseAudioSession = () => {};
    const releaseCallAudioSession = async () => {
      const release = releaseAudioSession;
      releaseAudioSession = () => {};
      try { await release(); } catch (_) {}
    };
    releaseCallAudioSessionRef.current = releaseCallAudioSession;

    const run = async () => {
      if (Platform.OS === 'web') throw new Error('Calling is currently supported in the native Android/iOS app build, not the web preview.');
      if (!callIdRef.current) throw new Error('Call session is missing. Please start the call again.');
      if (!supabase) throw new Error('Sign in to ZannyChat before starting a call.');
      const { data: liveCall, error: liveCallError } = await supabase.from('call_sessions').select('id,conversation_id,caller_id,callee_id,call_type,status,created_at,accepted_at,ended_at,expires_at,group_room_id').eq('id', callIdRef.current).maybeSingle();
      if (liveCallError) throw liveCallError;
      if (liveCall?.group_room_id) {
        callRef.current = liveCall;
        if (activeRef.current) setCall(liveCall);
        await navigateToConference({ id: liveCall.group_room_id, conversation_id: liveCall.conversation_id, call_type: liveCall.call_type });
        return;
      }
      if (!liveCall || (isCaller ? !['ringing', 'accepted'].includes(liveCall.status) : liveCall.status !== 'accepted')) throw new Error('This call is no longer available. Please start or answer the call again.');
      if (liveCall.status === 'accepted') {
        try {
          const liveKitConnection = await backendFetch(`/calls/${liveCall.id}/livekit-token`, { method: 'POST' });
          if (await navigateToDirectLiveKit(liveCall, liveKitConnection)) return;
          if (!activeRef.current || endingRef.current) return;
        } catch (liveKitError) {
          const { data: latestCall, error: stateError } = await supabase.from('call_sessions').select('id,conversation_id,call_type,status,group_room_id').eq('id', liveCall.id).maybeSingle();
          if (!stateError && (!latestCall || latestCall.status !== 'accepted')) {
            endingRef.current = true;
            returnFromCall();
            return;
          }
          if (!stateError && latestCall.group_room_id) {
            await navigateToConference({ id: latestCall.group_room_id, conversation_id: latestCall.conversation_id, call_type: latestCall.call_type });
            return;
          }
          console.warn('[calls] LiveKit direct transport unavailable; retaining WebRTC fallback:', liveKitError?.message || liveKitError);
        }
      }
      callRef.current = liveCall;
      if (activeRef.current) setCall(liveCall);
      setRTCAudioSessionConfiguration(callTypeRef.current === 'video');
      // Native Telecom prepares audio automatically for OS-managed calls. For
      // in-app fallback calls, prepare the same communication session explicitly.
      if (!nativeCallId && !nativeRequestId) {
        const preparedAudioSession = isNativeCallUiAvailable
          && prepareAudioSessionForCall(callTypeRef.current === 'video');
        if (preparedAudioSession) {
          releaseAudioSession = restoreAudioSession;
        } else {
          await AudioSession.startAudioSession();
          releaseAudioSession = () => AudioSession.stopAudioSession();
          if (callTypeRef.current === 'video' && typeof AudioSession.selectAudioOutput === 'function') {
            await AudioSession.selectAudioOutput('force_speaker').catch(() => {});
          }
        }
      }
      let stream;
      try {
        stream = await mediaDevices.getUserMedia({ audio: true, video: callTypeRef.current === 'video' ? { facingMode: 'user', width: 960, height: 540, frameRate: 24 } : false });
      } catch (mediaError) {
        if (callTypeRef.current !== 'video') throw mediaError;
        // Preserve a usable private audio call when camera acquisition fails.
        stream = await mediaDevices.getUserMedia({ audio: true, video: false });
        if (!activeRef.current) { stream.getTracks().forEach((track) => track.stop()); return; }
        setCameraOff(true);
        setCameraNotice('Camera unavailable. Your audio call can continue; check camera permission or try again.');
        setRTCAudioSessionConfiguration(false);
      }
      mountedStream = stream;
      localRef.current = stream;
      if (activeRef.current) setLocalStream(stream);
      let iceServers = FALLBACK_ICE_SERVERS;
      let networkNoticeMessage = getIceNetworkNotice(null);
      try {
        const config = await backendFetch('/calls/ice-config');
        if (Array.isArray(config?.iceServers) && config.iceServers.length) iceServers = config.iceServers;
        networkNoticeMessage = getIceNetworkNotice(config);
      } catch (_) {
      }
      if (!activeRef.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      setNetworkNotice(networkNoticeMessage);
      pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 4 });
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => {
        let next = event.streams?.[0];
        if (next) remoteRef.current = next;
        else if (event.track) {
          if (!remoteRef.current) remoteRef.current = new MediaStream();
          if (!remoteRef.current.getTracks().some((track) => track.id === event.track.id)) {
            remoteRef.current.addTrack(event.track);
          }
          next = remoteRef.current;
        }
        if (event.track?.kind === 'video') {
          const refreshRemoteVideoState = () => {
            if (!activeRef.current) return;
            const hasLiveVideo = remoteRef.current?.getVideoTracks?.().some((track) => track.readyState === 'live' && !track.muted);
            setRemoteVideoActive(Boolean(hasLiveVideo));
          };
          event.track.onunmute = refreshRemoteVideoState;
          event.track.onmute = refreshRemoteVideoState;
          event.track.onended = refreshRemoteVideoState;
          if (!event.track.muted && activeRef.current) setRemoteVideoActive(true);
        }
        if (next && activeRef.current) setRemoteStream(next);
      };
      pc.onicecandidate = (event) => {
        if (event.candidate && activeRef.current && callRef.current) {
          sendCallSignal({ call: callRef.current, type: 'ice-candidate', payload: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate })
            .catch(() => { if (activeRef.current) setErrorText('Network signaling interrupted. Check your connection.'); });
        }
      };
      pc.onconnectionstatechange = () => {
        if (!activeRef.current) return;
        const state = pc.connectionState;
        if (state === 'connected') {
          connectedAtRef.current = connectedAtRef.current || Date.now();
          setPhase('Connected');
          if (nativeCallId && !nativeConnectedRef.current) {
            nativeConnectedRef.current = true;
            if (isCaller) reportNativeOutgoingConnected(nativeCallId).catch(() => {});
            else if (nativeRequestId) fulfillNativeIncomingConnected(nativeRequestId).catch(() => {});
          }
        }
        else if (state === 'connecting') setPhase('Connecting…');
        else if (state === 'disconnected') setPhase('Reconnecting…');
        else if (state === 'failed') setErrorText('Connection failed. Trying to restore the media route…');
      };
      pc.oniceconnectionstatechange = async () => {
        if (!activeRef.current) return;
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          if (disconnectTimerRef.current) {
            clearTimeout(disconnectTimerRef.current);
            disconnectTimerRef.current = null;
          }
          iceRestartInProgress.current = false;
          setErrorText('');
          return;
        }

        if ((state === 'disconnected' || state === 'failed') && !disconnectTimerRef.current) {
          disconnectTimerRef.current = setTimeout(async () => {
            disconnectTimerRef.current = null;
            if (!activeRef.current || ['connected', 'completed'].includes(pc.iceConnectionState)) return;
            const current = callRef.current;
            if (current?.id && current.status === 'accepted') {
              try {
                const updated = await updateCallStatus(current.id, 'ended');
                callRef.current = { ...current, ...updated };
              } catch (_) {}
            }
            if (activeRef.current) returnFromCall();
          }, 120_000);
        }
        if ((state === 'disconnected' || state === 'failed') && currentStatus === 'accepted' && !iceRestartInProgress.current) {
          iceRestartInProgress.current = true;
          try {
            pc.restartIce?.();
            const restartOffer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(restartOffer);
            await sendCallSignal({ call: callRef.current, type: 'offer', payload: { type: restartOffer.type, sdp: restartOffer.sdp } });
            if (activeRef.current) setPhase('Reconnecting…');
          } catch (_) {
            iceRestartInProgress.current = false;
            if (activeRef.current) setErrorText('Unable to restore the call. Check your network and try again.');
          }
        }
      };

      const processSignal = async (signal) => {
        if (!activeRef.current || !signal?.id || seenSignals.current.has(signal.id)) return;
        seenSignals.current.add(signal.id);
        const expectedRemoteId = isCaller ? callRef.current?.callee_id : callRef.current?.caller_id;
        if (signal.sender_id !== expectedRemoteId) return;
        try {
          if (signal.signal_type === 'offer') {
            if (pc.signalingState !== 'stable') {
              if (isCaller) return;
              await pc.setLocalDescription({ type: 'rollback' });
            }
            remoteDescriptionReady.current = false;
            await pc.setRemoteDescription(new RTCSessionDescription(signal.payload));
            remoteDescriptionReady.current = true;
            for (const candidate of queuedIce.current.splice(0)) await pc.addIceCandidate(new RTCIceCandidate(candidate));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendCallSignal({ call: callRef.current, type: 'answer', payload: { type: answer.type, sdp: answer.sdp } });
            if (activeRef.current) setPhase('Connecting…');
          } else if (signal.signal_type === 'answer' && pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.payload));
            remoteDescriptionReady.current = true;
            for (const candidate of queuedIce.current.splice(0)) await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } else if (signal.signal_type === 'ice-candidate') {
            if (remoteDescriptionReady.current && pc.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(signal.payload));
            else queuedIce.current.push(signal.payload);
          }
        } catch (_) {
          if (activeRef.current) setErrorText('Could not establish a secure media connection. Please try again.');
        }
      };

      maybeStartOffer = async () => {
        if (!isCaller || currentStatus !== 'accepted' || !signalingReady || offerStarted.current || !pc || !activeRef.current || endingRef.current) return;
        offerStarted.current = true;
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendCallSignal({ call: callRef.current, type: 'offer', payload: { type: offer.type, sdp: offer.sdp } });
          if (activeRef.current) setPhase('Calling…');
        } catch (_) {
          offerStarted.current = false;
          if (activeRef.current) setErrorText('Could not start the call. Please try again.');
        }
      };
      unsubscribeSignals = subscribeToCallSignals(callIdRef.current, processSignal, async () => {
        // Subscribe first, then backfill to close the offer/ICE race.
        if (!supabase || !activeRef.current) return;
        const { data } = await supabase.from('call_signals').select('id,call_id,sender_id,recipient_id,signal_type,payload,created_at').eq('call_id', callIdRef.current).order('created_at', { ascending: true }).limit(250);
        for (const signal of data || []) await processSignal(signal);
        signalingReady = true;
        await maybeStartOffer();
      });
      const handleSessionUpdate = (next) => {
        if (!activeRef.current || endingRef.current || !next) return;
        currentStatus = next.status;
        callRef.current = next;
        setCall(next);
        if (next.group_room_id) {
          navigateToConference({ id: next.group_room_id, conversation_id: next.conversation_id, call_type: next.call_type }).catch(() => {});
          return;
        }
        if (next.status === 'accepted') {
          setPhase('Connecting…');
          (async () => {
            try {
              const liveKitConnection = await backendFetch(`/calls/${next.id}/livekit-token`, { method: 'POST' });
              if (await navigateToDirectLiveKit(next, liveKitConnection)) return;
              if (!activeRef.current || endingRef.current) return;
            } catch (liveKitError) {
              const { data: latestCall, error: stateError } = await supabase.from('call_sessions').select('id,conversation_id,call_type,status,group_room_id').eq('id', next.id).maybeSingle();
              if (!stateError && (!latestCall || latestCall.status !== 'accepted' || latestCall.group_room_id)) {
                if (latestCall?.group_room_id) await navigateToConference({ id: latestCall.group_room_id, conversation_id: latestCall.conversation_id, call_type: latestCall.call_type });
                else { endingRef.current = true; returnFromCall(); }
                return;
              }
              console.warn('[calls] LiveKit direct transport unavailable; retaining WebRTC fallback:', liveKitError?.message || liveKitError);
            }
            maybeStartOffer();
          })();
        } else if (isTerminalCallStatus(next.status)) {
          endingRef.current = true;
          setPhase(next.status === 'declined' ? 'Call declined' : next.status === 'missed' ? 'No answer' : 'Call ended');
          if (nativeCallId && !nativeEndedRef.current) {
            nativeEndedRef.current = true;
            reportNativeCallEnded(nativeCallId, 'remoteEnded').catch(() => {});
          }
          setTimeout(() => { if (activeRef.current) returnFromCall(); }, 700);
        }
      };
      unsubscribeSession = subscribeToCallSession(callIdRef.current, handleSessionUpdate, async () => {
        // Backfill after subscribing so a very fast answer cannot be missed.
        if (!supabase || !activeRef.current) return;
        const { data } = await supabase.from('call_sessions').select('id,conversation_id,caller_id,callee_id,call_type,status,created_at,accepted_at,ended_at,expires_at,group_room_id').eq('id', callIdRef.current).maybeSingle();
        if (data) handleSessionUpdate(data);
      });
      if (call?.status === 'accepted') setPhase('Connecting…');
    };

    run().catch(async (error) => {
      await releaseCallAudioSession();
      // If the call was already accepted, a media permission/device/setup error
      // must not strand an accepted session and block future calls for both users.
      const current = callRef.current || call;
      if (current?.id && current.status === 'accepted') {
        if (nativeRequestId) await failNativeIncomingConnected(nativeRequestId).catch(() => {});
        if (nativeCallId) await reportNativeCallEnded(nativeCallId, 'failed').catch(() => {});
        await updateCallStatus(current.id, 'ended').catch(() => {});
      }
      if (activeRef.current) {
        setErrorText(error?.message || 'Could not start the call.');
        setPhase('Unavailable');
      }
    });
    return () => {
      activeRef.current = false;
      if (disconnectTimerRef.current) clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
      unsubscribeSignals();
      unsubscribeSession();
      try { pc?.close(); } catch (_) {}
      try { mountedStream?.getTracks?.().forEach((track) => track.stop()); } catch (_) {}
      pcRef.current = null;
      localRef.current = null;
      remoteRef.current = null;
      releaseCallAudioSession();
    };
  }, []);

  useEffect(() => {
    if (!isCaller || call?.status !== 'ringing' || !call?.id) return undefined;
    const timeout = setTimeout(() => {
      updateCallStatus(call.id, 'missed').catch(() => {});
      if (activeRef.current) setPhase('No answer');
    }, 60000);
    return () => clearTimeout(timeout);
  }, [isCaller, call?.id, call?.status]);

  useEffect(() => {
    if (phase !== 'Connected') return undefined;
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - (connectedAtRef.current || Date.now())) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'Connected') { setQualitySnapshot(null); return undefined; }
    let active = true;
    const sampleConnectionQuality = async () => {
      const peer = pcRef.current;
      if (!peer || typeof peer.getStats !== 'function') return;
      try {
        const report = await peer.getStats();
        if (active) setQualitySnapshot(summarizePeerConnectionQuality(report));
      } catch (_) { if (active) setQualitySnapshot(null); }
    };
    sampleConnectionQuality();
    const interval = setInterval(sampleConnectionQuality, 5000);
    return () => { active = false; clearInterval(interval); };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'Connected') {
      setRemoteSpeaking(false);
      return undefined;
    }
    let active = true;
    const sampleRemoteVoiceActivity = async () => {
      const peer = pcRef.current;
      if (!peer || typeof peer.getStats !== 'function') return;
      try {
        const report = await peer.getStats();
        let level = null;
        const inspect = (stat) => {
          if (stat?.type !== 'inbound-rtp' || (stat.kind || stat.mediaType) !== 'audio') return;
          if (Number.isFinite(stat.audioLevel)) level = Math.max(level || 0, stat.audioLevel);
        };
        if (report && typeof report.forEach === 'function') report.forEach(inspect);
        else if (report && typeof report.values === 'function') {
          for (const stat of report.values()) inspect(stat);
        }
        if (active) setRemoteSpeaking(Number.isFinite(level) && level > 0.025);
      } catch (_) {
        if (active) setRemoteSpeaking(false);
      }
    };
    sampleRemoteVoiceActivity();
    const interval = setInterval(sampleRemoteVoiceActivity, 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [phase]);

  useEffect(() => {
    if (!call?.id || call.status !== 'accepted' || !supabase) return undefined;
    let stopped = false;
    const renew = async () => {
      const { error } = await supabase.rpc('heartbeat_call_session', { p_call_id: call.id });
      if (error && !stopped && /expired|unauthorized|participant/i.test(error.message || '')) {
        setErrorText('This call session expired. Please start a new call.');
        setPhase('Unavailable');
        updateCallStatus(call.id, 'ended').catch(() => {});
      }
    };
    renew();
    const timer = setInterval(renew, 30000);
    return () => { stopped = true; clearInterval(timer); };
  }, [call?.id, call?.status]);

  const toggleMute = () => {
    const next = !muted;
    localRef.current?.getAudioTracks?.().forEach((track) => { track.enabled = !next; });
    if (nativeCallId) setNativeMuted(nativeCallId, next).catch(() => {});
    setMuted(next);
  };
  const toggleSpeaker = async () => {
    const next = !speakerOn;
    try {
      if (isNativeCallUiAvailable) setAudioSessionPortOverride(next);
      else if (typeof AudioSession.selectAudioOutput === 'function') {
        await AudioSession.selectAudioOutput(next ? 'force_speaker' : 'default');
      } else {
        throw new Error('Audio output switching is unavailable on this device.');
      }
      setSpeakerOn(next);
      setAudioOutputLabel(next ? 'Speaker' : 'Default audio');
    } catch (_) {
      Alert.alert('Audio route unavailable', 'ZannyChat could not change the audio output. Check your connected audio devices and try again.');
    }
  };
  useEffect(() => {
    if (!nativeCallId) return undefined;
    const subscription = DeviceEventEmitter.addListener('zannychat:native-call-muted', ({ id, isMuted }) => {
      if (id !== nativeCallId) return;
      localRef.current?.getAudioTracks?.().forEach((track) => { track.enabled = !isMuted; });
      setMuted(Boolean(isMuted));
    });
    return () => subscription.remove();
  }, [nativeCallId]);

  const chooseAudioOutput = async () => {
    try {
      if (Platform.OS === 'ios') {
        await AudioSession.showAudioRoutePicker();
        setAudioOutputLabel('Audio route');
        return;
      }
      const outputs = await AudioSession.getAudioOutputs();
      const labels = {
        speaker: 'Speaker',
        earpiece: 'Phone earpiece',
        bluetooth: 'Bluetooth',
        wired_headset: 'Wired headset',
        headphones: 'Headphones',
        usb: 'USB audio',
      };
      const choices = [...new Set((Array.isArray(outputs) ? outputs : []).filter((output) => typeof output === 'string' && output.length > 0))];
      if (!choices.length) {
        Alert.alert('Audio output', 'No alternate audio output is currently available.');
        return;
      }
      Alert.alert('Audio output', 'Choose where call audio should play.', [
        ...choices.map((output) => ({
          text: labels[output] || output.replace(/[_-]/g, ' '),
          onPress: async () => {
            try {
              await AudioSession.selectAudioOutput(output);
              setSpeakerOn(output === 'speaker');
              setAudioOutputLabel(labels[output] || output.replace(/[_-]/g, ' '));
            } catch (_) {
              Alert.alert('Audio output unavailable', 'The selected audio output could not be activated. Your current route is unchanged.');
            }
          },
        })),
        { text: 'Cancel', style: 'cancel' },
      ]);
    } catch (_) {
      Alert.alert('Audio output unavailable', 'Could not load available audio outputs.');
    }
  };

  const toggleCamera = async () => {
    if (cameraSwitchInProgressRef.current) return;
    const next = !cameraOff;
    const pc = pcRef.current;
    const stream = localRef.current;
    if (!pc || !stream || !activeRef.current) return;
    if (pc.signalingState !== 'stable') {
      setErrorText('The call is already updating. Please try the camera switch again.');
      return;
    }

    cameraSwitchInProgressRef.current = true;
    const previousRemoteDescriptionReady = remoteDescriptionReady.current;
    const previousTrack = stream.getVideoTracks?.()[0] || null;
    let removedTrack = null;
    let addedTrack = null;
    try {
      if (next && previousTrack) {
        removedTrack = previousTrack;
        const sender = pc.getSenders().find((item) => item.track?.id === previousTrack.id);
        if (sender) pc.removeTrack(sender);
        stream.removeTrack(previousTrack);
      } else if (!next && !previousTrack) {
        const cameraStream = await mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: 960, height: 540, frameRate: 24 } });
        addedTrack = cameraStream.getVideoTracks?.()[0];
        if (!addedTrack) throw new Error('No camera track was provided by this device.');
        stream.addTrack(addedTrack);
        pc.addTrack(addedTrack, stream);
      } else if (!next && previousTrack) {
        previousTrack.enabled = true;
      }

      if (pc.signalingState !== 'stable') throw new Error('The call is already updating. Please try the camera switch again.');
      remoteDescriptionReady.current = false;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendCallSignal({ call: callRef.current, type: 'offer', payload: { type: offer.type, sdp: offer.sdp } });

      if (removedTrack) removedTrack.stop();
      setLocalStream(stream);
      setCameraOff(next);
      if (!next) setCameraNotice('');
      setActiveCallType(next ? 'audio' : 'video');
      callTypeRef.current = next ? 'audio' : 'video';
      let audioRouteFailed = false;
      try {
        setRTCAudioSessionConfiguration(!next);
        if (isNativeCallUiAvailable) setAudioSessionPortOverride(!next);
        else if (typeof AudioSession.selectAudioOutput === 'function') {
          await AudioSession.selectAudioOutput(next ? 'default' : 'force_speaker');
        }
      } catch (_) {
        audioRouteFailed = true;
      }
      setSpeakerOn(!next);
      setErrorText(audioRouteFailed
        ? 'Your camera mode changed, but the audio route could not switch automatically. Use the speaker control.'
        : '');
    } catch (error) {
      if (pc.signalingState === 'have-local-offer') {
        await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }
      if (addedTrack) {
        const sender = pc.getSenders().find((item) => item.track?.id === addedTrack.id);
        if (sender) pc.removeTrack(sender);
        stream.removeTrack(addedTrack);
        addedTrack.stop();
      }
      if (removedTrack && removedTrack.readyState !== 'ended') {
        stream.addTrack(removedTrack);
        pc.addTrack(removedTrack, stream);
      }
      remoteDescriptionReady.current = Boolean(pc.remoteDescription) || previousRemoteDescriptionReady;
      setLocalStream(stream);
      setErrorText(error?.message || 'Could not switch call video. Your audio call is still active.');
    } finally {
      cameraSwitchInProgressRef.current = false;
    }
  };
  const switchCamera = async () => {
    if (cameraSwitchInProgressRef.current) return;
    if (cameraOff || !activeRef.current) {
      Alert.alert('Camera unavailable', 'Turn your camera on before switching cameras.');
      return;
    }
    const track = localRef.current?.getVideoTracks?.()[0];
    if (!track || track.readyState === 'ended') {
      Alert.alert('Camera unavailable', 'Your active camera is not ready yet. Please try again.');
      return;
    }
    if (typeof track._switchCamera !== 'function') {
      Alert.alert('Camera switching unavailable', 'This device does not support switching cameras during a call.');
      return;
    }
    cameraSwitchInProgressRef.current = true;
    try {
      track._switchCamera();
    } catch (_) {
      Alert.alert('Could not switch camera', 'Your current camera is still active. Please try again.');
    } finally {
      cameraSwitchInProgressRef.current = false;
    }
  };
  const formatTime = formatCallDuration;
  const videoLayoutNames = { 'floating-self': 'Floating self-view', 'floating-other': 'Full-screen self-view', 'split-horizontal': 'Side-by-side split', 'split-vertical': 'Top-and-bottom split' };
  const cycleVideoLayout = () => setVideoLayout((current) => {
    const layouts = ['floating-self', 'floating-other', 'split-horizontal', 'split-vertical'];
    return layouts[(layouts.indexOf(current) + 1) % layouts.length];
  });
  const qualityGrade = qualitySnapshot?.grade || 'unknown';
  const showConnectionQuality = () => Alert.alert('Connection quality', describePeerConnectionQuality(qualitySnapshot));
  const qualityColor = qualityGrade === 'good' ? '#55D6A5' : qualityGrade === 'fair' ? '#F2C66D' : qualityGrade === 'poor' ? '#FF7D8B' : '#A5A2B4';
  const iconButton = (name, label, onPress, active = false, danger = false) => (
    <TouchableOpacity key={label} onPress={() => { revealVideoControls(); onPress(); }} accessibilityRole="button" accessibilityLabel={label === 'Layout' ? `Video layout: ${videoLayoutNames[videoLayout]}` : label} accessibilityHint={label === 'Layout' ? 'Activate to cycle through floating, full-screen self-view, side-by-side, and top-and-bottom layouts.' : undefined} accessibilityState={{ selected: active }} style={[styles.control, { backgroundColor: danger ? colors.danger : active ? colors.primary : immersiveVideo ? 'rgba(255,255,255,0.13)' : colors.surface, borderWidth: immersiveVideo ? 0 : 1, borderColor: colors.border, shadowColor: active ? colors.primary : '#000000', shadowOpacity: active ? 0.3 : 0.12, shadowRadius: active ? 12 : 6, elevation: active ? 5 : 2 }]}>
      <Ionicons name={name} size={23} color={danger ? colors.onDanger : active ? colors.onPrimary : foreground} />
      <Text style={[typography.small, styles.controlLabel, { color: danger ? colors.onDanger : active ? colors.onPrimary : foreground }]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.safe, { backgroundColor: immersiveVideo ? '#11101A' : colors.background }]}>
      <StatusBar barStyle={!immersiveVideo && resolvedMode === 'light' ? 'dark-content' : 'light-content'} />
      {remoteVideoActive && remoteStream ? <RTCView {...(videoLayout === 'floating-other' ? selfViewPanResponder.panHandlers : {})} streamURL={remoteStream.toURL()} objectFit="cover" style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, width: '100%', height: '100%' }, videoLayout === 'split-horizontal' ? { left: videoFeedsSwapped ? '50%' : 0, top: 0, right: undefined, bottom: undefined, width: '50%', height: '100%' } : videoLayout === 'split-vertical' ? { left: 0, top: videoFeedsSwapped ? '50%' : 0, right: undefined, bottom: undefined, width: '100%', height: '50%' } : videoLayout === 'floating-other' ? { left: 16, top: 76, right: undefined, bottom: undefined, width: selfViewWidth, height: selfViewHeight, borderRadius: 20, overflow: 'hidden', zIndex: 3, transform: selfViewPosition.getTranslateTransform() } : null]} /> : null}
      {immersiveVideo ? <><View pointerEvents="none" style={styles.videoTopScrim} /><View pointerEvents="none" style={styles.videoBottomScrim} /></> : null}
      {immersiveVideo ? <TouchableOpacity activeOpacity={1} onPress={revealVideoControls} accessibilityRole="button" accessibilityLabel="Show video call controls" style={[StyleSheet.absoluteFill, styles.videoStageTapTarget]} /> : null}
      {(activeCallType === 'video' || call?.call_type === 'video') ? (
        <Animated.View
          {...(videoLayout === 'floating-self' ? selfViewPanResponder.panHandlers : {})}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={cameraOff ? 'Your movable video preview, camera off' : 'Your movable video preview'}
          accessibilityHint="Drag to move your video preview. It snaps to a safe screen corner."
          style={[
            styles.localVideoFrame,
            {
              width: videoLayout === 'floating-other' ? '100%' : videoLayout === 'split-horizontal' ? '50%' : videoLayout === 'split-vertical' ? '100%' : selfViewWidth,
              height: videoLayout === 'floating-other' ? '100%' : videoLayout === 'split-horizontal' ? '100%' : videoLayout === 'split-vertical' ? '50%' : selfViewHeight,
              left: videoLayout === 'floating-other' ? 0 : videoLayout === 'split-horizontal' ? (videoFeedsSwapped ? 0 : '50%') : 0,
              top: videoLayout === 'floating-other' ? 0 : videoLayout === 'split-vertical' ? (videoFeedsSwapped ? 0 : '50%') : 0,
              right: videoLayout === 'floating-other' ? 0 : undefined,
              bottom: videoLayout === 'floating-other' ? 0 : undefined,
              borderRadius: videoLayout === 'floating-other' || videoLayout.startsWith('split-') ? 0 : 20,
              zIndex: videoLayout === 'floating-other' ? 0 : 2,
              elevation: videoLayout === 'floating-other' ? 0 : 5,
              borderColor: hexToRgba(colors.textPrimary, 0.22),
              backgroundColor: colors.surface,
              transform: videoLayout === 'floating-other' || videoLayout.startsWith('split-') ? [] : selfViewPosition.getTranslateTransform(),
            },
          ]}
        >
          {localStream && !cameraOff ? (
            <RTCView streamURL={localStream.toURL()} mirror objectFit="cover" style={StyleSheet.absoluteFill} />
          ) : (
            <View style={styles.localVideoPlaceholder}>
              <Avatar name="You" color={colors.primary} size={Math.round(selfViewWidth * 0.34)} />
              <Text style={[typography.small, { color: colors.textSecondary }]}>Camera off</Text>
            </View>
          )}
          <View style={styles.localVideoLabel}>
            <Text style={styles.localVideoLabelText}>You</Text>
          </View>
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents={(!immersiveVideo || videoControlsVisible || phase !== 'Connected') ? 'auto' : 'none'} style={[styles.topBar, { width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', opacity: videoControlsOpacity }]}>
        <TouchableOpacity onPress={minimizeCall} disabled={phase !== 'Connected'} accessibilityRole="button" accessibilityLabel="Minimize call" accessibilityHint="Keep this call active while you return to ZannyChat." accessibilityState={{ disabled: phase !== 'Connected' }} style={styles.topBarAction}><Ionicons name="chevron-down" size={26} color={foreground} /></TouchableOpacity>
        <View style={[styles.encryption, { backgroundColor: immersiveVideo ? 'rgba(255,255,255,0.08)' : hexToRgba(colors.surface, 0.78), borderColor: colors.border, borderWidth: immersiveVideo ? 0 : 1 }]}><Ionicons name="lock-closed" size={12} color={colors.accent} /><Text style={[typography.small, styles.encryptionText, { color: secondaryForeground }]}>{compactCallViewport ? 'Encrypted' : 'Encrypted media transport'}</Text></View>
        <TouchableOpacity onPress={showConnectionQuality} accessibilityRole="button" accessibilityLabel={`Connection quality: ${qualityGrade}`} accessibilityHint="Opens live measured network details." style={styles.qualityAction}><Ionicons name="speedometer-outline" size={19} color={foreground} /><View style={[styles.qualityDot, { backgroundColor: qualityColor }]} /></TouchableOpacity>
        {phase === 'Connected' && call?.status === 'accepted'
          ? <TouchableOpacity onPress={() => setInvitePickerVisible(true)} accessibilityRole="button" accessibilityLabel="Add people to call" style={styles.addPeopleButton}><Ionicons name="person-add" size={21} color={foreground} /></TouchableOpacity>
          : <View style={{ width: 26 }} />}
      </Animated.View>
      <View pointerEvents="box-none" style={[styles.identity, compactCallViewport && styles.identityCompact, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center' }]}>
        {!remoteVideoActive ? (
          <>
            <Text style={[typography.caption, styles.activeEyebrow, compactCallViewport && styles.activeEyebrowCompact, { color: colors.accent || colors.primary }]}>{activeCallType === 'video' ? 'PRIVATE VIDEO CALL' : 'PRIVATE AUDIO CALL'}</Text>
            <View style={[styles.activeAvatarStage, compactCallViewport && styles.activeAvatarStageCompact]}>
              <View style={[styles.activeAvatarAuraOuter, compactCallViewport && styles.activeAvatarAuraOuterCompact, { borderColor: hexToRgba(colors.primary, 0.14), backgroundColor: hexToRgba(colors.primary, 0.035) }]} />
              <View style={[styles.activeAvatarAuraInner, compactCallViewport && styles.activeAvatarAuraInnerCompact, { borderColor: hexToRgba(colors.accent || colors.primary, 0.26) }]} />
              <View style={[styles.activeAvatarFrame, compactCallViewport && styles.activeAvatarFrameCompact, { borderColor: hexToRgba(colors.primary, 0.48), backgroundColor: hexToRgba(colors.surface, 0.82), shadowColor: colors.primary }]}>
                <Avatar name={participantName} color={avatarColor || colors.primary} size={activeAvatarSize} />
              </View>
            </View>
          </>
        ) : null}
        <Text numberOfLines={2} style={[typography.display, styles.name, compactCallViewport && styles.nameCompact, { color: foreground, maxWidth: '100%', paddingHorizontal: 8 }]}>{participantName}</Text>
        <View accessibilityLiveRegion="polite" style={[styles.phasePill, compactCallViewport && styles.phasePillCompact, { backgroundColor: immersiveVideo ? 'rgba(255,255,255,0.10)' : hexToRgba(colors.surface, 0.78), borderColor: immersiveVideo ? 'rgba(255,255,255,0.14)' : colors.border }]}>
          <View style={[styles.phaseDot, { backgroundColor: phase === 'Connected' ? colors.online : phase === 'Unavailable' ? colors.danger : colors.warning || colors.gold }]} />
          <Text style={[typography.bodyStrong, styles.phase, { color: foreground }]}>{phase === 'Connected' ? formatTime(seconds) : phase}</Text>
        </View>
        {remoteSpeaking ? <View accessibilityLiveRegion="polite" style={[styles.voiceActivity, { backgroundColor: hexToRgba(colors.accent || colors.primary, 0.14), borderColor: hexToRgba(colors.accent || colors.primary, 0.38) }]}><Ionicons name="audio-lines" size={14} color={colors.accent || colors.primary} /><Text style={[typography.small, { color: foreground }]}>Speaking now</Text></View> : null}
        {networkNotice ? <Text style={[typography.small, styles.networkNotice, { color: immersiveVideo ? '#F2D28B' : colors.warning }]}>{networkNotice}</Text> : null}
        {cameraNotice ? <Text accessibilityLiveRegion="polite" style={[typography.small, styles.cameraNotice]}>{cameraNotice}</Text> : null}
        {errorText ? <Text style={[typography.small, styles.error, { color: immersiveVideo ? '#FFB8C0' : colors.danger }]}>{errorText}</Text> : null}
        {phase === 'Unavailable' ? <TouchableOpacity onPress={() => Alert.alert('Call unavailable', errorText || 'Please try again.')} accessibilityRole="button" accessibilityLabel="Show call connection details" style={[styles.retry, { backgroundColor: immersiveVideo ? 'rgba(255,255,255,0.12)' : colors.primary, borderRadius: 12 }]}><Text style={[typography.small, styles.retryText, { color: immersiveVideo ? '#FFFFFF' : colors.onPrimary }]}>Call details</Text></TouchableOpacity> : null}
        {phase !== 'Connected' && phase !== 'Unavailable' ? <ActivityIndicator style={{ marginTop: 18 }} color={foreground} /> : null}
      </View>
      <View pointerEvents="box-none" style={[styles.bottom, { width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }]}>
        <Animated.View pointerEvents={(!immersiveVideo || videoControlsVisible || phase !== 'Connected') ? 'auto' : 'none'} style={[styles.controlsRow, { backgroundColor: immersiveVideo ? 'rgba(12,12,22,0.72)' : hexToRgba(colors.surface, 0.82), borderColor: immersiveVideo ? 'rgba(255,255,255,0.12)' : colors.border, opacity: videoControlsOpacity }]}>

          {iconButton(speakerOn ? 'volume-high' : 'volume-low', audioOutputLabel, toggleSpeaker, speakerOn)}
          {iconButton('headset', 'Audio output', chooseAudioOutput)}
          {iconButton(muted ? 'mic-off' : 'mic', muted ? 'Unmute' : 'Mute', toggleMute, muted)}
          {iconButton(cameraOff ? 'videocam-off' : 'videocam', cameraOff ? 'Switch to video' : 'Switch to audio', toggleCamera, cameraOff)}
          {iconButton('grid-outline', 'Layout', cycleVideoLayout, videoLayout !== 'floating-self')}
          {videoLayout.startsWith('split-') ? iconButton('swap-horizontal', 'Swap views', () => setVideoFeedsSwapped((value) => !value), videoFeedsSwapped) : null}
          {activeCallType === 'video' ? iconButton('camera-reverse', 'Flip', switchCamera) : null}
        </Animated.View>
        <TouchableOpacity onPress={() => endCall(isCaller && call?.status === 'ringing' ? 'cancelled' : 'ended')} accessibilityRole="button" accessibilityLabel="End call" style={[styles.endButton, { backgroundColor: colors.danger, shadowColor: colors.danger }]}>
          <Ionicons name="call" size={27} color={colors.onDanger} style={{ transform: [{ rotate: '135deg' }] }} />
        </TouchableOpacity>
      </View>
      {call?.id ? (
        <CallInvitePicker
          visible={invitePickerVisible}
          onClose={() => setInvitePickerVisible(false)}
          title="Add people to call"
          conversationId={call.conversation_id || conversationId}
          filterToConversationMembers={false}
          excludeIds={[call.caller_id, call.callee_id]}
          onInvite={async (person) => {
            const activeCall = callRef.current || call;
            const result = await backendFetch(`/group-calls/upgrade/${activeCall.id}`, {
              method: 'POST',
              body: JSON.stringify({ userIds: [person.id], callType: activeCallType }),
            });
            if (!result?.room?.id) throw new Error('Could not upgrade this call to a conference.');
            await navigateToConference(result.room, result);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  videoStageTapTarget: { zIndex: 1 },
  videoTopScrim: { position: 'absolute', top: 0, left: 0, right: 0, height: 156, zIndex: 0, backgroundColor: 'rgba(7,8,20,0.34)' },
  videoBottomScrim: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 236, zIndex: 0, backgroundColor: 'rgba(7,8,20,0.50)' },
  qualityAction: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.09)' },
  qualityDot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, right: 3, top: 3, borderWidth: 1, borderColor: '#11101A' },
  cameraNotice: { color: '#F4D18B', textAlign: 'center', marginTop: 10, maxWidth: 320 },
  topBar: { paddingHorizontal: 22, paddingTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topBarAction: { width: 48, height: 48, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  addPeopleButton: { width: 48, height: 48, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  encryption: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 18, paddingVertical: 7, paddingHorizontal: 11, backgroundColor: 'rgba(255,255,255,0.08)' },
  encryptionText: {},
  identity: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28 },
  activeEyebrow: { fontSize: 10, letterSpacing: 2.1, fontWeight: '800', marginBottom: 18 },
  activeAvatarStage: { width: 190, height: 190, alignItems: 'center', justifyContent: 'center' },
  identityCompact: { paddingHorizontal: 18 },
  activeEyebrowCompact: { marginBottom: 12 },
  activeAvatarStageCompact: { width: 134, height: 134 },
  nameCompact: { marginTop: 14 },
  phasePillCompact: { marginTop: 9, paddingVertical: 7 },
  activeAvatarAuraOuter: { position: 'absolute', width: 188, height: 188, borderRadius: 96, borderWidth: 1 },
  activeAvatarAuraOuterCompact: { width: 132, height: 132, borderRadius: 68 },
  activeAvatarAuraInner: { position: 'absolute', width: 154, height: 154, borderRadius: 80, borderWidth: 1, borderStyle: 'dashed' },
  activeAvatarAuraInnerCompact: { width: 108, height: 108, borderRadius: 56 },
  activeAvatarFrame: { padding: 8, borderWidth: 1, borderRadius: 72, shadowOpacity: 0.30, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 7 },
  activeAvatarFrameCompact: { padding: 6, borderRadius: 50 },
  name: { marginTop: 22, textAlign: 'center', flexShrink: 1 },
  phasePill: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, paddingHorizontal: 15, paddingVertical: 9, borderRadius: 20, borderWidth: 1 },
  phaseDot: { width: 8, height: 8, borderRadius: 4 },
  phase: { marginTop: 0 },
  voiceActivity: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1 },
  networkNotice: { textAlign: 'center', marginTop: 12, maxWidth: 320 },
  error: { textAlign: 'center', marginTop: 16, maxWidth: 290 },
  retry: { padding: 10, marginTop: 8 },
  retryText: {},
  localVideoFrame: { position: 'absolute', right: 16, top: 76, borderRadius: 20, overflow: 'hidden', borderWidth: 1, zIndex: 2, elevation: 5, shadowColor: '#000000', shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 5 } },
  localVideoPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  localVideoLabel: { position: 'absolute', left: 7, top: 7, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 9, backgroundColor: 'rgba(8,11,24,0.76)' },
  localVideoLabelText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  bottom: { paddingHorizontal: 22, paddingBottom: 28, alignItems: 'center' },
  controlsRow: { width: '100%', maxWidth: layout.contentMaxWidth, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 8, rowGap: 8, padding: 10, borderRadius: 28, borderWidth: 1, marginBottom: 20 },
  control: { width: 64, minWidth: 64, height: 68, minHeight: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center', gap: 4 },
  controlLabel: {},
  endButton: { width: 70, height: 70, borderRadius: 35, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.36, shadowRadius: 17, shadowOffset: { width: 0, height: 6 }, elevation: 7 },
});
