import React, { useCallback, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { confirmAction, showAppAlert } from '../utils/appDialogs';
import { deleteLiveHighlight, getLiveHighlights } from '../services/liveHighlightsService';

function timecode(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
function Surface({ children, colors, style }) {
  return <View style={[{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 15 }, style]}>{children}</View>;
}
export default function LiveHighlightsStudioScreen({ navigation }) {
  const { colors, typography } = useTheme();
  const [highlights, setHighlights] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await getLiveHighlights();
      setHighlights(Array.isArray(result?.highlights) ? result.highlights : []);
    } catch (err) { setError(err?.message || 'Your saved LIVE highlights could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));

  const remove = async (item) => {
    const confirmed = await confirmAction({ title: 'Delete saved highlight?', message: 'This removes the timecoded marker. The original replay is not changed.', confirmText: 'Delete' });
    if (!confirmed || busy) return;
    setBusy(item.id); setError('');
    try { await deleteLiveHighlight(item.id); await load(); }
    catch (err) { setError(err?.message || 'The highlight could not be deleted.'); }
    finally { setBusy(''); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 15 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '900' }}>Highlights & Clips Studio</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Your saved moments from LIVE replays.</Text></View>
          <TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Refresh saved highlights" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="refresh" size={19} color={colors.primary} /></TouchableOpacity>
        </View>
        <Surface colors={colors} style={{ borderColor: colors.primary }}>
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 }}>TIME-CODED HIGHLIGHTS</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '900', marginTop: 6 }}>Keep the moments that matter.</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 5 }}>Save private start/end markers from your existing replay. These markers do not duplicate or upload video. Standalone clip rendering and export are not enabled yet.</Text>
          <TouchableOpacity onPress={() => navigation.navigate('LiveReplayLibrary')} accessibilityRole="button" accessibilityLabel="Open LIVE replay library" style={{ minHeight: 43, justifyContent: 'center', marginTop: 8 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Open Replay Library →</Text></TouchableOpacity>
        </Surface>
        {error ? <Surface colors={colors}><Text accessibilityRole="alert" style={{ color: colors.danger || '#D65A72' }}>{error}</Text></Surface> : null}
        {loading ? <View style={{ padding: 30, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, marginTop: 8 }}>Loading saved moments…</Text></View>
          : highlights.length === 0 ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>No highlights saved yet</Text><Text style={{ color: colors.textSecondary, marginTop: 5, lineHeight: 20 }}>Open one of your completed replays, mark a start and end point, then save the moment here.</Text></Surface>
          : highlights.map((item) => <Surface key={item.id} colors={colors}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="bookmark-outline" size={20} color={colors.primary} /></View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '900', fontSize: 16 }}>{item.title}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>{item.streamTitle || 'LIVE replay'}</Text>
                <Text style={{ color: colors.primary, fontWeight: '900', marginTop: 3 }}>{timecode(item.startSeconds)} – {timecode(item.endSeconds)} · {Math.max(0, item.endSeconds - item.startSeconds)} sec</Text>
              </View>
              <View style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 9, backgroundColor: item.available ? colors.primary + '18' : colors.background }}><Text style={{ color: item.available ? colors.primary : colors.textSecondary, fontSize: 10, fontWeight: '900' }}>{item.available ? 'READY' : 'EXPIRED'}</Text></View>
            </View>
            {item.available ? <TouchableOpacity onPress={() => navigation.navigate('LiveReplay', { replayId: item.replayId, replay: { id: item.replayId, creatorId: item.creatorId, streamTitle: item.streamTitle, durationSeconds: item.durationSeconds, status: item.replayStatus }, startSeconds: item.startSeconds })} accessibilityRole="button" accessibilityLabel={'Play highlight ' + item.title} style={{ minHeight: 44, marginTop: 13, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 }}><Ionicons name="play" size={15} color={colors.onPrimary || '#FFFFFF'} /><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>Play this moment</Text></TouchableOpacity>
              : <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 10 }]}>The source replay is no longer available. You can remove this marker.</Text>}
            <TouchableOpacity onPress={() => remove(item)} disabled={Boolean(busy)} accessibilityRole="button" accessibilityLabel={'Delete highlight ' + item.title} style={{ minHeight: 40, alignItems: 'center', justifyContent: 'center', marginTop: 4, opacity: busy ? 0.45 : 1 }}><Text style={{ color: colors.danger, fontWeight: '800' }}>{busy === item.id ? 'Deleting…' : 'Delete marker'}</Text></TouchableOpacity>
          </Surface>)}
      </ScrollView>
    </SafeAreaView>
  );
}