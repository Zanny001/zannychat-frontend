import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StatusBar, StyleSheet, Text, TouchableOpacity, Vibration, View, useWindowDimensions } from 'react-native';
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
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const compactLayout = viewportHeight < 650 || viewportWidth < 340;
  const avatarSize = compactLayout ? 76 : 112;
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
      <View pointerEvents="none" style={[styles.glow, { backgroundColor: hexToRgba(colors.primary, 0.17) }]} />
      <View pointerEvents="none" style={[styles.glowSecondary, { backgroundColor: hexToRgba(colors.accent || colors.primary, 0.10) }]} />
      <View style={styles.top}>
        <View style={styles.brandLockup}>
          <View style={[styles.brandMark, { backgroundColor: colors.primary, borderColor: hexToRgba(colors.onPrimary, 0.24), shadowColor: colors.primary }]}><Ionicons name="chatbubbles" size={19} color={colors.onPrimary} /></View>
          <View>
            <Text style={[typography.heading, styles.brand, { color: colors.textPrimary }]}>ZannyChat</Text>
            <Text style={[typography.caption, styles.brandCaption, { color: colors.textSecondary }]}>VOICE, MADE PERSONAL</Text>
          </View>
        </View>
        <View style={[styles.privateBadge, { backgroundColor: hexToRgba(colors.surface, 0.72), borderColor: colors.border }]}>
          <Ionicons name="lock-closed" size={12} color={colors.accent || colors.primary} />
          <Text style={[typography.caption, styles.privateBadgeText, { color: colors.textSecondary }]}>PRIVATE</Text>
        </View>
      </View>
      <View style={[styles.person, compactLayout && styles.personCompact, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center' }]}>
        <Text style={[typography.caption, styles.identityEyebrow, compactLayout && styles.identityEyebrowCompact, { color: colors.accent || colors.primary }]}>{isVideo ? 'INCOMING VIDEO CALL' : 'INCOMING AUDIO CALL'}</Text>
        <View style={[styles.avatarStage, compactLayout && styles.avatarStageCompact]}>
          <View style={[styles.avatarAuraOuter, compactLayout && styles.avatarAuraOuterCompact, { borderColor: hexToRgba(colors.primary, 0.12), backgroundColor: hexToRgba(colors.primary, 0.035) }]} />
          <View style={[styles.avatarAuraInner, compactLayout && styles.avatarAuraInnerCompact, { borderColor: hexToRgba(colors.accent || colors.primary, 0.24) }]} />
          <View style={[styles.avatarRing, { borderColor: hexToRgba(colors.primary, 0.48), backgroundColor: hexToRgba(colors.surface, 0.82), shadowColor: colors.primary }]}><Avatar name={participantName} color={avatarColor} imageUrl={avatarUrl} size={avatarSize} /></View>
        </View>
        <Text accessibilityRole="header" numberOfLines={2} style={[typography.display, styles.name, compactLayout && styles.nameCompact, { color: colors.textPrimary, maxWidth: '100%', paddingHorizontal: 8 }]}>{participantName}</Text>
        <Text accessibilityLabel={`${isVideo ? "Incoming video call" : "Incoming audio call"} from ${participantName}`} style={[typography.body, styles.callKind, { color: colors.textSecondary }]}>{isVideo ? 'Incoming video call' : 'Incoming audio call'}</Text>
        <View style={[styles.statusPill, compactLayout && styles.statusPillCompact, { backgroundColor: hexToRgba(colors.surface, 0.78), borderColor: colors.border }]}>
          <View style={[styles.liveDot, { backgroundColor: remaining > 0 ? colors.online : colors.danger }]} />
          <Text accessibilityLiveRegion="polite" style={[typography.small, styles.statusText, { color: colors.textPrimary }]}>{remaining > 0 ? `Ringing · ${remaining}s` : 'Call expired'}</Text>
        </View>
        {answerError ? <Text accessibilityRole="alert" style={[typography.small, styles.answerError, { color: colors.danger }]}>{answerError}</Text> : null}
      </View>
      <View style={[styles.actions, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center', backgroundColor: hexToRgba(colors.surface, 0.62), borderColor: colors.border, shadowColor: colors.shadow }]}>
        <TouchableOpacity onPress={decline} disabled={busy} accessibilityRole="button" accessibilityLabel="Decline call" style={[styles.action, compactLayout && styles.compactAction, styles.decline, { backgroundColor: colors.danger, borderColor: colors.border, shadowColor: colors.danger }]}>
          <Ionicons name="call" size={28} color={colors.onDanger} style={{ transform: [{ rotate: '135deg' }] }} />
          <Text style={[typography.small, styles.actionText, { color: colors.onDanger }]}>Decline</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={answer} disabled={busy || remaining <= 0} accessibilityRole="button" accessibilityLabel="Answer call" style={[styles.action, compactLayout && styles.compactAction, styles.answer, { backgroundColor: colors.primary, borderColor: colors.border, shadowColor: colors.primary }, (busy || remaining <= 0) && styles.disabled]}>
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name={isVideo ? 'videocam' : 'call'} size={28} color={colors.onPrimary} />}
          <Text style={[typography.small, styles.actionText, { color: colors.onPrimary }]}>Answer</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.footerNote}>
        <Ionicons name="shield-checkmark-outline" size={15} color={colors.accent || colors.primary} />
        <Text style={[typography.small, styles.footer, { color: colors.textSecondary }]}>Your microphone and camera activate only after you answer.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 24, overflow: 'hidden' },
  glow: { position: 'absolute', top: 150, left: -110, width: 300, height: 300, borderRadius: 160 },
  glowSecondary: { position: 'absolute', top: 330, right: -150, width: 300, height: 300, borderRadius: 160 },
  top: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, gap: 12 },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  brandMark: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  brand: { letterSpacing: 0.3 },
  brandCaption: { marginTop: 1, fontSize: 9, letterSpacing: 1.05 },
  privateBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  privateBadgeText: { fontSize: 9, letterSpacing: 0.8, fontWeight: '800' },
  person: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 10, paddingBottom: 12 },
  personCompact: { paddingTop: 4, paddingBottom: 4 },
  avatarStageCompact: { width: 134, height: 134 },
  identityEyebrowCompact: { marginBottom: 12 },
  nameCompact: { marginTop: 16 },
  statusPillCompact: { marginTop: 14, paddingVertical: 8 },
  identityEyebrow: { fontSize: 10, letterSpacing: 2.1, fontWeight: '800', marginBottom: 22 },
  avatarStage: { width: 190, height: 190, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  avatarAuraOuter: { position: 'absolute', width: 188, height: 188, borderRadius: 96, borderWidth: 1 },
  avatarAuraOuterCompact: { width: 132, height: 132, borderRadius: 68 },
  avatarAuraInner: { position: 'absolute', width: 154, height: 154, borderRadius: 80, borderWidth: 1, borderStyle: 'dashed' },
  avatarAuraInnerCompact: { width: 108, height: 108, borderRadius: 56 },
  avatarRing: { padding: 8, borderWidth: 1, borderRadius: 72, shadowOpacity: 0.32, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 7 },
  name: { marginTop: 28, textAlign: 'center', flexShrink: 1 },
  callKind: { marginTop: 9 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 20, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: {},
  answerError: { textAlign: 'center', marginTop: 14, maxWidth: 300 },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', flexWrap: 'wrap', paddingHorizontal: 20, paddingVertical: 18, paddingBottom: 20, gap: 28, borderWidth: 1, borderRadius: 32, shadowOpacity: 0.10, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 5 },
  action: { width: 92, height: 92, borderRadius: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 7, shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 7 }, elevation: 7 },
  compactAction: { width: 84, height: 84, borderRadius: 28 },
  decline: {},
  answer: {},
  disabled: { opacity: 0.5 },
  actionText: {},
  footerNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 15, paddingBottom: 14, paddingHorizontal: 8 },
  footer: { textAlign: 'center', flexShrink: 1 },
});
