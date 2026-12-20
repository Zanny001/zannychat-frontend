import React, { useCallback, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, Share, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import GlassCard from '../components/GlassCard';
import { backendFetch } from '../services/backendClient';
import { useTheme } from '../theme/ThemeContext';

function metric(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.floor(number).toLocaleString() : '—';
}
export default function LiveCreatorPartnershipsScreen({ navigation }) {
  const { colors, spacing, typography } = useTheme();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await backendFetch('/live/creators/me/profile');
      setSummary(result || null);
    } catch (err) {
      setError(err?.message || 'Your creator media kit is temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));

  const profile = summary?.profile || {};
  const impact = summary?.impact || {};
  const streams = summary?.streams || {};
  const replays = summary?.replays || {};
  const shareMediaKit = async () => {
    if (!summary || sharing) return;
    setSharing(true);
    const message = [
      'ZannyChat LIVE Creator Media Kit',
      'Creator: ' + (profile.name || 'LIVE Creator'),
      'Followers: ' + metric(summary.followers),
      'Creator impact score: ' + metric(impact.impact_score),
      'Audience reactions: ' + metric(impact.total_reactions),
      'Unique supporters: ' + metric(impact.unique_supporters),
      'LIVE broadcasts: ' + metric(streams.total),
      'Ready replays: ' + metric(replays.ready),
      '',
      'Metrics supplied by the ZannyChat LIVE creator profile.',
    ].join('\n');
    try { await Share.share({ title: 'ZannyChat LIVE Creator Media Kit', message }); }
    catch (err) { setError(err?.message || 'The media kit could not be shared.'); }
    finally { setSharing(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl || 34, gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '900' }}>Creator Partnerships</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Build and share your LIVE creator media kit.</Text></View>
        </View>
        {loading ? <View style={{ padding: 36, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 9 }]}>Preparing your creator media kit…</Text></View>
          : error ? <GlassCard contentStyle={{ padding: 18, gap: 10 }}><Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text><TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Retry loading creator media kit" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Try again</Text></TouchableOpacity></GlassCard>
          : !summary ? <GlassCard contentStyle={{ padding: 20, gap: 8 }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Media kit unavailable</Text><Text style={{ color: colors.textSecondary }}>Creator metrics are not available yet.</Text></GlassCard>
          : <>
            <GlassCard glow contentStyle={{ padding: 20, gap: 12 }}>
              <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.3 }}>CROWN AURORA · CREATOR PROFILE</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '900' }}>{profile.name || 'LIVE Creator'}</Text>
              <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>A shareable snapshot of your audience, community impact and LIVE activity.</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
                {[
                  ['Followers', summary.followers],
                  ['Impact score', impact.impact_score],
                  ['Reactions', impact.total_reactions],
                  ['Supporters', impact.unique_supporters],
                  ['Broadcasts', streams.total],
                  ['Ready replays', replays.ready],
                ].map(([label, value]) => <View key={label} style={{ width: '48%', flexGrow: 1, minWidth: 120, padding: 13, borderRadius: 14, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}><Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '900' }}>{metric(value)}</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>{label}</Text></View>)}
              </View>
              <TouchableOpacity onPress={shareMediaKit} disabled={sharing} accessibilityRole="button" accessibilityLabel="Share creator media kit" style={{ minHeight: 50, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, opacity: sharing ? 0.6 : 1 }}><Ionicons name="share-social-outline" size={18} color={colors.onPrimary || '#FFFFFF'} /><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>{sharing ? 'Preparing share…' : 'Share my media kit'}</Text></TouchableOpacity>
            </GlassCard>
            <GlassCard contentStyle={{ padding: 17, gap: 8 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '900', fontSize: 17 }}>Partnership readiness</Text>
              <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>Your creator metrics can be shared with potential collaborators. Brand discovery, campaign negotiation, contract signing and sponsorship payouts are not enabled in this release; this screen does not imply that a brand deal exists or has been approved.</Text>
              <TouchableOpacity onPress={() => navigation.navigate('LiveAnalytics')} accessibilityRole="button" accessibilityLabel="Review full creator analytics" style={{ minHeight: 45, borderRadius: 13, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 6 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Review full creator analytics</Text></TouchableOpacity>
            </GlassCard>
          </>}
      </ScrollView>
    </SafeAreaView>
  );
}