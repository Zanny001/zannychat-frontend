import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Share,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import Header from '../components/Header';
import GlassCard from '../components/GlassCard';
import Avatar from '../components/Avatar';
import Knot from '../components/Knot';
import { useTheme } from '../theme/ThemeContext';
import { createConversation, getCurrentUser, lookupPublicProfileByZannyChatId } from '../services/api';
import { BACKEND_ENABLED } from '../services/backendClient';
import { SUPABASE_ENABLED } from '../services/supabaseClient';

function safeLookupError(error) {
  const message = String(error?.message || '').toLowerCase();
  if (message.includes('rate limit') || message.includes('429')) return 'Too many lookups in a short time. Please wait a moment and try again.';
  if (message.includes('network') || message.includes('fetch') || message.includes('offline')) return 'Connection problem. Check your internet and try again.';
  return 'We could not complete that lookup. Check the ID and your connection, then try again.';
}

function safeConversationError(error) {
  const message = String(error?.message || '').toLowerCase();
  if (message.includes('contacts only') || message.includes('existing contacts')) return 'This member only accepts new conversations from existing contacts.';
  if (message.includes('not accepting') || message.includes('profile visibility')) return 'This member is not accepting new conversations right now.';
  if (message.includes('cannot start') || message.includes('blocked')) return 'A conversation cannot be started with this member.';
  if (message.includes('network') || message.includes('fetch') || message.includes('offline')) return 'Connection problem. Check your internet and try again.';
  return 'Could not start this conversation. Please try again.';
}

function ActionCard({ icon, title, description, onPress, colors, spacing, radii, typography }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.82}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={description}
      style={{ flex: 1, minWidth: 138, minHeight: 112 }}
    >
      <GlassCard style={{ height: '100%', borderRadius: radii.lg }} contentStyle={{ flex: 1, padding: spacing.md, gap: spacing.xs }}>
        <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={20} color={colors.accent} />
        </View>
        <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 18 }]}>{description}</Text>
      </GlassCard>
    </TouchableOpacity>
  );
}

