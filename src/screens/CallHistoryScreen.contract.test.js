import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const callsScreen = fs.readFileSync(new URL('./CallHistoryScreen.js', import.meta.url), 'utf8');
const newChatScreen = fs.readFileSync(new URL('./NewChatScreen.js', import.meta.url), 'utf8');
const callsService = fs.readFileSync(new URL('../services/calls.js', import.meta.url), 'utf8');

test('Calls screen exposes audio, video, and favourites quick actions', () => {
  assert.ok(callsScreen.includes("navigation.navigate('NewChat', { callType: 'audio', directoryFilter: 'all' })"));
  assert.ok(callsScreen.includes("navigation.navigate('NewChat', { callType: 'video', directoryFilter: 'all' })"));
  assert.ok(callsScreen.includes("navigation.navigate('NewChat', { directoryFilter: 'favorites', callType: null })"));
});

test('quick actions have accessible labels and button roles', () => {
  assert.ok(callsScreen.includes("accessibilityLabel={item.title === 'Favourites' ? 'Open favourite contacts'"));
  assert.ok(callsScreen.includes('accessibilityRole="button"'));
});

test('contact selection starts the requested audio or video call', () => {
  assert.ok(newChatScreen.includes("requestedCallType === 'audio' || requestedCallType === 'video'"));
  assert.ok(newChatScreen.includes('conversationId: conversation.id'));
  assert.ok(newChatScreen.includes('calleeId: contact.id'));
  assert.ok(newChatScreen.includes('callType: requestedCallType'));
  assert.ok(newChatScreen.includes("navigation.navigate('OutgoingCall'"));
});

test('directory filter follows navigation parameters when the screen is reused', () => {
  assert.ok(newChatScreen.includes("['all', 'online', 'favorites'].includes(route?.params?.directoryFilter)"));
  assert.ok(newChatScreen.includes('useState(initialDirectoryFilter)'));
  assert.ok(newChatScreen.includes('setDirectoryFilter(requestedFilter)'));
  assert.ok(newChatScreen.includes('setOnlineOnly(false)'));
  assert.ok(newChatScreen.includes('[route?.params?.directoryFilter]'));
});

test('quick actions clear stale call and filter parameters', () => {
  assert.ok(callsScreen.includes("callType: 'audio', directoryFilter: 'all'"));
  assert.ok(callsScreen.includes("callType: 'video', directoryFilter: 'all'"));
  assert.ok(callsScreen.includes("directoryFilter: 'favorites', callType: null"));
});


test('upgraded one-to-one calls appear only once as conference history', () => {
  assert.ok(callsService.includes('expires_at,group_room_id'));
  assert.ok(callsService.includes('rows.filter((row) => !row.group_room_id).map((row) => {'));
});

test('call history uses a virtualized list with stable direct and group call keys', () => {
  assert.ok(callsScreen.includes('<FlatList'));
  assert.ok(callsScreen.includes('data={groupedHistoryRows}'));
  assert.ok(callsScreen.includes('keyExtractor='));
  assert.ok(callsScreen.includes('renderItem='));
  assert.ok(!callsScreen.includes('filteredCalls.map('));
});

test('quick-connect cards use a more compact premium footprint', () => {
  assert.ok(callsScreen.includes('minHeight: 116'));
  assert.ok(callsScreen.includes('START IN A TAP'));
});

test('call history offers live filters for missed, direction and media type', () => {
  for (const value of ['all', 'missed', 'incoming', 'outgoing', 'video', 'audio']) {
    assert.ok(callsScreen.includes(`value: '${value}'`), value);
  }
  assert.ok(callsScreen.includes('const missedCount = calls.filter(isMissedCall).length'));
  assert.ok(callsScreen.includes('count: calls.length'));
  assert.ok(callsScreen.includes('count: missedCount'));
});

