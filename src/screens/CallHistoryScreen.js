import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Header from '../components/Header';
import Avatar from '../components/Avatar';
import GlassCard from '../components/GlassCard';
import { useTheme } from '../theme/ThemeContext';
import { getCallUserId, hideCallHistory, listCallHistory, listScheduledCalls, createScheduledCall, respondToScheduledCall, cancelScheduledCall, startScheduledCall } from '../services/calls';
import { fetchContacts, lookupPublicProfileByZannyChatId } from '../services/api';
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

function groupCallHistoryRows(rows) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const groups = [];
  const byLabel = new Map();
  for (const call of rows) {
    const date = new Date(call.created_at);
    const day = new Date(date);
    day.setHours(0, 0, 0, 0);
    const difference = Number.isFinite(day.getTime()) ? Math.round((today.getTime() - day.getTime()) / 86400000) : 8;
    const label = difference === 0 ? 'Today' : difference === 1 ? 'Yesterday' : difference >= 2 && difference <= 7 ? 'Previous 7 days' : 'Earlier';
    if (!byLabel.has(label)) {
      const group = { label, calls: [] };
      byLabel.set(label, group);
      groups.push(group);
    }
    byLabel.get(label).calls.push(call);
  }
  return groups.flatMap((group) => [
    { id: 'history-group:' + group.label, kind: 'header', title: group.label },
    ...group.calls.map((call) => ({
      id: 'history-call:' + (call.isGroupCall ? 'group:' : 'direct:') + call.id,
      kind: 'call',
      call,
    })),
  ]);
}

function deviceTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) { return 'UTC'; }
}
function formatScheduledTime(call) {
  try { return new Date(call.startsAt).toLocaleString(undefined, { timeZone: call.timeZone, dateStyle: 'full', timeStyle: 'short' }); }
  catch (_) { return new Date(call.startsAt).toLocaleString(); }
}

