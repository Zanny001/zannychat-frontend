import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StatusBar, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { backendFetch } from '../services/backendClient';
import { createLiveHighlight } from '../services/liveHighlightsService';
import { getCurrentUser } from '../services/api';
import { supabase, SUPABASE_ENABLED } from '../services/supabaseClient';
import { useTheme } from '../theme/ThemeContext';
import LivePremiumHeader from '../components/LivePremiumHeader';
import { hexToRgba } from '../utils/color';
import { confirmAction, showAppAlert } from '../utils/appDialogs';

export default function LiveReplayScreen({ route, navigation }) {
  const { colors, typography, resolvedMode } = useTheme();
  const replay = route.params?.replay;
  const replayId = replay?.id || route.params?.replayId;
  const [playbackUrl, setPlaybackUrl] = useState(null);
  const [currentUserId, setCurrentUserId] = useState(null);
  const currentUserIdRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [highlightStart, setHighlightStart] = useState(null);
  const [highlightEnd, setHighlightEnd] = useState(null);
  const [highlightTitle, setHighlightTitle] = useState('');
  const [highlightBusy, setHighlightBusy] = useState(false);
  const [highlightError, setHighlightError] = useState('');
  const [highlightNotice, setHighlightNotice] = useState('');
  const requestedStartSeconds = Number(route.params?.startSeconds);
  const player = useVideoPlayer(null, (instance) => {
    instance.loop = false;
    instance.muted = false;
  });

  useEffect(() => {
    if (SUPABASE_ENABLED && supabase?.auth?.onAuthStateChange) {
      // Supabase emits INITIAL_SESSION through this same listener, making it
      // the single source of truth for both initial identity and later changes.
      // Avoid racing a separate getCurrentUser request against a SIGNED_IN event.
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        const nextUserId = session?.user?.id || null;
        if (currentUserIdRef.current === nextUserId) return;
        currentUserIdRef.current = nextUserId;
        // Stop and hide any previous account's signed playback URL immediately.
        player.pause();
        setPlaybackUrl(null);
        setError(nextUserId ? '' : 'Sign in to access this LIVE replay.');
        setLoading(Boolean(nextUserId));
        setCurrentUserId(nextUserId);
      });
      return () => data?.subscription?.unsubscribe?.();
    }

    // Mock mode has no Supabase auth event source.
    let active = true;
    getCurrentUser().then((user) => {
      if (!active) return;
      const userId = user?.id || null;
      currentUserIdRef.current = userId;
      setCurrentUserId(userId);
    }).catch(() => {
      if (!active) return;
      currentUserIdRef.current = null;
      setCurrentUserId(null);
    });
    return () => { active = false; };
  }, [player]);

  useEffect(() => {
    let active = true;
    const loadPlayback = async () => {
      if (!currentUserId) {
        setPlaybackUrl(null);
        setError('Sign in to access this LIVE replay.');
        setLoading(false);
        return;
      }
      if (!replayId) {
        setError('This replay is unavailable.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setPlaybackUrl(null);
      player.pause();
      setError('');
      try {
        const result = await backendFetch(`/live/replays/${replayId}/playback`);
        if (!active) return;
        if (!result?.url) throw new Error('The replay link could not be created.');
        await player.replaceAsync({ uri: result.url });
        if (!active) return;
        if (Number.isFinite(requestedStartSeconds) && requestedStartSeconds > 0) {
          const replayDuration = Number(replay?.durationSeconds);
          player.seekTo(Number.isFinite(replayDuration) && replayDuration > 0 ? Math.min(requestedStartSeconds, replayDuration) : requestedStartSeconds);
        }
        setPlaybackUrl(result.url);
        if (Platform.OS !== 'web') player.play();
      } catch (e) {
        if (active) {
          setPlaybackUrl(null);
          setError(e?.message || 'The replay could not be loaded.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadPlayback();
    return () => {
      active = false;
      player.pause();
    };
  }, [replayId, attempt, player, currentUserId, requestedStartSeconds, replay?.durationSeconds]);

  const canCreateHighlight = Boolean(replay?.creatorId && replay.creatorId === currentUserId && replay.status === 'ready' && playbackUrl && !error);
  const formatTimecode = (value) => {
    if (value === null || value === undefined) return '--:--';
    const seconds = Math.max(0, Math.floor(Number(value) || 0));
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  };
  const markHighlightPoint = (kind) => {
    const position = Math.floor(Number(player.currentTime));
    if (!Number.isFinite(position) || position < 0) {
      setHighlightError('The replay position is not available yet. Start playback and try again.');
      return;
    }
    setHighlightError(''); setHighlightNotice('');
    if (kind === 'start') setHighlightStart(position);
    else setHighlightEnd(position);
  };
  const saveHighlight = async () => {
    const duration = Number(replay?.durationSeconds || player.duration);
    if (!replayId || highlightStart === null || highlightEnd === null || highlightEnd <= highlightStart || highlightEnd - highlightStart > 60 || (Number.isFinite(duration) && duration > 0 && highlightEnd > duration)) {
      setHighlightError('Mark a valid start and end range of up to 60 seconds.');
      return;
    }
    if (!highlightTitle.trim()) { setHighlightError('Give this highlight a short title.'); return; }
    setHighlightBusy(true); setHighlightError(''); setHighlightNotice('');
    try {
      await createLiveHighlight({ replayId, title: highlightTitle.trim(), startSeconds: highlightStart, endSeconds: highlightEnd });
      setHighlightNotice('Highlight saved to your studio.');
      setHighlightStart(null); setHighlightEnd(null); setHighlightTitle('');
    } catch (err) { setHighlightError(err?.message || 'The highlight could not be saved.'); }
    finally { setHighlightBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar barStyle={resolvedMode === 'dark' ? 'light-content' : 'dark-content'} />
      <LivePremiumHeader
        navigation={navigation}
        eyebrow="ZANNYCHAT · LIVE ARCHIVE"
        backLabel="Go back from LIVE replay"
        title={replay?.streamTitle || 'LIVE replay'}
        subtitle="Secure creator recording · seven-day expiry"
        icon="play-circle-outline"
        onRefresh={() => setAttempt((value) => value + 1)}
        refreshLabel="Refresh LIVE replay link"
        trailing={replay?.creatorId && replay.creatorId === currentUserId ? (
          <TouchableOpacity onPress={async () => {
            const confirmed = await confirmAction({ title: 'Delete LIVE replay?', message: 'This permanently deletes the saved video.', confirmText: 'Delete' });
            if (!confirmed) return;
            try {
              await backendFetch('/live/replays/' + encodeURIComponent(replayId), { method: 'DELETE' });
              navigation.goBack();
            } catch (e) {
              showAppAlert('Could not delete replay', e?.message || 'Please try again.');
            }
          }} accessibilityRole="button" accessibilityLabel="Delete this LIVE replay" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.danger + '55' }}>
            <Ionicons name="trash-outline" size={19} color={colors.danger} />
          </TouchableOpacity>
        ) : null}
/>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 22, gap: 18 }}>
        {playbackUrl && !error ? (
          <VideoView
            player={player}
            style={{ width: '100%', maxWidth: 720, maxHeight: 405, alignSelf: 'center', aspectRatio: 16 / 9, borderRadius: 20, overflow: 'hidden', backgroundColor: '#08080C' }}
            nativeControls
            contentFit="contain"
          />
        ) : (
          <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', padding: 30, minHeight: 250, borderRadius: 24, backgroundColor: colors.surface, borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.25), gap: 4 }}>
            {loading ? <ActivityIndicator size="large" color={colors.accent} /> : <Ionicons name="play-circle-outline" size={52} color={colors.accent} />}
            <Text style={[typography.bodyStrong, { color: colors.textPrimary, marginTop: 8 }]}>{loading ? 'Preparing your replay' : 'Replay unavailable'}</Text>
            {!!error && <Text accessibilityRole="alert" style={[typography.body, { color: colors.textPrimary, textAlign: 'center', marginTop: 14 }]}>{error}</Text>}
            {!loading && <TouchableOpacity onPress={() => setAttempt((value) => value + 1)} accessibilityRole="button" accessibilityLabel="Retry LIVE replay playback" style={{ minHeight: 48, marginTop: 16, paddingHorizontal: 18, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primary }}>
              <Text style={[typography.bodyStrong, { color: colors.onPrimary }]}>Try again</Text>
            </TouchableOpacity>}
          </View>
        )}
        {canCreateHighlight ? (
          <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, gap: 10 }}>
            <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 }}>HIGHLIGHTS & CLIPS STUDIO</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '900' }}>Save a memorable moment</Text>
            <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 19 }]}>Mark a start and end point while watching. Each saved marker can cover up to 60 seconds of this replay.</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity onPress={() => markHighlightPoint('start')} accessibilityRole="button" accessibilityLabel="Mark highlight start at current replay position" style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Start · {formatTimecode(highlightStart)}</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => markHighlightPoint('end')} accessibilityRole="button" accessibilityLabel="Mark highlight end at current replay position" style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.textPrimary, fontWeight: '800' }}>End · {formatTimecode(highlightEnd)}</Text></TouchableOpacity>
            </View>
            <TextInput value={highlightTitle} onChangeText={setHighlightTitle} maxLength={80} placeholder="Name this moment…" placeholderTextColor={colors.textSecondary} accessibilityLabel="Highlight title" style={{ minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, paddingHorizontal: 12 }} />
            {highlightError ? <Text accessibilityRole="alert" style={{ color: colors.danger }}>{highlightError}</Text> : null}
            {highlightNotice ? <Text style={{ color: colors.primary, fontWeight: '800' }}>{highlightNotice}</Text> : null}
            <TouchableOpacity onPress={saveHighlight} disabled={highlightBusy || !highlightTitle.trim() || highlightStart === null || highlightEnd === null || highlightEnd <= highlightStart || highlightEnd - highlightStart > 60} accessibilityRole="button" accessibilityLabel="Save timecoded LIVE highlight" style={{ minHeight: 46, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: highlightBusy || !highlightTitle.trim() || highlightStart === null || highlightEnd === null || highlightEnd <= highlightStart || highlightEnd - highlightStart > 60 ? 0.45 : 1 }}><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>{highlightBusy ? 'Saving highlight…' : 'Save highlight marker'}</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => navigation.navigate('LiveHighlightsStudio')} accessibilityRole="button" accessibilityLabel="Open Highlights and Clips Studio" style={{ minHeight: 38, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Open Highlights Studio</Text></TouchableOpacity>
            <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 18 }]}>This saves private timecodes only. It does not create a new video file; clip rendering/export is not enabled yet.</Text>
          </View>
        ) : null}
        <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 14, backgroundColor: hexToRgba(colors.primary, 0.08), borderWidth: 1, borderColor: colors.border }}>
          <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} />
          <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]}>Secure replay · audience access rules apply · seven-day expiry</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