test('call history filters preserve safe expired-ringing missed-call detection and empty states', () => {
  assert.ok(callsScreen.includes("item.status === 'ringing' && Number.isFinite(Date.parse(item.expires_at)) && Date.parse(item.expires_at) <= Date.now()"));
  assert.ok(callsScreen.includes("item.direction === 'incoming'"));
  assert.ok(callsScreen.includes("item.direction === 'outgoing'"));
  assert.ok(callsScreen.includes("item.call_type === 'video'"));
  assert.ok(callsScreen.includes("calls.length > 0 ? 'No calls in this view'"));
});

test('call history filters are accessible selectable controls', () => {
  assert.ok(callsScreen.includes('accessibilityRole="radio"'));
  assert.ok(callsScreen.includes('accessibilityState={{ checked: selected }}'));
  assert.ok(callsScreen.includes('minHeight: 44'));
});

test('call history supports accessible contact-name search and a one-tap clear action', () => {
  assert.ok(callsScreen.includes('const [searchQuery, setSearchQuery] = useState(\'\')'));
  assert.ok(callsScreen.includes('Search call history by contact name'));
  assert.ok(callsScreen.includes('String(item.participantName || \'\').toLowerCase().includes(query)'));
  assert.ok(callsScreen.includes('accessibilityLabel="Clear call history search"'));
  assert.ok(callsScreen.includes('data={groupedHistoryRows}'));
});

test('call history adds a dedicated group-call filter without changing direct call filters', () => {
  assert.ok(callsScreen.includes("if (historyFilter === 'group') return Boolean(item.isGroupCall)"));
  assert.ok(callsScreen.includes("{ value: 'group', label: 'Group' }"));
  assert.ok(callsScreen.includes("item.isGroupCall"));
  for (const value of ['all', 'missed', 'incoming', 'outgoing', 'video', 'audio']) {
    assert.ok(callsScreen.includes("value: '" + value + "'"), value);
  }
});


test('call history discards stale requests after the screen loses focus', () => {
  assert.ok(callsScreen.includes('const historyRequestIdRef = useRef(0)'));
  assert.ok(callsScreen.includes('const screenFocusedRef = useRef(false)'));
  assert.ok(callsScreen.includes('requestId === historyRequestIdRef.current'));
  assert.ok(callsScreen.includes('screenFocusedRef.current = false'));
  assert.ok(callsScreen.includes('historyRequestIdRef.current += 1'));
});

test('call history never publishes rows fetched for a previous signed-in account', () => {
  assert.ok(callsService.includes('if (await getCallUserId() !== userId) return []'));
});

test('direct redial refuses to navigate without a valid peer identity', () => {
  assert.ok(callsScreen.includes("showAppAlert('Contact unavailable'"));
  assert.ok(callsScreen.includes('if (!peerId)'));
});


test('call history resolves the signed-in viewer before rendering direction-sensitive row labels', () => {
  assert.ok(callsScreen.includes('getCallUserId, hideCallHistory, listCallHistory'));
  assert.ok(callsScreen.includes('const [userId, setUserId] = useState(null)'));
  assert.ok(callsScreen.includes('const currentUserId = await getCallUserId()'));
  assert.ok(callsScreen.includes('setUserId(currentUserId)'));
  assert.ok(callsScreen.includes('getCallHistoryLabel(item, userId)'));
  assert.ok(callsService.includes('export async function getCallUserId()'));
});

test('call history verifies the account identity after asynchronous data loading', () => {
  assert.ok(callsScreen.includes('const verifiedUserId = await getCallUserId()'));
  assert.ok(callsScreen.includes('if (verifiedUserId !== currentUserId) return'));
  assert.ok(callsScreen.indexOf('const verifiedUserId = await getCallUserId()') < callsScreen.indexOf('setCalls(history)'));
});

