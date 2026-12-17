import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import Header from '../components/Header';
import GlassCard from '../components/GlassCard';
import Avatar from '../components/Avatar';
import { createConversation, fetchContactById, getCurrentUser, lookupPublicProfileByZannyChatId } from '../services/api';
import { BACKEND_ENABLED } from '../services/backendClient';
import { SUPABASE_ENABLED } from '../services/supabaseClient';
import { buildContactQr, parseContactQr } from '../utils/contactQr';

export default function QRContactScreen({ navigation, route }) {
  const { colors, spacing, typography, radii, layout } = useTheme();
  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [scannedProfile, setScannedProfile] = useState(null);
  const [permission, requestPermission] = useCameraPermissions();
  const handledRef = useRef(false);
  const screenActive = useRef(false);
  const screenEpoch = useRef(0);
  const processingRef = useRef(false);
  const liveReady = SUPABASE_ENABLED && BACKEND_ENABLED;

  useFocusEffect(useCallback(() => {
    screenActive.current = true;
    screenEpoch.current += 1;
    return () => {
      screenActive.current = false;
      screenEpoch.current += 1;
      handledRef.current = false;
      setScanning(false);
      setProcessing(false);
      setScannedProfile(null);
      processingRef.current = false;
    };
  }, []));

  useEffect(() => {
    let mounted = true;
    getCurrentUser().then((value) => { if (mounted) setUser(value); })
      .catch(() => {})
      .finally(() => { if (mounted) setLoadingUser(false); });
    return () => { mounted = false; };
  }, []);

  async function beginScan() {
    if (!screenActive.current || processingRef.current) return;
    const requestEpoch = screenEpoch.current;
    if (!liveReady) {
      Alert.alert('Live account required', 'QR contact discovery needs a connected Supabase account and ZannyChat backend.');
      return;
    }
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!screenActive.current || screenEpoch.current !== requestEpoch) return;
      if (!result.granted) {
        Alert.alert('Camera access needed', 'Allow camera access to scan a ZannyChat contact QR code.');
        return;
      }
    }
    handledRef.current = false;
    setScannedProfile(null);
    setScanning(true);
  }

  async function resolveContact(userId) {
    if (processingRef.current || !screenActive.current) return;
    const requestEpoch = screenEpoch.current;
    processingRef.current = true;
    setProcessing(true);
    setScanning(false);
    try {
      const resolvedUserId = /^\d{10}$/.test(String(userId || ''))
        ? (await lookupPublicProfileByZannyChatId(userId))[0]?.id
        : userId;
      if (!resolvedUserId) throw new Error('That ZannyChat ID is not visible or does not exist.');
      const contact = await fetchContactById(resolvedUserId);
      if (!screenActive.current || screenEpoch.current !== requestEpoch) return;
      setScannedProfile(contact);
    } catch (error) {
      if (screenActive.current && screenEpoch.current === requestEpoch) {
        handledRef.current = false;
        Alert.alert('Could not verify this contact', error.message || 'Check the QR code and try again.');
      }
    } finally {
      if (screenActive.current && screenEpoch.current === requestEpoch) {
        processingRef.current = false;
        setProcessing(false);
      }
    }
  }

  async function startConversation() {
    if (!scannedProfile?.id || processingRef.current || !screenActive.current) return;
    const requestEpoch = screenEpoch.current;
    processingRef.current = true;
    setProcessing(true);
    try {
      const conversation = await createConversation(scannedProfile.id, scannedProfile);
      if (!screenActive.current || screenEpoch.current !== requestEpoch) return;
      if (!conversation?.id) throw new Error('A conversation could not be created. Please try again.');
      navigation.replace('Chat', { conversation });
    } catch (error) {
      if (screenActive.current && screenEpoch.current === requestEpoch) Alert.alert('Could not start conversation', error.message || 'Please try again.');
    } finally {
      if (screenActive.current && screenEpoch.current === requestEpoch) {
        processingRef.current = false;
        setProcessing(false);
      }
    }
  }

  async function handleBarcode({ data }) {
    if (!screenActive.current || handledRef.current || processingRef.current) return;
    const userId = parseContactQr(data);
    if (!userId) {
      handledRef.current = true;
      setScanning(false);
      Alert.alert('Not a ZannyChat QR code', 'Scan a QR code from a ZannyChat profile.');
      handledRef.current = false;
      return;
    }
    handledRef.current = true;
    await resolveContact(userId);
  }

  // Also handle a QR opened by the phone's built-in camera or another QR app.
  // The generated zannychat://contact/<uuid> link lands here through navigation linking.
  useEffect(() => {
    const userId = route?.params?.userId;
    if (!userId || handledRef.current || !screenActive.current) return;
    handledRef.current = true;
    void resolveContact(userId);
  }, [route?.params?.userId]);

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Header title="Connect by QR" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, alignItems: 'center', width: '100%', maxWidth: layout.formMaxWidth, alignSelf: 'center' }}>
        <GlassCard glow style={{ width: '100%', marginBottom: spacing.md, borderRadius: 26, borderWidth: 1, borderColor: colors.border }} contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ width: 54, height: 54, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <Ionicons name="qr-code" size={27} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1.25 }]}>YOUR IDENTITY, IN ONE SCAN</Text>
              <Text style={[typography.heading, { color: colors.textPrimary, fontSize: 21 }]}>Make the introduction effortless.</Text>
            </View>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 20 }]}>Share your personal ZannyChat code or scan someone else's to preview their profile before starting a conversation. The code contains only your public ZannyChat identity handle — never a recovery link or session token.</Text>
        </GlassCard>
        <GlassCard style={{ width: '100%', alignItems: 'center', marginBottom: spacing.lg }}>
          {liveReady && user?.zannychatId ? (
            <View style={styles.qrWrap}><QRCode value={buildContactQr(user.zannychatId)} size={208} backgroundColor="#FFFFFF" color="#15111C" /></View>
          ) : (
            <View style={[styles.unavailable, { borderColor: colors.border }]}>
              <Ionicons name="qr-code-outline" size={32} color={colors.textSecondary} />
              <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm }]}>{loadingUser ? 'Loading account…' : 'Your permanent numeric ZannyChat ID will appear here when your account is ready.'}</Text>
            </View>
          )}
          <Text numberOfLines={2} style={[typography.bodyStrong, { color: colors.textPrimary, marginTop: spacing.md, textAlign: 'center', maxWidth: '100%' }]}>{user?.name || 'Your ZannyChat profile'}</Text>
          {user?.zannychatId ? <Text selectable style={[typography.bodyStrong, { color: colors.primary, letterSpacing: 2, marginTop: spacing.xs }]}>{user.zannychatId}</Text> : null}
        </GlassCard>

        <GlassCard style={{ width: '100%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
            <Ionicons name="scan-outline" size={20} color={colors.accent} />
            <View style={{ flex: 1, minWidth: 0, marginLeft: spacing.sm }}><Text style={[typography.heading, { color: colors.textPrimary }]}>Meet someone new</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>Point your camera at their ZannyChat QR</Text></View>
          </View>
          {scanning ? (
            <View style={styles.cameraFrame}>
              <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={handleBarcode} />
              <View pointerEvents="none" style={styles.scanGuide} />
            </View>
          ) : (
            <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 20, marginBottom: spacing.md }]}>{liveReady ? 'Scan a QR code generated from another ZannyChat profile.' : 'Scanning is available when a live account and backend are configured.'}</Text>
          )}
          <TouchableOpacity
            onPress={() => { if (scanning) setScanning(false); else beginScan(); }}
            disabled={processing || loadingUser}
            accessibilityRole="button"
            accessibilityLabel={scanning ? 'Stop scanning' : 'Scan a contact QR code'}
            accessibilityState={{ disabled: processing || loadingUser, busy: processing }}
            style={[styles.actionButton, { backgroundColor: colors.primary, borderRadius: radii.pill, opacity: processing || loadingUser ? 0.55 : 1 }]}
          >
            <Text style={[typography.bodyStrong, { color: colors.onPrimary }]}>{processing ? 'Checking identity…' : scanning ? 'Stop scanning' : 'Open camera scanner'}</Text>
          </TouchableOpacity>
        </GlassCard>
        {scannedProfile ? (
          <GlassCard glow style={{ width: '100%', marginTop: spacing.md, borderWidth: 1, borderColor: colors.border }} contentStyle={{ padding: spacing.md, gap: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <Avatar name={scannedProfile.name || 'ZannyChat member'} color={scannedProfile.avatarColor} imageUrl={scannedProfile.avatarUrl} online={scannedProfile.online} size={56} />
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1 }]}>PROFILE FOUND</Text>
                <Text numberOfLines={1} style={[typography.bodyStrong, { color: colors.textPrimary }]}>{scannedProfile.name || 'ZannyChat member'}</Text>
                {scannedProfile.username ? <Text numberOfLines={1} style={[typography.caption, { color: colors.textSecondary }]}>@{String(scannedProfile.username).replace(/^@/, '')}</Text> : null}
                {scannedProfile.status ? <Text numberOfLines={2} style={[typography.caption, { color: colors.textSecondary }]}>{scannedProfile.status}</Text> : null}
              </View>
            </View>
            <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 19 }]}>Review this profile before opening a conversation. Their privacy settings are checked again when the conversation is created.</Text>
            <TouchableOpacity onPress={startConversation} disabled={processing} accessibilityRole="button" accessibilityLabel={'Message ' + (scannedProfile.name || 'ZannyChat member')} accessibilityState={{ disabled: processing, busy: processing }} style={[styles.actionButton, { backgroundColor: colors.primary, borderRadius: radii.pill, opacity: processing ? 0.6 : 1 }]}>
              <Text style={[typography.bodyStrong, { color: colors.onPrimary }]}>{processing ? 'Opening conversation…' : 'Message this person'}</Text>
            </TouchableOpacity>
          </GlassCard>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  qrWrap: { backgroundColor: '#FFFFFF', padding: 12, borderRadius: 16 },
  unavailable: { minHeight: 232, width: '100%', borderWidth: 1, borderRadius: 16, alignItems: 'center', justifyContent: 'center', padding: 24 },
  cameraFrame: { width: '100%', height: 300, borderRadius: 14, overflow: 'hidden', marginBottom: 14 },
  scanGuide: { position: 'absolute', width: 190, height: 190, borderWidth: 3, borderColor: '#FFFFFF', borderRadius: 20, alignSelf: 'center', top: 55 },
  actionButton: { paddingVertical: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
});
