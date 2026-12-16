import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Header from '../components/Header';
import Avatar from '../components/Avatar';
import GlassCard from '../components/GlassCard';
import { useTheme } from '../theme/ThemeContext';
import { getCallUserId, hideCallHistory, listCallHistory } from '../services/calls';
import { getCallHistoryLabel } from '../utils/callHistory';
import { hexToRgba } from '../utils/color';
import { confirmAction, showAppAlert } from '../utils/appDialogs';

function formatDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Date unavailable';
}
function formatDuration(seconds) {
  if (!seconds) return '';
  const minutes = Math.floor(seconds / 60), remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export default function CallHistoryScreen({ navigation }) {
  const { colors, spacing, typography, radii, layout } = useTheme();
  const [calls, setCalls] = useState([]);
  const [userId, setUserId] = useState(null);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [activeSection, setActiveSection] = useState('call');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [deletingCallId, setDeletingCallId] = useState(null);
  const historyRequestIdRef = useRef(0);
  const screenFocusedRef = useRef(false);
  const load = useCallback(async (refresh = false) => {
    const requestId = ++historyRequestIdRef.current;
    if (refresh) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const currentUserId = await getCallUserId();
      const history = await listCallHistory();
      const verifiedUserId = await getCallUserId();
      if (verifiedUserId !== currentUserId) return;
      if (screenFocusedRef.current && requestId === historyRequestIdRef.current) {
        setCalls(history);
        setUserId(currentUserId);
      }
    } catch (e) {
      if (screenFocusedRef.current && requestId === historyRequestIdRef.current) setError(e?.message || 'Call history could not be loaded.');
    } finally {
      if (screenFocusedRef.current && requestId === historyRequestIdRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);
  useFocusEffect(useCallback(() => {
    screenFocusedRef.current = true;
    load();
    return () => {
      screenFocusedRef.current = false;
      historyRequestIdRef.current += 1;
    };
  }, [load]));


  const isMissedCall = (item) => item.status === 'missed' || (item.status === 'ringing' && Number.isFinite(Date.parse(item.expires_at)) && Date.parse(item.expires_at) <= Date.now());
  const missedCount = calls.filter(isMissedCall).length;
  const filteredCalls = calls.filter((item) => {
    const query = searchQuery.trim().toLowerCase();
    if (query && !String(item.participantName || '').toLowerCase().includes(query)) return false;
    if (historyFilter === 'missed') return isMissedCall(item);
    if (historyFilter === 'incoming') return item.direction === 'incoming';
    if (historyFilter === 'outgoing') return item.direction === 'outgoing';
    if (historyFilter === 'video') return item.call_type === 'video';
    if (historyFilter === 'audio') return item.call_type !== 'video';
    if (historyFilter === 'group') return Boolean(item.isGroupCall);
    return true;
  });

  const removeCall = async (item) => {
    const confirmed = await confirmAction({
      title: 'Delete call record?',
      message: 'This removes the record from your call history only. The other participant keeps their copy.',
      confirmText: 'Delete',
    });
    if (!confirmed) return;
    setDeletingCallId(item.id);
    try {
      await hideCallHistory(item);
      setCalls((current) => current.filter((call) => !(call.id === item.id && Boolean(call.isGroupCall) === Boolean(item.isGroupCall))));
    } catch (e) {
      showAppAlert('Could not delete call record', e?.message || 'Please try again.');
    } finally {
      setDeletingCallId(null);
    }
  };

  const redialCall = (item, peerId, callType) => {
    if (item.isGroupCall) {
      navigation.navigate('GroupCall', {
        conversationId: item.conversation_id,
        conversationName: item.participantName || 'Group',
        callType,
      });
      return;
    }
    if (!peerId) {
      showAppAlert('Contact unavailable', 'This call record no longer has a contact to call.');
      return;
    }
    navigation.navigate('NewChat', {
      callType,
      directoryFilter: 'all',
      targetUserId: peerId,
    });
  };

  const actions = [
    { title: 'Audio', subtitle: 'Start a voice call', icon: 'call-outline', accent: colors.primary, action: () => navigation.navigate('NewChat', { callType: 'audio', directoryFilter: 'all' }) },
    { title: 'Video', subtitle: 'Face to face', icon: 'videocam-outline', accent: colors.accent || colors.primary, action: () => navigation.navigate('NewChat', { callType: 'video', directoryFilter: 'all' }) },
    { title: 'Favourites', subtitle: 'Your people', icon: 'star-outline', accent: colors.gold, action: () => navigation.navigate('NewChat', { directoryFilter: 'favorites', callType: null }) },
  ];

  const sections = [
    { key: 'call', label: 'Call', icon: 'call-outline' },
    { key: 'schedule', label: 'Schedule', icon: 'calendar-outline' },
    { key: 'keypad', label: 'Keypad', icon: 'keypad-outline' },
    { key: 'favorites', label: 'Favourites', icon: 'star-outline' },
  ];
  const openFavorites = () => navigation.navigate('NewChat', { directoryFilter: 'favorites', callType: null });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Header eyebrow="REAL-TIME CONNECTIONS" title="Calls" subtitle="Your moments, one connection away" />
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', marginHorizontal: spacing.md, marginTop: spacing.xs, marginBottom: spacing.sm, padding: 4, borderRadius: radii.lg || 18, backgroundColor: hexToRgba(colors.primary, 0.075), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.16), gap: 3 }}>
        {sections.map((section) => {
          const selected = activeSection === section.key;
          return <TouchableOpacity key={section.key} onPress={() => setActiveSection(section.key)} activeOpacity={0.82} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={`${section.label} calls section`} style={{ flex: 1, minWidth: 0, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: selected ? hexToRgba(colors.primary, 0.2) : 'transparent', borderWidth: selected ? 1 : 0, borderColor: hexToRgba(colors.primary, 0.32) }}>
            <Ionicons name={section.icon} size={17} color={selected ? colors.primary : colors.textSecondary} />
            <Text numberOfLines={1} style={[typography.small, { color: selected ? colors.primary : colors.textSecondary, fontWeight: selected ? '700' : '500', fontSize: 10 }]}>{section.label}</Text>
          </TouchableOpacity>;
        })}
      </View>
      {activeSection === 'call' ? <FlatList
        style={{ flex: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }}
        data={filteredCalls}
        keyExtractor={(item) => `${item.isGroupCall ? 'group' : 'direct'}:${item.id}`}
        showsVerticalScrollIndicator={false}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: 104, gap: spacing.lg, flexGrow: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }}
        ListHeaderComponent={<View style={{ gap: spacing.lg }}><View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Quick connect</Text>
            <Text style={[typography.small, { color: colors.textSecondary, letterSpacing: 0.8 }]}>START IN A TAP</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {actions.map((item) => (
              <TouchableOpacity
                key={item.title}
                onPress={item.action}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={item.title === 'Favourites' ? 'Open favourite contacts' : `Start ${item.title.toLowerCase()} call`}
                style={{ flex: 1, minWidth: 0 }}
              >
                <GlassCard glow={item.title === 'Video'} tintAlpha={0.34} contentStyle={{ padding: spacing.sm, minHeight: 116, justifyContent: 'space-between', gap: spacing.sm }}>
                  <View style={{ width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(item.accent, 0.16), borderWidth: 1, borderColor: hexToRgba(item.accent, 0.35) }}>
                    <Ionicons name={item.icon} size={21} color={item.accent} />
                  </View>
                  <View style={{ gap: 3, minWidth: 0 }}>
                    <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>{item.title}</Text>
                    <Text style={[typography.small, { color: colors.textSecondary }]} numberOfLines={2}>{item.subtitle}</Text>
                  </View>
                </GlassCard>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Recent calls</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Your call activity, kept in one place</Text>
            </View>
            <TouchableOpacity onPress={() => load(true)} disabled={refreshing || loading} accessibilityRole="button" accessibilityLabel="Refresh call history" style={{ width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.13), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.28) }}>
              {refreshing ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="refresh" size={19} color={colors.primary} />}
            </TouchableOpacity>
          </View>

          {error ? (
            <GlassCard tintAlpha={0.42}>
              <Text accessibilityRole="alert" style={[typography.body, { color: colors.danger }]}>{error}</Text>
              <TouchableOpacity onPress={() => load(true)} accessibilityRole="button" accessibilityLabel="Retry loading call history" style={{ minHeight: 48, justifyContent: 'center', marginTop: spacing.xs }}>
                <Text style={[typography.bodyStrong, { color: colors.primary }]}>Try again</Text>
              </TouchableOpacity>
            </GlassCard>
          ) : null}

          <View style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.md, marginTop: spacing.sm }}>
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
            <TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Find a person in your call history" placeholderTextColor={colors.textSecondary} accessibilityLabel="Search call history by contact name" returnKeyType="search" style={[typography.body, { color: colors.textPrimary, flex: 1, minWidth: 0, paddingVertical: spacing.sm, paddingLeft: spacing.sm }]} />
            {searchQuery ? <TouchableOpacity onPress={() => setSearchQuery('')} accessibilityRole="button" accessibilityLabel="Clear call history search" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close-circle" size={18} color={colors.textSecondary} /></TouchableOpacity> : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.sm }}>
            {[
              { value: 'all', label: 'All calls', count: calls.length },
              { value: 'missed', label: 'Missed', count: missedCount },
              { value: 'incoming', label: 'Incoming' },
              { value: 'outgoing', label: 'Outgoing' },
              { value: 'video', label: 'Video' },
              { value: 'audio', label: 'Audio' },
              { value: 'group', label: 'Group' },
            ].map((option) => {
              const selected = historyFilter === option.value;
              return (
                <TouchableOpacity key={option.value} onPress={() => setHistoryFilter(option.value)} accessibilityRole="radio" accessibilityLabel={`Show ${option.label.toLowerCase()} call history`} accessibilityState={{ checked: selected }} style={{ minHeight: 44, paddingHorizontal: spacing.md, borderRadius: 14, borderWidth: 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? hexToRgba(colors.primary, 0.18) : colors.surface, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
                  <Text style={[typography.caption, { color: selected ? colors.primary : colors.textSecondary, fontWeight: selected ? '900' : '700' }]}>{option.label}</Text>
                  {typeof option.count === 'number' ? <Text style={[typography.small, { color: selected ? colors.primary : colors.textSecondary, fontWeight: '800' }]}>{option.count}</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>
          {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} /> : null}</View></View>}
        renderItem={({ item }) => {
          const missed = isMissedCall(item);
            const peerUserId = item.direction === 'incoming' ? item.caller_id : item.callee_id;
            const label = getCallHistoryLabel(item, userId);
            const isVideo = item.call_type === 'video';
            const kind = isVideo ? 'Video call' : 'Audio call';
            const callAccent = missed ? colors.danger : colors.accent || colors.primary;
            return (
              <GlassCard key={item.id} tintAlpha={0.28} noPadding>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm }}>
                  <Avatar name={item.participantName} color={item.avatarColor || colors.primary} imageUrl={item.participantAvatarUrl} size={50} />
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>{item.participantName || 'ZannyChat contact'}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 }}>
                      <Ionicons name={isVideo ? 'videocam-outline' : 'call-outline'} size={14} color={callAccent} />
                      <Text style={[typography.caption, { color: callAccent, flexShrink: 1 }]} numberOfLines={1}>{label} · {kind}</Text>
                    </View>
                    <Text style={[typography.small, { color: colors.textSecondary }]} numberOfLines={1}>{formatDate(item.created_at)}{item.durationSeconds ? ` · ${formatDuration(item.durationSeconds)}` : ''}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <TouchableOpacity onPress={() => redialCall(item, peerUserId, 'audio')} accessibilityRole="button" accessibilityLabel={'Call ' + (item.participantName || 'contact') + ' again'} style={{ width: 48, height: 48, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.13) }}>
                      <Ionicons name="call" size={17} color={colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => redialCall(item, peerUserId, 'video')} accessibilityRole="button" accessibilityLabel={'Video call ' + (item.participantName || 'contact') + ' again'} style={{ width: 48, height: 48, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.accent || colors.primary, 0.13) }}>
                      <Ionicons name="videocam" size={17} color={colors.accent || colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => removeCall(item)} disabled={deletingCallId === item.id} accessibilityRole="button" accessibilityLabel={'Delete call record with ' + (item.participantName || 'contact')} accessibilityState={{ disabled: deletingCallId === item.id }} style={{ width: 48, height: 48, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.danger, 0.12) }}>
                      {deletingCallId === item.id ? <ActivityIndicator size="small" color={colors.danger} /> : <Ionicons name="trash-outline" size={17} color={colors.danger} />}
                    </TouchableOpacity>
                  </View>
                </View>
              </GlassCard>
            );
        }}
        ListEmptyComponent={!loading && !error ? <GlassCard glow tintAlpha={0.3} contentStyle={{ alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.sm }}>
              <View style={{ width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.15), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.32) }}>
                <Ionicons name="call-outline" size={30} color={colors.primary} />
              </View>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{calls.length > 0 ? 'No calls in this view' : 'Your next hello is one tap away'}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', maxWidth: 260 }]}>{calls.length > 0 ? 'Choose another filter to see more of your call history.' : 'Audio and video calls will appear here, including missed calls and call durations.'}</Text>
            </GlassCard> : null}
        ListFooterComponent={<View>{refreshing ? <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.md }} /> : null}
          {!loading && calls.length > 0 ? <Text style={[typography.small, { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs }]}>Deleting a record hides it only from your history</Text> : null}
        </View>}
      /> : (
        <View style={{ flex: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: spacing.md }}>
          {activeSection === 'favorites' ? (
            <GlassCard glow tintAlpha={0.36} contentStyle={{ alignItems: 'center', padding: spacing.xl, gap: spacing.md }}>
              <Ionicons name="star" size={38} color={colors.gold || colors.primary} />
              <Text style={[typography.title, { color: colors.textPrimary, textAlign: 'center' }]}>Your favourite people</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center' }]}>Keep your closest connections within reach. Your account-scoped favourites and their audio/video call actions are ready in your contact directory.</Text>
              <TouchableOpacity onPress={openFavorites} accessibilityRole="button" accessibilityLabel="Open favourite contacts" style={{ minHeight: 48, paddingHorizontal: spacing.lg, borderRadius: radii.lg || 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm }}>
                <Ionicons name="people-outline" size={18} color="#FFFFFF" />
                <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>Open favourite contacts</Text>
              </TouchableOpacity>
            </GlassCard>
          ) : activeSection === 'schedule' ? (
            <GlassCard glow tintAlpha={0.34} contentStyle={{ alignItems: 'center', padding: spacing.xl, gap: spacing.md }}>
              <Ionicons name="calendar-outline" size={38} color={colors.accent || colors.primary} />
              <Text style={[typography.title, { color: colors.textPrimary, textAlign: 'center' }]}>Make time to connect</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center' }]}>Secure scheduled calls, invitations, time-zone-aware reminders and rescheduling are being prepared. This section will activate when its persistent scheduling service is available.</Text>
              <Text style={[typography.small, { color: colors.primary, fontWeight: '700' }]}>Scheduling service not yet enabled</Text>
            </GlassCard>
          ) : (
            <GlassCard glow tintAlpha={0.34} contentStyle={{ alignItems: 'center', padding: spacing.xl, gap: spacing.md }}>
              <Ionicons name="keypad-outline" size={38} color={colors.primary} />
              <Text style={[typography.title, { color: colors.textPrimary, textAlign: 'center' }]}>Connect by ZannyChat ID</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center' }]}>A secure contact lookup keypad is planned here. External phone-number dialling is not supported by the current ZannyChat call service, so this screen will not pretend to place external calls.</Text>
              <TouchableOpacity onPress={() => navigation.navigate('NewChat', { directoryFilter: 'all', callType: null })} accessibilityRole="button" accessibilityLabel="Find a ZannyChat contact" style={{ minHeight: 48, paddingHorizontal: spacing.lg, borderRadius: radii.lg || 16, backgroundColor: hexToRgba(colors.primary, 0.15), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.3), alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm }}>
                <Ionicons name="search" size={18} color={colors.primary} />
                <Text style={[typography.bodyStrong, { color: colors.primary }]}>Find a ZannyChat contact</Text>
              </TouchableOpacity>
            </GlassCard>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}