test('premium calls screen exposes four accessible sections without claiming unavailable services', () => {
  for (const section of ["key: 'call'", "key: 'schedule'", "key: 'keypad'", "key: 'favorites'"]) {
    assert.ok(callsScreen.includes(section), section);
  }
  assert.ok(callsScreen.includes("accessibilityRole=\"tab\""));
  assert.ok(callsScreen.includes('Schedule a call'));
  assert.ok(callsScreen.includes('External phone-number dialling is not supported'));
  assert.ok(callsScreen.includes("directoryFilter: 'favorites'"));
});

test('favourites is a first-class Calls section and opens the existing private directory', () => {
  assert.ok(callsScreen.includes("onPress={() => setActiveSection(section.key)}"));
  assert.ok(callsScreen.includes('Your favourite people'));
  assert.ok(callsScreen.includes('Open favourite contacts'));
});

test('Schedule section is backed by real scheduled-call APIs and an account-scoped contact picker', () => {
  for (const token of ['listScheduledCalls', 'createScheduledCall', 'respondToScheduledCall', 'cancelScheduledCall']) {
    assert.ok(callsService.includes(`export async function ${token}`), token);
    assert.ok(callsScreen.includes(token), token);
  }
  assert.ok(callsScreen.includes('fetchContacts()'));
  assert.ok(callsScreen.includes('deviceTimeZone()'));
  assert.ok(callsScreen.includes('selectedInviteeIds'));
  assert.ok(callsScreen.includes('Upcoming calls'));
  assert.ok(!callsScreen.includes('Scheduling service not yet enabled'));
});

test('Scheduled-call UI explains that notifications do not automatically dial participants', () => {
  assert.ok(callsScreen.includes('Nobody will be called automatically.'));
  assert.ok(callsScreen.includes('Invitations and reminders are queued.'));
  assert.ok(callsScreen.includes("respondScheduledCall(call, 'accepted')"));
  assert.ok(callsScreen.includes('removeScheduledCall(call)'));
});

test('Keypad performs privacy-aware ZannyChat profile lookup and starts only in-app calls', () => {
  assert.ok(callsScreen.includes('lookupPublicProfileByZannyChatId(query)'));
  assert.ok(callsScreen.includes("/^\\d{10}$/.test(query)"));
  assert.ok(callsScreen.includes('editable={false}'));
  assert.ok(callsScreen.includes('slice(0, 10)'));
  assert.ok(callsScreen.includes('Enter a member’s 10-digit ZannyChat ID'));
  assert.ok(callsScreen.includes('lookupZannyChatId'));
  assert.ok(callsScreen.includes("targetUserId: profile.id"));
  assert.ok(callsScreen.includes("callType: 'audio'"));
  assert.ok(callsScreen.includes("callType: 'video'"));
  assert.ok(callsScreen.includes('External phone-number dialling is not supported.'));
});


test('scheduled-call notification navigation opens and consumes the Schedule tab route params', () => {
  assert.ok(callsScreen.includes("route?.params?.initialSection === 'schedule'"));
  assert.ok(callsScreen.includes("navigation.setParams({ initialSection: undefined, scheduledCallId: undefined })"));
});


test('call history groups records by local date and opens a detailed call summary', () => {
  assert.ok(callsScreen.includes('function groupCallHistoryRows(rows)'));
  assert.ok(callsScreen.includes("'Today'"));
  assert.ok(callsScreen.includes("'Yesterday'"));
  assert.ok(callsScreen.includes("'Previous 7 days'"));
  assert.ok(callsScreen.includes("'Earlier'"));
  assert.ok(callsScreen.includes("<Modal visible={Boolean(selectedCall)}"));
  assert.ok(callsScreen.includes("onPress={() => setSelectedCall(item)}"));
  assert.ok(callsScreen.includes('Connection summary'));
  assert.ok(callsScreen.includes('Date and time'));
});

test('group callback refuses to navigate without a conversation id', () => {
  assert.ok(callsScreen.includes("if (!item.conversation_id)"));
  assert.ok(callsScreen.includes("showAppAlert('Group conversation unavailable'"));
});