export default function DiscoverConnectScreen({ navigation }) {
  const { colors, spacing, typography, radii, layout, mood } = useTheme();
  const [user, setUser] = useState(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [idQuery, setIdQuery] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [result, setResult] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [openingChat, setOpeningChat] = useState(false);
  const [chatError, setChatError] = useState('');
  const requestEpoch = useRef(0);
  const screenActive = useRef(false);
  const openingChatRef = useRef(false);
  const lookupRef = useRef(false);
  const liveReady = BACKEND_ENABLED && SUPABASE_ENABLED;
  const canLookup = liveReady && Boolean(user?.id) && !loadingUser;

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((value) => { if (active) setUser(value); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setLoadingUser(false); });
    return () => { active = false; };
  }, []);

  useFocusEffect(useCallback(() => {
    screenActive.current = true;
    requestEpoch.current += 1;
    return () => {
      screenActive.current = false;
      requestEpoch.current += 1;
      setIdQuery('');
      setResult(null);
      setLookupError('');
      setChatError('');
      setLookingUp(false);
      setOpeningChat(false);
      openingChatRef.current = false;
      lookupRef.current = false;
    };
  }, []));

  const lookupById = useCallback(async () => {
    if (!canLookup || lookupRef.current || openingChatRef.current) return;
    if (!/^\d{10}$/.test(idQuery)) {
      setLookupError('Enter all 10 digits of the ZannyChat ID. You can paste the ID here.');
      setResult(null);
      return;
    }
    const epoch = requestEpoch.current;
    lookupRef.current = true;
    setLookingUp(true);
    setLookupError('');
    setChatError('');
    setResult(null);
    try {
      const profiles = await lookupPublicProfileByZannyChatId(idQuery);
      if (!screenActive.current || requestEpoch.current !== epoch) return;
      setResult(Array.isArray(profiles) && profiles.length ? profiles[0] : null);
      if (!Array.isArray(profiles) || profiles.length === 0) {
        setLookupError('No visible account was found. Check the ID or ask the person to share it again.');
      }
    } catch (error) {
      if (!screenActive.current || requestEpoch.current !== epoch) return;
      setLookupError(safeLookupError(error));
    } finally {
      if (screenActive.current && requestEpoch.current === epoch) {
        lookupRef.current = false;
        setLookingUp(false);
      }
    }
  }, [idQuery, canLookup]);

  const startConversation = useCallback(async () => {
    if (!result?.id || openingChatRef.current || !screenActive.current) return;
    const epoch = requestEpoch.current;
    openingChatRef.current = true;
    setOpeningChat(true);
    setChatError('');
    try {
      const conversation = await createConversation(result.id, result);
      if (!screenActive.current || requestEpoch.current !== epoch) return;
      if (!conversation?.id) throw new Error('The conversation could not be opened. Please try again.');
      navigation.replace('Chat', { conversation });
    } catch (error) {
      if (screenActive.current && requestEpoch.current === epoch) {
        setChatError(safeConversationError(error));
        openingChatRef.current = false;
        setOpeningChat(false);
      }
    }
  }, [navigation, openingChat, result]);

  const shareMyId = useCallback(async () => {
    if (!user?.zannychatId) return;
    try {
      await Share.share({ message: 'Add me on ZannyChat with my ID: ' + user.zannychatId });
    } catch (_) {
      // Dismissing the native share sheet is not an error state.
    }
  }, [user?.zannychatId]);

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Header title="Discover & Connect" onBack={() => navigation.goBack()} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl || spacing.xl, gap: spacing.md, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }}
      >
        <GlassCard glow contentStyle={{ padding: spacing.md, gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <Knot size={46} signalColor={mood.signal} threadColor={mood.thread} strokeWidth={11} animated />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1.2 }]}>YOUR PEOPLE, YOUR WAY</Text>
              <Text style={[typography.heading, { color: colors.textPrimary, fontSize: 22 }]}>Every good connection starts somewhere.</Text>
            </View>
          </View>
          <Text style={[typography.body, { color: colors.textSecondary, lineHeight: 22 }]}>
            Find someone by their ZannyChat ID, meet face-to-face with a QR code, or choose which contacts you want to check. You stay in control.
          </Text>
        </GlassCard>

        <GlassCard contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Ionicons name="id-card-outline" size={20} color={colors.accent} />
            <Text style={[typography.heading, { color: colors.textPrimary, flex: 1 }]}>Your ZannyChat identity</Text>
            {user?.zannychatId ? <Text style={[typography.caption, { color: colors.primary }]}>PERMANENT ID</Text> : null}
          </View>
          {loadingUser ? (
            <ActivityIndicator color={colors.primary} />
          ) : user?.zannychatId ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
              <Text selectable style={[typography.heading, { color: colors.textPrimary, fontSize: 24, letterSpacing: 2, flex: 1 }]}>{user.zannychatId}</Text>
              <TouchableOpacity onPress={shareMyId} accessibilityRole="button" accessibilityLabel="Share my ZannyChat ID" style={{ minHeight: 48, minWidth: 48, paddingHorizontal: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.xs }}>
                <Ionicons name="share-social-outline" size={17} color={colors.onPrimary} />
                <Text style={[typography.caption, { color: colors.onPrimary, fontWeight: '700' }]}>Share</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Text style={[typography.caption, { color: colors.textSecondary }]}>
              {liveReady ? 'Your permanent ID is not available yet. Reopen this screen after your profile finishes loading.' : 'Sign in to view and share your live ZannyChat identity.'}
            </Text>
          )}
          <TouchableOpacity onPress={() => navigation.navigate('QRContact')} accessibilityRole="button" accessibilityLabel="Open my ZannyChat QR code" style={{ minHeight: 48, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm }}>
            <Ionicons name="qr-code-outline" size={18} color={colors.accent} />
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>View or scan a QR code</Text>
            <Ionicons name="chevron-forward" size={17} color={colors.textSecondary} />
          </TouchableOpacity>
        </GlassCard>

        <GlassCard contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Ionicons name="search-outline" size={20} color={colors.accent} />
            <Text style={[typography.heading, { color: colors.textPrimary, flex: 1 }]}>Find by ZannyChat ID</Text>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
            Enter the exact 10-digit ID shared by the person. This is an exact lookup, not a public member list.
          </Text>
          <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, backgroundColor: colors.surface, paddingHorizontal: spacing.md }}>
            <TextInput
              value={idQuery}
              onChangeText={(value) => {
                setIdQuery(value.replace(/\D/g, '').slice(0, 10));
                setResult(null);
                setLookupError('');
                setChatError('');
              }}
              editable={canLookup && !lookingUp && !openingChat}
              maxLength={10}
              keyboardType="default"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              returnKeyType="search"
              onSubmitEditing={lookupById}
              placeholder="Enter 10-digit ID"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel="Ten-digit ZannyChat ID"
              style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1, minWidth: 0, paddingVertical: spacing.sm, letterSpacing: 1.4 }]}
            />
            {idQuery.length > 0 ? (
              <TouchableOpacity onPress={() => { setIdQuery(''); setResult(null); setLookupError(''); }} accessibilityRole="button" accessibilityLabel="Clear ZannyChat ID" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={lookupById}
            disabled={!canLookup || idQuery.length !== 10 || lookingUp || openingChat}
            accessibilityRole="button"
            accessibilityLabel="Find this ZannyChat member"
            accessibilityState={{ disabled: !canLookup || idQuery.length !== 10 || lookingUp || openingChat, busy: lookingUp }}
            style={{ minHeight: 50, borderRadius: radii.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm, opacity: !canLookup || idQuery.length !== 10 || lookingUp || openingChat ? 0.55 : 1 }}
          >
            {lookingUp ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name="search" size={18} color={colors.onPrimary} />}
            <Text style={[typography.bodyStrong, { color: colors.onPrimary }]}>{lookingUp ? 'Finding member…' : 'Find member'}</Text>
          </TouchableOpacity>
          {!canLookup ? <Text style={[typography.caption, { color: colors.textSecondary }]}>{liveReady ? 'Sign in to search real ZannyChat members.' : 'A connected account and live backend are required for real member lookup.'}</Text> : null}
          {lookupError ? <Text accessibilityRole="alert" style={[typography.caption, { color: colors.danger, lineHeight: 19 }]}>{lookupError}</Text> : null}
          {result ? (
            <GlassCard style={{ borderColor: colors.border, borderWidth: 1 }} contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <Avatar name={result.name || 'ZannyChat member'} color={result.avatarColor} imageUrl={result.avatarUrl} online={result.online} size={52} />
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <Text numberOfLines={1} style={[typography.bodyStrong, { color: colors.textPrimary }]}>{result.name || 'ZannyChat member'}</Text>
                  {result.username ? <Text numberOfLines={1} style={[typography.caption, { color: colors.textSecondary }]}>@{String(result.username).replace(/^@/, '')}</Text> : null}
                  {result.status ? <Text numberOfLines={2} style={[typography.caption, { color: colors.textSecondary }]}>{result.status}</Text> : null}
                </View>
                <View style={{ borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
                  <Text style={[typography.caption, { color: colors.primary }]}>FOUND</Text>
                </View>
              </View>
              <TouchableOpacity onPress={startConversation} disabled={openingChat} accessibilityRole="button" accessibilityLabel={'Message ' + (result.name || 'ZannyChat member')} accessibilityState={{ disabled: openingChat, busy: openingChat }} style={{ minHeight: 48, borderRadius: radii.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm, opacity: openingChat ? 0.6 : 1 }}>
                {openingChat ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.onPrimary} />}
                <Text style={[typography.bodyStrong, { color: colors.onPrimary }]}>{openingChat ? 'Opening conversation…' : 'Message'}</Text>
              </TouchableOpacity>
              {chatError ? <Text accessibilityRole="alert" style={[typography.caption, { color: colors.danger }]}>{chatError}</Text> : null}
            </GlassCard>
          ) : null}
        </GlassCard>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <ActionCard icon="qr-code-outline" title="Connect by QR" description="Scan a member's personal code." onPress={() => navigation.navigate('QRContact')} colors={colors} spacing={spacing} radii={radii} typography={typography} />
          <ActionCard icon="people-outline" title="Phone contacts" description="Choose specific numbers to check." onPress={() => navigation.navigate('ContactDiscovery')} colors={colors} spacing={spacing} radii={radii} typography={typography} />
        </View>

        <TouchableOpacity onPress={() => navigation.navigate('NewChat')} activeOpacity={0.82} accessibilityRole="button" accessibilityLabel="Search people by name or username" style={{ minHeight: 62, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="people-circle-outline" size={22} color={colors.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Search people by name</Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>Browse visible profiles and existing conversations</Text>
          </View>
          <Ionicons name="chevron-forward" size={19} color={colors.textSecondary} />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