export default function CallHistoryScreen({ navigation, route }) {
  const { colors, spacing, typography, radii, layout } = useTheme();
  const [calls, setCalls] = useState([]);
  const [userId, setUserId] = useState(null);
  const [historyFilter, setHistoryFilter] = useState('all');
  const [activeSection, setActiveSection] = useState(route?.params?.initialSection === 'schedule' ? 'schedule' : 'call');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [deletingCallId, setDeletingCallId] = useState(null);
  const [selectedCall, setSelectedCall] = useState(null);
  const [scheduledCalls, setScheduledCalls] = useState([]);
  const [scheduleContacts, setScheduleContacts] = useState([]);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleCallType, setScheduleCallType] = useState('audio');
  const [scheduleDate, setScheduleDate] = useState(() => { const d = new Date(Date.now() + 3600000); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); });
  const [scheduleTime, setScheduleTime] = useState(() => { const d = new Date(Date.now() + 3600000); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); });
  const [scheduleDuration, setScheduleDuration] = useState(60);
  const [scheduleSearch, setScheduleSearch] = useState('');
  const [selectedInviteeIds, setSelectedInviteeIds] = useState([]);
  const [creatingSchedule, setCreatingSchedule] = useState(false);
  const [scheduleActionId, setScheduleActionId] = useState(null);
  const [keypadValue, setKeypadValue] = useState('');
  const [keypadResults, setKeypadResults] = useState([]);
  const [keypadLoading, setKeypadLoading] = useState(false);
  const [keypadError, setKeypadError] = useState('');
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
      setSelectedCall(null);
    };
  }, [load]));


  const loadScheduleData = useCallback(async () => {
    setScheduleLoading(true); setScheduleError('');
    try {
      const user = await getCallUserId();
      const [callsResult, contactsResult] = await Promise.allSettled([listScheduledCalls(), fetchContacts()]);
      if (await getCallUserId() !== user) return;
      if (callsResult.status === 'rejected') throw callsResult.reason;
      setScheduledCalls(callsResult.value);
      if (contactsResult.status === 'fulfilled') setScheduleContacts(contactsResult.value || []);
      else setScheduleError('The contact directory could not be loaded.');
    } catch (e) { setScheduleError(e?.message || 'Scheduled calls could not be loaded.'); }
    finally { setScheduleLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => {
    if (route?.params?.initialSection === 'schedule') {
      setActiveSection('schedule');
      navigation.setParams({ initialSection: undefined, scheduledCallId: undefined });
    }
    return undefined;
  }, [navigation, route?.params?.initialSection]));

  useFocusEffect(useCallback(() => {
    if (activeSection !== 'schedule') return undefined;
    loadScheduleData();
    return undefined;
  }, [activeSection, loadScheduleData]));

  const visibleScheduleContacts = scheduleContacts.filter((contact) => {
    const query = scheduleSearch.trim().toLowerCase();
    return !query || [contact.name, contact.username].some((value) => String(value || '').toLowerCase().includes(query));
  }).slice(0, 30);
  const toggleScheduleInvitee = (id) => setSelectedInviteeIds((current) => current.includes(id)
    ? current.filter((value) => value !== id) : current.length < 15 ? [...current, id] : current);

  const submitScheduledCall = async () => {
    const localStart = new Date(`${scheduleDate}T${scheduleTime}:00`);
    if (!Number.isFinite(localStart.getTime()) || localStart.getTime() < Date.now() + 300000) {
      showAppAlert('Choose a later time', 'Scheduled calls must start at least five minutes from now.'); return;
    }
    setCreatingSchedule(true);
    try {
      await createScheduledCall({ title: scheduleTitle.trim() || 'Scheduled call', callType: scheduleCallType,
        startsAt: localStart.toISOString(), timeZone: deviceTimeZone(), durationMinutes: scheduleDuration, inviteeIds: selectedInviteeIds });
      setScheduleTitle(''); setSelectedInviteeIds([]); setScheduleSearch('');
      await loadScheduleData();
      showAppAlert('Call scheduled', 'Invitations and reminders are queued. Nobody will be called automatically.');
    } catch (e) { showAppAlert('Could not schedule call', e?.message || 'Check the time and selected contacts.'); }
    finally { setCreatingSchedule(false); }
  };

  const respondScheduledCall = async (call, status) => {
    setScheduleActionId(call.id);
    try { await respondToScheduledCall(call.id, status); await loadScheduleData(); }
    catch (e) { showAppAlert('Invitation update failed', e?.message || 'Please try again.'); }
    finally { setScheduleActionId(null); }
  };
  const enterScheduledCall = async (call) => {
    if (!call?.id || !['organizer', 'accepted'].includes(call.myStatus)) return;
    setScheduleActionId(call.id);
    try {
      const result = await startScheduledCall(call.id);
      if (!result?.conversationId || !result?.roomId) throw new Error('The shared call room could not be prepared.');
      navigation.navigate('GroupCall', {
        conversationId: result.conversationId,
        roomId: result.roomId,
        connection: result.connection || null,
        conversationName: result.conversationName || call.title || 'Scheduled call',
        callType: result.callType || call.callType,
      });
    } catch (error) {
      showAppAlert('Could not enter scheduled call', error?.message || 'The call may not be ready yet. Refresh and try again.');
    } finally {
      setScheduleActionId(null);
    }
  };

  const removeScheduledCall = async (call) => {
    const confirmed = await confirmAction({ title: 'Cancel scheduled call?', message: 'Invitees will be notified and pending reminders will stop.', confirmText: 'Cancel call' });
    if (!confirmed) return;
    setScheduleActionId(call.id);
    try { await cancelScheduledCall(call.id); await loadScheduleData(); }
    catch (e) { showAppAlert('Could not cancel call', e?.message || 'Please try again.'); }
    finally { setScheduleActionId(null); }
  };

  const lookupZannyChatId = async () => {
    const query = keypadValue.trim();
    if (!/^\d{10}$/.test(query)) { setKeypadError('Enter all 10 digits of the ZannyChat ID.'); return; }
    setKeypadLoading(true); setKeypadError(''); setKeypadResults([]);
    try { setKeypadResults(await lookupPublicProfileByZannyChatId(query)); }
    catch (error) { setKeypadError(error?.message || 'ZannyChat ID lookup failed.'); }
    finally { setKeypadLoading(false); }
  };
  const appendKeypadDigit = (digit) => { setKeypadError(''); setKeypadResults([]); setKeypadValue((current) => (current + digit).slice(0, 10)); };
  const deleteKeypadDigit = () => { setKeypadError(''); setKeypadResults([]); setKeypadValue((current) => current.slice(0, -1)); };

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
  const groupedHistoryRows = groupCallHistoryRows(filteredCalls);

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
      setSelectedCall((current) => current?.id === item.id ? null : current);
    } catch (e) {
      showAppAlert('Could not delete call record', e?.message || 'Please try again.');
    } finally {
      setDeletingCallId(null);
    }
  };

  const redialCall = (item, peerId, callType) => {
    setSelectedCall(null);
    if (item.isGroupCall) {
      if (!item.conversation_id) {
        showAppAlert('Group conversation unavailable', 'This history record no longer links to its group conversation.');
        return;
      }
      try {
        navigation.navigate('GroupCall', { conversationId: item.conversation_id, conversationName: item.participantName || 'Group', callType });
      } catch (error) {
        showAppAlert('Could not open group call', error?.message || 'Please open the group conversation and try again.');
      }
      return;
    }
    if (!peerId) {
      showAppAlert('Contact unavailable', 'This call record no longer has a contact to call.');
      return;
    }
    try {
      navigation.navigate('NewChat', { callType, directoryFilter: 'all', targetUserId: peerId });
    } catch (error) {
      showAppAlert('Could not open contact', error?.message || 'Please open the contact directory and try again.');
    }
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
        data={groupedHistoryRows}
        keyExtractor={(item) => item.id}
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
        renderItem={({ item: row }) => {
          if (row.kind === 'header') return <Text style={[typography.small, { color: colors.textSecondary, fontWeight: '800', letterSpacing: 1.1, paddingHorizontal: spacing.xs, paddingTop: spacing.xs }]}>{row.title}</Text>;
          const item = row.call;
          const missed = isMissedCall(item);
            const peerUserId = item.direction === 'incoming' ? item.caller_id : item.callee_id;
            const label = getCallHistoryLabel(item, userId);
            const isVideo = item.call_type === 'video';
            const kind = isVideo ? 'Video call' : 'Audio call';
            const callAccent = missed ? colors.danger : colors.accent || colors.primary;
            return (
              <GlassCard key={item.id} tintAlpha={0.28} noPadding>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm }}>
                  <TouchableOpacity onPress={() => setSelectedCall(item)} accessibilityRole="button" accessibilityLabel={'View call details with ' + (item.participantName || 'contact')} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                    <Avatar name={item.participantName} color={item.avatarColor || colors.primary} imageUrl={item.participantAvatarUrl} size={50} />
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>{item.participantName || 'ZannyChat contact'}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 }}>
                        <Ionicons name={isVideo ? 'videocam-outline' : 'call-outline'} size={14} color={callAccent} />
                        <Text style={[typography.caption, { color: callAccent, flexShrink: 1 }]} numberOfLines={1}>{label} · {kind}</Text>
                      </View>
                      <Text style={[typography.small, { color: colors.textSecondary }]} numberOfLines={1}>{formatDate(item.created_at)}{item.durationSeconds ? ` · ${formatDuration(item.durationSeconds)}` : ''}</Text>
                    </View>
                  </TouchableOpacity>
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
<ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
              contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: spacing.md, paddingBottom: 110, gap: spacing.md }}>
              <GlassCard glow tintAlpha={0.34} contentStyle={{ padding: spacing.lg, gap: spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: hexToRgba(colors.primary, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="calendar" size={22} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.title, { color: colors.textPrimary }]}>Schedule a call</Text>
                    <Text style={[typography.small, { color: colors.textSecondary }]}>Set a time. Everyone joins when ready.</Text>
                  </View>
                </View>
                <TextInput value={scheduleTitle} onChangeText={setScheduleTitle} placeholder="Call title (optional)" placeholderTextColor={colors.textSecondary}
                  maxLength={80} style={{ minHeight: 48, borderRadius: 13, paddingHorizontal: spacing.md, color: colors.textPrimary, backgroundColor: hexToRgba(colors.primary, 0.07), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.18) }} />
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  {['audio', 'video'].map((kind) => {
                    const selected = scheduleCallType === kind;
                    return <TouchableOpacity key={kind} onPress={() => setScheduleCallType(kind)} accessibilityRole="radio" accessibilityLabel={kind === 'audio' ? 'Schedule audio call' : 'Schedule video call'} accessibilityState={{ checked: selected }}
                      style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: selected ? colors.primary : hexToRgba(colors.primary, 0.2), backgroundColor: selected ? hexToRgba(colors.primary, 0.16) : 'transparent', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
                      <Ionicons name={kind === 'audio' ? 'call-outline' : 'videocam-outline'} size={17} color={selected ? colors.primary : colors.textSecondary} />
                      <Text style={[typography.bodyStrong, { color: selected ? colors.primary : colors.textSecondary }]}>{kind === 'audio' ? 'Audio' : 'Video'}</Text>
                    </TouchableOpacity>;
                  })}
                </View>
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.small, { color: colors.textSecondary, marginBottom: 6 }]}>Date</Text>
                    <TextInput value={scheduleDate} onChangeText={setScheduleDate} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textSecondary}
                      keyboardType="numbers-and-punctuation" style={{ minHeight: 46, borderRadius: 12, paddingHorizontal: spacing.sm, color: colors.textPrimary, backgroundColor: hexToRgba(colors.primary, 0.07), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.18) }} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.small, { color: colors.textSecondary, marginBottom: 6 }]}>Start time</Text>
                    <TextInput value={scheduleTime} onChangeText={setScheduleTime} placeholder="HH:mm" placeholderTextColor={colors.textSecondary}
                      keyboardType="numbers-and-punctuation" style={{ minHeight: 46, borderRadius: 12, paddingHorizontal: spacing.sm, color: colors.textPrimary, backgroundColor: hexToRgba(colors.primary, 0.07), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.18) }} />
                  </View>
                </View>
                <Text style={[typography.small, { color: colors.textSecondary }]}>Your device time zone: {deviceTimeZone()}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Duration</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[30, 60, 90].map((minutes) => <TouchableOpacity key={minutes} onPress={() => setScheduleDuration(minutes)} accessibilityRole="radio" accessibilityLabel={minutes + ' minute call duration'} accessibilityState={{ checked: scheduleDuration === minutes }}
                      style={{ minWidth: 48, minHeight: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: scheduleDuration === minutes ? hexToRgba(colors.primary, 0.2) : hexToRgba(colors.primary, 0.06), borderWidth: 1, borderColor: scheduleDuration === minutes ? colors.primary : 'transparent' }}>
                      <Text style={[typography.small, { color: scheduleDuration === minutes ? colors.primary : colors.textSecondary, fontWeight: '700' }]}>{minutes}m</Text>
                    </TouchableOpacity>)}
                  </View>
                </View>
                <View style={{ gap: spacing.xs }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Invite people <Text style={{ color: colors.textSecondary }}>({selectedInviteeIds.length}/15)</Text></Text>
                  <TextInput value={scheduleSearch} onChangeText={setScheduleSearch} placeholder="Search your existing connections" placeholderTextColor={colors.textSecondary}
                    style={{ minHeight: 44, borderRadius: 12, paddingHorizontal: spacing.md, color: colors.textPrimary, backgroundColor: hexToRgba(colors.primary, 0.07), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.18) }} />
                  {visibleScheduleContacts.slice(0, 8).map((contact) => {
                    const selected = selectedInviteeIds.includes(contact.id);
                    return <TouchableOpacity key={contact.id} onPress={() => toggleScheduleInvitee(contact.id)} accessibilityRole="checkbox" accessibilityLabel={'Invite ' + (contact.name || contact.username || 'member')} accessibilityState={{ checked: selected }}
                      style={{ minHeight: 48, paddingHorizontal: spacing.sm, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: selected ? hexToRgba(colors.primary, 0.12) : 'transparent' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{contact.name || contact.username || 'ZannyChat member'}</Text>
                        {contact.username ? <Text style={[typography.small, { color: colors.textSecondary }]}>@{contact.username}</Text> : null}
                      </View>
                      <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={selected ? colors.primary : colors.textSecondary} />
                    </TouchableOpacity>;
                  })}
                  {scheduleLoading && !scheduleContacts.length ? <ActivityIndicator color={colors.primary} /> : !scheduleLoading && !visibleScheduleContacts.length ? <Text style={[typography.small, { color: colors.textSecondary }]}>No matching existing connections. Invitees must be in your contact directory and allow calls.</Text> : null}
                </View>
                <TouchableOpacity onPress={submitScheduledCall} disabled={creatingSchedule} accessibilityRole="button" accessibilityLabel="Create scheduled call"
                  style={{ minHeight: 50, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm, opacity: creatingSchedule ? 0.65 : 1 }}>
                  {creatingSchedule ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="calendar-outline" size={18} color="#FFFFFF" />}
                  <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>{creatingSchedule ? 'Scheduling…' : 'Schedule call'}</Text>
                </TouchableOpacity>
                <Text style={[typography.small, { color: colors.textSecondary, textAlign: 'center' }]}>Invitations and reminders are sent as push notifications. No automatic calls.</Text>
              </GlassCard>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Upcoming calls</Text>
                <TouchableOpacity onPress={loadScheduleData} accessibilityRole="button" accessibilityLabel="Refresh scheduled calls">
                  <Ionicons name="refresh" size={18} color={colors.primary} />
                </TouchableOpacity>
              </View>
              {scheduleError ? <Text style={[typography.small, { color: colors.danger || colors.primary }]}>{scheduleError}</Text> : null}
              {scheduleLoading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.lg }} /> : null}
              {!scheduleLoading && !scheduledCalls.length ? <GlassCard contentStyle={{ padding: spacing.lg, alignItems: 'center', gap: spacing.xs }}>
                <Ionicons name="calendar-clear-outline" size={28} color={colors.textSecondary} />
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Nothing scheduled yet</Text>
                <Text style={[typography.small, { color: colors.textSecondary, textAlign: 'center' }]}>Your upcoming calls and invitations will appear here.</Text>
              </GlassCard> : null}
              {scheduledCalls.map((call) => (
                <GlassCard key={call.id} contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
                    <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: hexToRgba(colors.primary, 0.14), alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={call.callType === 'video' ? 'videocam-outline' : 'call-outline'} size={19} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{call.title}</Text>
                      <Text style={[typography.small, { color: colors.textSecondary }]}>{formatScheduledTime(call)}</Text>
                      <Text style={[typography.small, { color: colors.textSecondary }]}>{call.callType === 'video' ? 'Video' : 'Audio'} · {call.invitees?.length || 0} invitees · {call.durationMinutes} min</Text>
                    </View>
                    <Text style={[typography.small, { color: call.myStatus === 'invited' ? colors.accent || colors.primary : colors.textSecondary, fontWeight: '700' }]}>{call.myStatus === 'organizer' ? 'Host' : call.myStatus === 'invited' ? 'Invited' : call.myStatus === 'accepted' ? 'Accepted' : 'Declined'}</Text>
                  </View>
                  {(() => {
                    const hasAcceptedInvitee = (call.invitees || []).some((invitee) => invitee.status === 'accepted');
                    const startsAt = Date.parse(call.startsAt);
                    const startWindowOpen = Number.isFinite(startsAt)
                      && Date.now() >= startsAt - 15 * 60 * 1000
                      && Date.now() <= startsAt + (Number(call.durationMinutes) || 60) * 60 * 1000;
                    const canEnter = ['organizer', 'accepted'].includes(call.myStatus) && hasAcceptedInvitee && startWindowOpen;
                    return canEnter ? (
                      <TouchableOpacity onPress={() => enterScheduledCall(call)} disabled={scheduleActionId === call.id}
                        accessibilityRole="button" accessibilityLabel={(call.myStatus === 'organizer' ? 'Start' : 'Join') + ' scheduled call ' + call.title}
                        style={{ minHeight: 46, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm }}>
                        {scheduleActionId === call.id ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="enter-outline" size={18} color="#FFFFFF" />}
                        <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>{call.myStatus === 'organizer' ? 'Start call' : 'Join call'}</Text>
                      </TouchableOpacity>
                    ) : null;
                  })()}
                  {call.myStatus === 'invited' ? <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <TouchableOpacity onPress={() => respondScheduledCall(call, 'accepted')} disabled={scheduleActionId === call.id} accessibilityRole="button" accessibilityLabel={'Accept invitation to ' + call.title} style={{ flex: 1, minHeight: 40, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={[typography.small, { color: '#FFFFFF', fontWeight: '700' }]}>Accept</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => respondScheduledCall(call, 'declined')} disabled={scheduleActionId === call.id} accessibilityRole="button" accessibilityLabel={'Decline invitation to ' + call.title} style={{ flex: 1, minHeight: 40, borderRadius: 11, borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.3), alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={[typography.small, { color: colors.textPrimary, fontWeight: '700' }]}>Decline</Text>
                    </TouchableOpacity>
                  </View> : call.myStatus === 'organizer' && !call.startedAt ? <TouchableOpacity onPress={() => removeScheduledCall(call)} disabled={scheduleActionId === call.id} accessibilityRole="button" accessibilityLabel={'Cancel scheduled call ' + call.title} style={{ alignSelf: 'flex-end', paddingHorizontal: spacing.md, minHeight: 36, borderRadius: 10, justifyContent: 'center', borderWidth: 1, borderColor: hexToRgba(colors.danger || colors.primary, 0.3) }}>
                    <Text style={[typography.small, { color: colors.danger || colors.primary, fontWeight: '700' }]}>Cancel call</Text>
                  </TouchableOpacity> : null}
                </GlassCard>
              ))}
            </ScrollView>
          ) : (
<ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
              contentContainerStyle={{ width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center', padding: spacing.md, paddingBottom: 110, gap: spacing.md }}>
              <GlassCard glow tintAlpha={0.34} contentStyle={{ padding: spacing.lg, alignItems: 'center', gap: spacing.md }}>
                <View style={{ width: 52, height: 52, borderRadius: 17, backgroundColor: hexToRgba(colors.primary, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="keypad-outline" size={26} color={colors.primary} />
                </View>
                <Text style={[typography.title, { color: colors.textPrimary }]}>Connect by ZannyChat ID</Text>
                <Text style={[typography.small, { color: colors.textSecondary, textAlign: 'center' }]}>Enter a member’s 10-digit ZannyChat ID. Only profiles visible to you can appear.</Text>
                <TextInput value={keypadValue} onChangeText={(value) => { setKeypadError(''); setKeypadResults([]); setKeypadValue(value.replace(/\D/g, '').slice(0, 10)); }} editable={false} showSoftInputOnFocus={false}
                  placeholder="10-digit ZannyChat ID" placeholderTextColor={colors.textSecondary} keyboardType="number-pad"
                  accessibilityLabel="10-digit ZannyChat ID" style={{ width: '100%', minHeight: 52, borderRadius: 14, paddingHorizontal: spacing.md, textAlign: 'center', color: colors.textPrimary, fontSize: 18, fontWeight: '700', letterSpacing: 1, backgroundColor: hexToRgba(colors.primary, 0.08), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.25) }} />
                <View style={{ width: '100%', maxWidth: 270, gap: spacing.sm }}>
                  {['1,2,3', '4,5,6', '7,8,9'].map((row) => <View key={row} style={{ flexDirection: 'row', gap: spacing.sm }}>
                    {row.split(',').map((digit) => <TouchableOpacity key={digit} onPress={() => appendKeypadDigit(digit)} accessibilityRole="button" accessibilityLabel={'Enter ' + digit}
                      style={{ flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.08), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.16) }}>
                      <Text style={[typography.title, { color: colors.textPrimary }]}>{digit}</Text>
                    </TouchableOpacity>)}
                  </View>)}
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={{ flex: 1 }} />
                    <TouchableOpacity onPress={() => appendKeypadDigit('0')} accessibilityRole="button" accessibilityLabel="Enter zero"
                      style={{ flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.08), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.16) }}>
                      <Text style={[typography.title, { color: colors.textPrimary }]}>0</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={deleteKeypadDigit} accessibilityRole="button" accessibilityLabel="Delete last digit"
                      style={{ flex: 1, minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.08), borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.16) }}>
                      <Ionicons name="backspace-outline" size={21} color={colors.textSecondary} />
                    </TouchableOpacity>
                  </View>
                </View>
                {keypadError ? <Text style={[typography.small, { color: colors.danger || colors.primary }]}>{keypadError}</Text> : null}
                <TouchableOpacity onPress={lookupZannyChatId} disabled={keypadLoading || keypadValue.trim().length !== 10} accessibilityRole="button" accessibilityLabel="Search ZannyChat ID"
                  style={{ width: '100%', minHeight: 48, borderRadius: 14, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, opacity: keypadLoading || keypadValue.trim().length !== 10 ? 0.55 : 1 }}>
                  {keypadLoading ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="search" size={18} color="#FFFFFF" />}
                  <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>{keypadLoading ? 'Searching…' : 'Find ZannyChat ID'}</Text>
                </TouchableOpacity>
                <Text style={[typography.small, { color: colors.textSecondary, textAlign: 'center' }]}>External phone-number dialling is not supported. Calls use your existing secure ZannyChat audio/video flow.</Text>
              </GlassCard>
              {keypadResults.map((profile) => (
                <GlassCard key={profile.id} contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                    <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: hexToRgba(colors.primary, 0.16), alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={[typography.bodyStrong, { color: colors.primary }]}>{String(profile.name || profile.username || 'Z').slice(0, 1).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{profile.name || profile.username || 'ZannyChat member'}</Text>
                      {profile.username ? <Text style={[typography.small, { color: colors.textSecondary }]}>@{profile.username}</Text> : null}
                      <Text style={[typography.small, { color: colors.textSecondary }]}>Matched ZannyChat ID · {keypadValue}</Text>
                    </View>
                    <Ionicons name="shield-checkmark-outline" size={19} color={colors.accent || colors.primary} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <TouchableOpacity onPress={() => navigation.navigate('NewChat', { callType: 'audio', directoryFilter: 'all', targetUserId: profile.id })} accessibilityRole="button" accessibilityLabel={'Audio call ' + (profile.username || profile.name)}
                      style={{ flex: 1, minHeight: 40, borderRadius: 11, backgroundColor: hexToRgba(colors.primary, 0.15), alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
                      <Ionicons name="call-outline" size={16} color={colors.primary} /><Text style={[typography.small, { color: colors.primary, fontWeight: '700' }]}>Audio</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => navigation.navigate('NewChat', { callType: 'video', directoryFilter: 'all', targetUserId: profile.id })} accessibilityRole="button" accessibilityLabel={'Video call ' + (profile.username || profile.name)}
                      style={{ flex: 1, minHeight: 40, borderRadius: 11, backgroundColor: hexToRgba(colors.accent || colors.primary, 0.15), alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
                      <Ionicons name="videocam-outline" size={16} color={colors.accent || colors.primary} /><Text style={[typography.small, { color: colors.accent || colors.primary, fontWeight: '700' }]}>Video</Text>
                    </TouchableOpacity>
                  </View>
                </GlassCard>
              ))}
              {!keypadLoading && keypadValue.trim().length === 10 && !keypadError && !keypadResults.length ? <GlassCard contentStyle={{ padding: spacing.md, alignItems: 'center' }}>
                <Text style={[typography.small, { color: colors.textSecondary }]}>No visible ZannyChat profile matched that ID.</Text>
              </GlassCard> : null}
            </ScrollView>
          )}
        </View>
      )}
      <Modal visible={Boolean(selectedCall)} transparent animationType="fade" onRequestClose={() => setSelectedCall(null)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: spacing.md, backgroundColor: 'rgba(3, 6, 22, 0.76)' }}>
          {selectedCall ? (
            <GlassCard glow tintAlpha={0.42} contentStyle={{ padding: spacing.lg, gap: spacing.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[typography.small, { color: colors.primary, fontWeight: '800', letterSpacing: 1.1 }]}>CALL DETAILS</Text>
                  <Text style={[typography.title, { color: colors.textPrimary }]}>Connection summary</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedCall(null)} accessibilityRole="button" accessibilityLabel="Close call details" style={{ width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: hexToRgba(colors.primary, 0.12) }}>
                  <Ionicons name="close" size={21} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Avatar name={selectedCall.participantName} color={selectedCall.avatarColor || colors.primary} imageUrl={selectedCall.participantAvatarUrl} size={54} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{selectedCall.participantName || 'ZannyChat contact'}</Text>
                  <Text style={[typography.small, { color: colors.textSecondary }]}>{getCallHistoryLabel(selectedCall, userId)}</Text>
                </View>
              </View>
              <View style={{ borderRadius: 15, backgroundColor: hexToRgba(colors.primary, 0.07), padding: spacing.md, gap: spacing.sm }}>
                {[
                  ['Call type', selectedCall.isGroupCall ? 'Group call' : selectedCall.call_type === 'video' ? 'Video call' : 'Audio call'],
                  ['Direction', selectedCall.direction === 'incoming' ? 'Incoming' : 'Outgoing'],
                  ['Date and time', formatDate(selectedCall.created_at)],
                  ['Duration', formatDuration(selectedCall.durationSeconds) || 'Not connected'],
                  ['Outcome', isMissedCall(selectedCall) ? 'Missed' : selectedCall.status === 'declined' ? 'Declined' : selectedCall.status === 'ringing' ? 'Unanswered' : 'Completed'],
                ].map(([label, value]) => (
                  <View key={label} style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md }}>
                    <Text style={[typography.small, { color: colors.textSecondary }]}>{label}</Text>
                    <Text style={[typography.small, { color: colors.textPrimary, fontWeight: '700', textAlign: 'right', flex: 1 }]}>{value}</Text>
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <TouchableOpacity onPress={() => redialCall(selectedCall, selectedCall.direction === 'incoming' ? selectedCall.caller_id : selectedCall.callee_id, 'audio')} accessibilityRole="button" accessibilityLabel={selectedCall.isGroupCall ? 'Start group audio call again' : 'Call this contact again'} style={{ flex: 1, minHeight: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, backgroundColor: hexToRgba(colors.primary, 0.16) }}>
                  <Ionicons name="call" size={17} color={colors.primary} />
                  <Text style={[typography.small, { color: colors.primary, fontWeight: '800' }]}>Call back</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => redialCall(selectedCall, selectedCall.direction === 'incoming' ? selectedCall.caller_id : selectedCall.callee_id, 'video')} accessibilityRole="button" accessibilityLabel={selectedCall.isGroupCall ? 'Start group video call again' : 'Video call this contact again'} style={{ flex: 1, minHeight: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, backgroundColor: hexToRgba(colors.accent || colors.primary, 0.16) }}>
                  <Ionicons name="videocam" size={17} color={colors.accent || colors.primary} />
                  <Text style={[typography.small, { color: colors.accent || colors.primary, fontWeight: '800' }]}>Video</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity onPress={() => removeCall(selectedCall)} accessibilityRole="button" accessibilityLabel="Delete this call record" style={{ minHeight: 40, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[typography.small, { color: colors.danger, fontWeight: '700' }]}>Delete call record</Text>
              </TouchableOpacity>
            </GlassCard>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}
