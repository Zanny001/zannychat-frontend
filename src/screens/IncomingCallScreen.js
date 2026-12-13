import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../components/Avatar';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import { isTerminalCallStatus } from '../utils/callPolicy';
import { subscribeToCallSession, updateCallStatus } from '../services/calls';
import { startCallTone, stopCallTone } from '../services/callAudio';
import { answerNativeCall, endNativeCall } from '../services/nativeCallSystem';

export default function IncomingCallScreen({ route, navigation }) {
  const { call, participantName = 'ZannyChat contact', avatarColor: avatarColorParam, avatarUrl, autoAnswer = false, nativeCallId = null } = route.params || {};
  const { colors, typography, resolvedMode, layout } = useTheme();
  const avatarColor = avatarColorParam || colors.primary;
  const [busy, setBusy] = useState(false);
  const [answerError, setAnswerError] = useState('');
  const closingRef = useRef(false);
  const autoAnswerHandledRef = useRef(false);
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((new Date(call?.expires_at || Date.now()).getTime() - Date.now()) / 1000)));

  useEffect(() => {
    if (!call?.id) return undefined;
    const expiresAt = Date.parse(call.expires_at || '');
    if (call.status === 'accepted') {
      closingRef.current = true;
      navigation.replace('Call', { call, callType: call.call_type, isCaller: false, participantName, avatarColor, nativeCallId });
      return undefined;
    }
    if (call.status !== 'ringing') {
      navigation.goBack();
      return undefined;
    }
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      closingRef.current = true;
      setRemaining(0);
      stopCallTone();
      if (Platform.OS !== 'web') Vibration.cancel();
      updateCallStatus(call.id, 'missed').catch(() => {}).finally(() => {
        if (nativeCallId) endNativeCall(nativeCallId).catch(() => {});
        navigation.goBack();
      });
      return undefined;
    }
    let active = true;
    if (!nativeCallId) {
      startCallTone();
      if (Platform.OS === 'android') Vibration.vibrate([0, 900, 600], true);
      else if (Platform.OS !== 'web') Vibration.vibrate();
    }
    const unsubscribe = subscribeToCallSession(call.id, (next) => {
      if (active && isTerminalCallStatus(next.status) && !closingRef.current) {
        stopCallTone();
        if (Platform.OS !== 'web') Vibration.cancel();
        closingRef.current = true;
        if (nativeCallId) endNativeCall(nativeCallId).catch(() => {});
        navigation.goBack();
      }
    });
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((new Date(call.expires_at).getTime() - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0 && !closingRef.current) {
        stopCallTone(); if (Platform.OS !== 'web') Vibration.cancel();
        closingRef.current = true;
        clearInterval(timer);
        updateCallStatus(call.id, 'missed').catch(() => {}).finally(() => {
          if (nativeCallId) endNativeCall(nativeCallId).catch(() => {});
          if (active) navigation.goBack();
        });
      }
    }, 1000);
    return () => { active = false; clearInterval(timer); unsubscribe(); if (!nativeCallId) stopCallTone(); if (Platform.OS !== 'web') Vibration.cancel(); };
  }, [call?.id, call?.expires_at, navigation, nativeCallId]);

  const decline = async () => {
    if (busy || closingRef.current) return;
    if (!nativeCallId) stopCallTone();
    if (Platform.OS !== 'web') Vibration.cancel();
    closingRef.current = true;
    setBusy(true);
    try { await updateCallStatus(call.id, 'declined'); } catch (_) {}
    if (nativeCallId) endNativeCall(nativeCallId).catch(() => {});
    navigation.goBack();
  };

  const answer = async () => {
    if (busy || closingRef.current) return;
    if (!nativeCallId) stopCallTone();
    if (Platform.OS !== 'web') Vibration.cancel();
    setBusy(true);
    setAnswerError('');
    if (nativeCallId) {
      answerNativeCall(nativeCallId).catch((error) => {
        console.warn('[calls] native answer action failed:', error?.message || error);
        if (!closingRef.current) {
          setAnswerError('ZannyChat could not answer this call. Check your connection and try again.');
          setBusy(false);
        }
      });
      return;
    }
    try {
      const accepted = await updateCallStatus(call.id, 'accepted');
      if (accepted.status !== 'accepted') throw new Error('Call expired');
      closingRef.current = true;
      navigation.replace('Call', { call: accepted, callType: call.call_type, isCaller: false, participantName, avatarColor });
    } catch (_) {
      setAnswerError('The call could not be answered. It may have expired or lost its connection. You can try again if it is still ringing.');
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!autoAnswer || !call?.id || autoAnswerHandledRef.current) return;
    autoAnswerHandledRef.current = true;
    answer();
  }, [autoAnswer, call?.id]);

  const isVideo = call?.call_type === 'video';
  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={resolvedMode === 'light' ? 'dark-content' : 'light-content'} />
      <View style={[styles.glow, { backgroundColor: hexToRgba(colors.primary, 0.14) }]} />
      <View style={styles.top}>
        <View style={[styles.brandMark, { backgroundColor: colors.primary, borderColor: hexToRgba(colors.onPrimary, 0.24), shadowColor: colors.primary }]}><Ionicons name="chatbubbles" size={19} color={colors.onPrimary} /></View>
        <Text style={[typography.heading, styles.brand, { color: colors.textPrimary }]}>ZannyChat</Text>
        <Text style={[typography.caption, styles.secure, { color: colors.textSecondary }]}><Ionicons name="lock-closed" size={12} color={colors.accent} />  Private call invitation</Text>
      </View>
      <View style={[styles.person, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center' }]}>
        <View style={[styles.avatarRing, { borderColor: hexToRgba(colors.primary, 0.42), backgroundColor: hexToRgba(colors.surface, 0.55), shadowColor: colors.primary }]}><Avatar name={participantName} color={avatarColor} imageUrl={avatarUrl} size={112} /></View>
        <Text accessibilityRole="header" numberOfLines={2} style={[typography.display, styles.name, { color: colors.textPrimary, maxWidth: '100%', paddingHorizontal: 8 }]}>{participantName}</Text>
        <Text accessibilityLabel={`${isVideo ? "Incoming video call" : "Incoming audio call"} from ${participantName}`} style={[typography.body, styles.callKind, { color: colors.textSecondary }]}>{isVideo ? 'Incoming video call' : 'Incoming audio call'}</Text>
        <View style={[styles.statusPill, { backgroundColor: hexToRgba(colors.surface, 0.78), borderColor: colors.border }]}><View style={[styles.liveDot, { backgroundColor: remaining > 0 ? colors.online : colors.danger }]} /><Text accessibilityLiveRegion="polite" style={[typography.small, styles.statusText, { color: colors.textPrimary }]}>{remaining > 0 ? `Ringing · ${remaining}s` : 'Call expired'}</Text></View>
        {answerError ? <Text accessibilityRole="alert" style={[typography.small, styles.answerError, { color: colors.danger }]}>{answerError}</Text> : null}
      </View>
      <View style={[styles.actions, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center', backgroundColor: hexToRgba(colors.surface, 0.62), borderColor: colors.border }]}>
        <TouchableOpacity onPress={decline} disabled={busy} accessibilityRole="button" accessibilityLabel="Decline call" style={[styles.action, styles.decline, { backgroundColor: colors.danger, borderColor: colors.border, shadowColor: colors.danger }]}>
          <Ionicons name="call" size={28} color={colors.onDanger} style={{ transform: [{ rotate: '135deg' }] }} />
          <Text style={[typography.small, styles.actionText, { color: colors.onDanger }]}>Decline</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={answer} disabled={busy || remaining <= 0} accessibilityRole="button" accessibilityLabel="Answer call" style={[styles.action, styles.answer, { backgroundColor: colors.primary, borderColor: colors.border, shadowColor: colors.primary }, (busy || remaining <= 0) && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name={isVideo ? 'videocam' : 'call'} size={28} color={colors.onPrimary} />}
          <Text style={[typography.small, styles.actionText, { color: colors.onPrimary }]}>Answer</Text>
        </TouchableOpacity>
      </View>
      <Text style={[typography.small, styles.footer, { color: colors.textSecondary }]}>Your microphone and camera activate only after you answer.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 26, overflow: 'hidden' },
  glow: { position: 'absolute', top: 140, left: -90, right: -90, height: 340, borderRadius: 220 },
  top: { alignItems: 'center', paddingTop: 28, gap: 8 },
  brandMark: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  brand: { letterSpacing: 0.3 },
  secure: { marginTop: 8 },
  person: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  avatarRing: { padding: 8, borderWidth: 1, borderRadius: 72, shadowOpacity: 0.28, shadowRadius: 22, shadowOffset: { width: 0, height: 7 }, elevation: 6 },
  name: { marginTop: 28, textAlign: 'center', flexShrink: 1 },
  callKind: { marginTop: 9 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 19, paddingVertical: 8, paddingHorizontal: 13, borderRadius: 18 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: {},
  answerError: { textAlign: 'center', marginTop: 14, maxWidth: 300 },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', flexWrap: 'wrap', paddingHorizontal: 16, paddingVertical: 16, paddingBottom: 20, gap: 20, borderWidth: 1, borderRadius: 30 },
  action: { width: 88, height: 88, borderRadius: 30, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 6, shadowOpacity: 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  decline: {},
  answer: {},
  disabled: { opacity: 0.5 },
  actionText: {},
  footer: { textAlign: 'center', paddingBottom: 18 },
});
