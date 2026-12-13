import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../components/Avatar';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import { isTerminalCallStatus } from '../utils/callPolicy';
import { subscribeToCallSession, updateCallStatus } from '../services/calls';
import { supabase } from '../services/supabaseClient';
import { startCallTone, stopCallTone } from '../services/callAudio';
import { endNativeCall } from '../services/nativeCallSystem';

export default function OutgoingCallScreen({ route, navigation }) {
  const { call: initialCall, callType = 'audio', participantName = 'ZannyChat contact', avatarColor: avatarColorParam, avatarUrl } = route.params || {};
  const { colors, typography, resolvedMode, layout } = useTheme();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const compactLayout = viewportHeight < 650 || viewportWidth < 340;
  const avatarSize = compactLayout ? 76 : 112;
  const avatarColor = avatarColorParam || colors.primary;
  const [call, setCall] = useState(initialCall);
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((new Date(initialCall?.expires_at || Date.now()).getTime() - Date.now()) / 1000)));
  const [statusText, setStatusText] = useState(callType === 'video' ? 'Ringing with video…' : 'Ringing…');
  const [busy, setBusy] = useState(false);
  const activeRef = useRef(true);
  const completedRef = useRef(false);

  useEffect(() => {
    if (!initialCall?.id) return undefined;
    if (initialCall.status === 'accepted') {
      completedRef.current = true;
      navigation.replace('Call', { call: initialCall, callType: initialCall.call_type, isCaller: true, participantName, avatarColor, avatarUrl, nativeCallId: initialCall.nativeCallId });
      return undefined;
    }
    if (initialCall.status !== 'ringing') {
      completedRef.current = true;
      setStatusText(initialCall.status === 'declined' ? 'Call declined' : initialCall.status === 'missed' ? 'No answer' : 'Call ended');
      const terminalTimeout = setTimeout(() => navigation.goBack(), 800);
      return () => clearTimeout(terminalTimeout);
    }
    const expiresAt = Date.parse(initialCall.expires_at || '');
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      completedRef.current = true;
      stopCallTone();
      setStatusText('No answer');
      updateCallStatus(initialCall.id, 'missed').catch(() => {}).finally(() => {
        if (initialCall.nativeCallId) endNativeCall(initialCall.nativeCallId).catch(() => {});
        if (activeRef.current) navigation.goBack();
      });
      return undefined;
    }
    activeRef.current = true;
    startCallTone('outgoing');
    let unsubscribe = () => {};
    let timeout;
    const finish = (next) => {
      if (!activeRef.current || completedRef.current || !next) return;
      setCall(next);
      if (next.status === 'accepted') {
        stopCallTone();
        completedRef.current = true;
        navigation.replace('Call', { call: next, callType: next.call_type, isCaller: true, participantName, avatarColor, avatarUrl, nativeCallId: initialCall.nativeCallId });
      } else if (isTerminalCallStatus(next.status)) {
        stopCallTone();
        if (initialCall.nativeCallId) endNativeCall(initialCall.nativeCallId).catch(() => {});
        completedRef.current = true;
        setStatusText(next.status === 'declined' ? 'Call declined' : next.status === 'missed' ? 'No answer' : 'Call ended');
        timeout = setTimeout(() => { if (activeRef.current) navigation.goBack(); }, 800);
      }
    };
    unsubscribe = subscribeToCallSession(initialCall.id, finish, async () => {
      if (!supabase || !activeRef.current) return;
      const { data } = await supabase.from('call_sessions').select('id,conversation_id,caller_id,callee_id,call_type,status,created_at,accepted_at,ended_at,expires_at').eq('id', initialCall.id).maybeSingle();
      if (data) finish(data);
    });
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((new Date(initialCall.expires_at).getTime() - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0 && !completedRef.current) {
        completedRef.current = true;
        stopCallTone();
        setStatusText('No answer');
        updateCallStatus(initialCall.id, 'missed').catch(() => {}).finally(() => {
          if (initialCall.nativeCallId) endNativeCall(initialCall.nativeCallId).catch(() => {});
          if (activeRef.current) navigation.goBack();
        });
      }
    }, 1000);
    return () => { activeRef.current = false; clearInterval(timer); if (timeout) clearTimeout(timeout); unsubscribe(); stopCallTone(); };
  }, [initialCall?.id, initialCall?.expires_at, navigation, participantName, avatarColor]);

  const cancel = async () => {
    if (busy || completedRef.current) return;
    stopCallTone();
    setBusy(true);
    completedRef.current = true;
    try { await updateCallStatus(initialCall.id, 'cancelled'); } catch (_) {}
    if (initialCall.nativeCallId) endNativeCall(initialCall.nativeCallId).catch(() => {});
    navigation.goBack();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.safe, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={resolvedMode === 'light' ? 'dark-content' : 'light-content'} />
      <View pointerEvents="none" style={[styles.glow, { backgroundColor: hexToRgba(colors.primary, 0.17) }]} />
      <View pointerEvents="none" style={[styles.glowSecondary, { backgroundColor: hexToRgba(colors.accent || colors.primary, 0.10) }]} />
      <View style={styles.top}>
        <View style={styles.brandLockup}>
          <View style={[styles.brandMark, { backgroundColor: colors.primary, shadowColor: colors.primary }]}><Ionicons name="chatbubbles" size={19} color={colors.onPrimary} /></View>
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
        <Text style={[typography.caption, styles.identityEyebrow, compactLayout && styles.identityEyebrowCompact, { color: colors.accent || colors.primary }]}>{callType === 'video' ? 'OUTGOING VIDEO CALL' : 'OUTGOING AUDIO CALL'}</Text>
        <View style={[styles.avatarStage, compactLayout && styles.avatarStageCompact]}>
          <View style={[styles.avatarAuraOuter, compactLayout && styles.avatarAuraOuterCompact, { borderColor: hexToRgba(colors.primary, 0.12), backgroundColor: hexToRgba(colors.primary, 0.035) }]} />
          <View style={[styles.avatarAuraInner, compactLayout && styles.avatarAuraInnerCompact, { borderColor: hexToRgba(colors.accent || colors.primary, 0.24) }]} />
          <View style={[styles.avatarRing, { borderColor: hexToRgba(colors.primary, 0.48), backgroundColor: hexToRgba(colors.surface, 0.82), shadowColor: colors.primary }]}><Avatar name={participantName} color={avatarColor} imageUrl={avatarUrl} size={avatarSize} /></View>
        </View>
        <Text numberOfLines={2} style={[typography.display, styles.name, compactLayout && styles.nameCompact, { color: colors.textPrimary, maxWidth: '100%', paddingHorizontal: 8 }]}>{participantName}</Text>
        <Text style={[typography.body, styles.kind, { color: colors.textSecondary }]}>{callType === 'video' ? 'Video call' : 'Audio call'}</Text>
        <View accessibilityLiveRegion="polite" style={[styles.statusIndicator, compactLayout && styles.statusIndicatorCompact, { backgroundColor: hexToRgba(colors.surface, 0.76), borderColor: colors.border }]}>
          <View style={[styles.signalDot, { backgroundColor: colors.accent || colors.primary }]} />
          <Text style={[typography.bodyStrong, styles.status, { color: colors.textPrimary }]}>{statusText}</Text>
        </View>
        <Text style={[typography.small, styles.countdown, { color: colors.textSecondary }]}>{remaining > 0 ? `Invitation expires in ${remaining}s` : 'Invitation expired'}</Text>
      </View>
      <View style={[styles.actions, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center', backgroundColor: hexToRgba(colors.surface, 0.62), borderColor: colors.border, shadowColor: colors.shadow }]}>
        <TouchableOpacity onPress={cancel} disabled={busy} accessibilityRole="button" accessibilityLabel="Cancel outgoing call" style={[styles.cancelButton, compactLayout && styles.compactCancelButton, { backgroundColor: colors.danger, borderColor: hexToRgba(colors.onDanger, 0.24), shadowColor: colors.danger }]}>
          {busy ? <ActivityIndicator color={colors.onDanger} /> : <Ionicons name="call" size={27} color={colors.onDanger} style={{ transform: [{ rotate: '135deg' }] }} />}
        </TouchableOpacity>
        <Text style={[typography.small, styles.cancelLabel, { color: colors.textSecondary }]}>Cancel call</Text>
      </View>
      <View style={styles.footerNote}>
        <Ionicons name="shield-checkmark-outline" size={15} color={colors.accent || colors.primary} />
        <Text style={[typography.small, styles.footer, { color: colors.textSecondary }]}>{callType === 'video' ? 'Your microphone and camera stay off until the other person answers.' : 'Your microphone stays off until the other person answers.'}</Text>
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
  identityEyebrow: { fontSize: 10, letterSpacing: 2.1, fontWeight: '800', marginBottom: 22 },
  avatarStage: { width: 190, height: 190, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  personCompact: { paddingTop: 4, paddingBottom: 4 },
  avatarStageCompact: { width: 134, height: 134 },
  identityEyebrowCompact: { marginBottom: 12 },
  nameCompact: { marginTop: 16 },
  statusIndicatorCompact: { marginTop: 14, paddingVertical: 8 },
  avatarAuraOuter: { position: 'absolute', width: 188, height: 188, borderRadius: 96, borderWidth: 1 },
  avatarAuraOuterCompact: { width: 132, height: 132, borderRadius: 68 },
  avatarAuraInner: { position: 'absolute', width: 154, height: 154, borderRadius: 80, borderWidth: 1, borderStyle: 'dashed' },
  avatarAuraInnerCompact: { width: 108, height: 108, borderRadius: 56 },
  avatarRing: { padding: 8, borderWidth: 1, borderRadius: 72, shadowOpacity: 0.32, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 7 },
  name: { marginTop: 28, textAlign: 'center', flexShrink: 1 },
  kind: { marginTop: 9 },
  statusIndicator: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 18, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1 },
  signalDot: { width: 8, height: 8, borderRadius: 4 },
  status: {},
  countdown: { marginTop: 10 },
  actions: { alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 300, paddingHorizontal: 24, paddingVertical: 18, paddingBottom: 20, borderWidth: 1, borderRadius: 32, shadowOpacity: 0.10, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 5 },
  cancelButton: { width: 92, height: 92, borderRadius: 32, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.32, shadowRadius: 18, shadowOffset: { width: 0, height: 7 }, elevation: 7 },
  compactCancelButton: { width: 84, height: 84, borderRadius: 28 },
  cancelLabel: { marginTop: 10 },
  footerNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 15, paddingBottom: 14, paddingHorizontal: 8 },
  footer: { textAlign: 'center', flexShrink: 1 },
});
