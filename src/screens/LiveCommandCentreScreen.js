import React from 'react';
import { SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';

const GROUPS = [
  { title: 'Go live & create', items: [
    ['LivePreflight', 'Start a LIVE', 'camera-outline', 'Prepare your camera, microphone and broadcast.'],
    ['LiveCreatorStudio', 'Creator Studio', 'videocam-outline', 'Manage broadcasts and replay operations.'],
    ['LivePresentationStudio', 'Presentation Studio', 'easel-outline', 'Present local files through an active screen-share session.'],
    ['LiveEvents', 'Events Centre', 'calendar-outline', 'Schedule, invite and manage LIVE events.'],
    ['LiveReplayLibrary', 'Replay Library', 'play-circle-outline', 'Review recordings and replay availability.'],
    ['LiveHighlightsStudio', 'Highlights & Clips', 'bookmark-outline', 'Save and revisit timecoded moments from your LIVE replays.'],
  ]},
  { title: 'Audience & community', items: [
    ['LiveLeaderboard', 'Creator leaderboard', 'trophy-outline', 'Explore privacy-filtered creator rankings.'],
    ['LiveModeration', 'Moderation', 'shield-checkmark-outline', 'Manage participants and room safety.'],
    ['LiveReports', 'Safety reports', 'flag-outline', 'Review LIVE reports where authorised.'],
    ['LiveAudienceInteraction', 'Audience interaction', 'chatbox-ellipses-outline', 'Create polls and review audience results in an active LIVE.'],
  ]},
  { title: 'Growth & finance', items: [
    ['LiveAnalytics', 'Creator analytics', 'analytics-outline', 'Review verified creator impact metrics.'],
    ['LiveCreatorPartnerships', 'Creator partnerships', 'briefcase-outline', 'Build and share your creator media kit.'],
    ['LiveGiftStore', 'Gift Store', 'gift-outline', 'Explore gifts and send them during a LIVE.'],
    ['LiveMyGifts', 'My Gifts', 'gift-outline', 'Review gifts sent and received.'],
    ['LiveWallet', 'Sparks wallet', 'wallet-outline', 'Manage Sparks and verified purchases.'],
    ['LiveTransactions', 'Transactions', 'receipt-outline', 'Review purchase and gift records.'],
    ['LivePaymentResolution', 'Payment support', 'help-circle-outline', 'Review payment status and receipts.'],
    ['LiveCreatorEarnings', 'Creator earnings', 'trending-up-outline', 'Review eligible creator earnings.'],
    ['LiveCreatorPayout', 'Creator payouts', 'cash-outline', 'Manage payout verification and requests.'],
  ]},
  { title: 'Preferences', items: [
    ['LiveLanguageAccessibility', 'Accessibility & language', 'accessibility-outline', 'Review language support and accessible LIVE controls.'],
    ['LiveSettings', 'LIVE settings', 'options-outline', 'Set defaults for future broadcasts.'],
  ]},
];

export default function LiveCommandCentreScreen({ navigation, route }) {
  const { colors, typography } = useTheme();
  const streamId = route?.params?.streamId || null;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '900' }}>Creator Command Centre</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Your LIVE operations, community and growth workspace.</Text></View>
        </View>
        <View style={{ padding: 19, borderRadius: 22, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface }}>
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 }}>CROWN AURORA · LIVE OPERATIONS</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 21, fontWeight: '900', marginTop: 8 }}>One place to run your LIVE presence.</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21, marginTop: 7 }}>Open the dedicated workspace for each creator task. Every destination keeps its own permissions and server-authoritative data.</Text>
          <TouchableOpacity onPress={() => navigation.navigate('LivePreflight')} accessibilityRole="button" accessibilityLabel="Prepare a new LIVE broadcast" style={{ marginTop: 15, minHeight: 48, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}><Ionicons name="radio-outline" size={18} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', fontWeight: '900' }}>Prepare a new LIVE</Text></TouchableOpacity>
        </View>
        {GROUPS.map((group) => (
          <View key={group.title} style={{ gap: 10 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '900' }}>{group.title}</Text>
            {group.items.map(([routeName, title, icon, description]) => {
              const requiresStreamContext = routeName === 'LiveModeration' || routeName === 'LiveReports' || routeName === 'LiveAudienceInteraction';
              const disabled = requiresStreamContext && !streamId;
              return (
              <TouchableOpacity key={routeName} disabled={disabled} onPress={() => navigation.navigate(routeName, streamId ? { streamId } : undefined)} accessibilityRole="button" accessibilityLabel={'Open ' + title} accessibilityState={{ disabled }}
                style={{ minHeight: 76, padding: 13, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: disabled ? 0.48 : 1 }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={20} color={colors.primary} /></View>
                <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>{title}</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{disabled ? 'Open this workspace from an active LIVE session.' : description}</Text></View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            );
            })}
          </View>
        ))}
        <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', lineHeight: 19 }]}>Some controls appear only when your account and current LIVE role are authorised. A navigation link never grants permissions.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}