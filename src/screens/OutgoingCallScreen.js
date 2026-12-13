import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
      <View style={[styles.glow, { backgroundColor: hexToRgba(colors.primary, 0.14) }]} />
      <View style={styles.top}>
        <View style={[styles.brandMark, { backgroundColor: colors.primary, shadowColor: colors.primary }]}><Ionicons name="chatbubbles" size={19} color={colors.onPrimary} /></View>
        <Text style={[typography.heading, styles.brand, { color: colors.textPrimary }]}>ZannyChat</Text>
        <View style={styles.secure}><Ionicons name="call-outline" size={12} color={colors.accent} /><Text style={[typography.caption, styles.secureText, { color: colors.textSecondary }]}>Outgoing call</Text></View>
      </View>
      <View style={[styles.person, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center' }]}>
        <View style={[styles.avatarRing, { borderColor: hexToRgba(colors.primary, 0.42), backgroundColor: hexToRgba(colors.surface, 0.55), shadowColor: colors.primary }]}><Avatar name={participantName} color={avatarColor} imageUrl={avatarUrl} size={112} /></View>
        <Text numberOfLines={2} style={[typography.display, styles.name, { color: colors.textPrimary, maxWidth: '100%', paddingHorizontal: 8 }]}>{participantName}</Text>
        <Text style={[typography.body, styles.kind, { color: colors.textSecondary }]}>{callType === 'video' ? 'Video call' : 'Audio call'}</Text>
        <View accessibilityLiveRegion="polite" style={styles.statusIndicator}>
          <View style={[styles.signalDot, { backgroundColor: colors.accent }]} />
          <Text style={[typography.bodyStrong, styles.status, { color: colors.textPrimary }]}>{statusText}</Text>
        </View>
        <Text style={[typography.small, styles.countdown, { color: colors.textSecondary }]}>{remaining > 0 ? `Invitation expires in ${remaining}s` : 'Invitation expired'}</Text>
      </View>
      <View style={[styles.actions, { width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center', backgroundColor: hexToRgba(colors.surface, 0.62), borderColor: colors.border }]}>
        <TouchableOpacity onPress={cancel} disabled={busy} accessibilityRole="button" accessibilityLabel="Cancel outgoing call" style={[styles.cancelButton, { backgroundColor: colors.danger, borderColor: hexToRgba(colors.onDanger, 0.24), shadowColor: colors.danger }]}>
          {busy ? <ActivityIndicator color={colors.onDanger} /> : <Ionicons name="call" size={27} color={colors.onDanger} style={{ transform: [{ rotate: '135deg' }] }} />}
        </TouchableOpacity>
        <Text style={[typography.small, styles.cancelLabel, { color: colors.textSecondary }]}>Cancel call</Text>
      </View>
      <Text style={[typography.small, styles.footer, { color: colors.textSecondary }]}>{callType === 'video' ? 'Your microphone and camera stay off until the other person answers.' : 'Your microphone stays off until the other person answers.'}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 26, overflow: 'hidden' },
  glow: { position: 'absolute', top: 176, left: -70, right: -70, height: 220, borderRadius: 140 },
  top: { alignItems: 'center', paddingTop: 28, gap: 8 },
  brandMark: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  brand: { letterSpacing: 0.3 },
  secure: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  secureText: {},
  person: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  avatarRing: { padding: 8, borderWidth: 1, borderRadius: 72, shadowOpacity: 0.28, shadowRadius: 22, shadowOffset: { width: 0, height: 7 }, elevation: 6 },
  name: { marginTop: 28, textAlign: 'center', flexShrink: 1 },
  kind: { marginTop: 9 },
  statusIndicator: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 18 },
  signalDot: { width: 8, height: 8, borderRadius: 4 },
  status: {},
  countdown: { marginTop: 10 },
  actions: { alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 280, paddingHorizontal: 24, paddingVertical: 14, paddingBottom: 16, borderWidth: 1, borderRadius: 26 },
  cancelButton: { width: 80, height: 80, borderRadius: 30, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  cancelLabel: { marginTop: 10 },
  footer: { textAlign: 'center', paddingBottom: 18 },
});
