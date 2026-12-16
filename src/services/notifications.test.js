import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const notifications = fs.readFileSync(new URL('./notifications.js', import.meta.url), 'utf8');
const incoming = fs.readFileSync(new URL('../screens/IncomingCallScreen.js', import.meta.url), 'utf8');

test('Creator LIVE push taps open LIVE discovery and carry the stream notification context', () => {
  assert.ok(notifications.includes("data.type.startsWith('live_')"));
  assert.ok(notifications.includes("navigationRef.navigate('LiveHub', { liveNotification: data })"));
  assert.ok(notifications.includes("live:${liveType}:${data.eventId || data.replayId || liveStreamId || data.creatorId || data.followerId || 'hub'}"));
  const liveHub = fs.readFileSync(new URL('../screens/LiveHubScreen.js', import.meta.url), 'utf8');
  assert.ok(liveHub.includes("route?.params?.liveNotification"));
  assert.ok(liveHub.includes("['live_event_invitation', 'live_event_reminder'].includes(type)"));
  assert.ok(liveHub.includes("navigation.navigate('LiveEvents'"));
  assert.ok(liveHub.includes("['live_stream_started', 'live_invitation', 'live_guest_request', 'live_guest_invitation', 'live_event_started', 'live_pk_challenge', 'live_pk_accepted'].includes(type)"));
  assert.ok(liveHub.includes("item.invitation_type === 'guest' ? 'Join stage' : 'Join'"));
  assert.ok(liveHub.includes("type === 'live_guest_decision' && notification.status === 'accepted'"));
  assert.ok(liveHub.includes("joinLive({ id: streamId }, ['live_pk_challenge', 'live_pk_accepted'].includes(type))"));
});

test('incoming call notifications expose Answer and Decline actions', () => {
  assert.ok(notifications.includes("setNotificationCategoryAsync('incoming-call'"));
  assert.ok(notifications.includes("identifier: 'ANSWER_CALL'"));
  assert.ok(notifications.includes("identifier: 'DECLINE_CALL'"));
  assert.ok(notifications.includes("actionIdentifier === 'DECLINE_CALL'"));
  assert.ok(notifications.includes("autoAnswer: actionIdentifier === 'ANSWER_CALL'"));
});

test('Answer notification action accepts the call once after loading its screen', () => {
  assert.ok(incoming.includes('autoAnswer = false'));
  assert.ok(incoming.includes('autoAnswerHandledRef.current = true'));
  assert.ok(incoming.includes("updateCallStatus(call.id, 'accepted')"));
});

test('replay-ready notification taps deduplicate by replay id', () => {
  assert.ok(notifications.includes('data.replayId || liveStreamId'));
});

test('support reply notifications open the matching case conversation in Help', () => {
  assert.ok(notifications.includes("data.type === 'support_reply'"));
  assert.ok(notifications.includes("navigationRef.navigate('Help', { supportCaseId })"));
  assert.ok(notifications.includes("typeof data.messageId === 'string' ? data.messageId : supportCaseId"));
  assert.ok(notifications.includes("support:${supportNotificationId}"));
  const help = fs.readFileSync(new URL('../screens/HelpScreen.js', import.meta.url), 'utf8');
  assert.ok(help.includes('route?.params?.supportCaseId'));
  assert.ok(help.includes('getSupportCase(caseId)'));
  assert.ok(help.includes('setSupportMessages'));
});


test('Android notification channels provide visible but privacy-conscious message and support alerts', () => {
  assert.ok(notifications.includes("setNotificationChannelAsync('default'"));
  assert.ok(notifications.includes("setNotificationChannelAsync('default'"));
  assert.ok(notifications.includes("sound: 'default'"));
  assert.ok(notifications.includes('vibrationPattern: [0, 180, 90, 180]'));
  assert.ok(notifications.includes('AndroidNotificationVisibility.PRIVATE'));
});


test('Android support notifications have a distinct high-importance sound and vibration channel', () => {
  assert.match(notifications, /setNotificationChannelAsync\('support'/);
  assert.match(notifications, /name: 'Support updates'/);
  assert.match(notifications, /importance: Notifications\.AndroidNotificationImportance\.HIGH|importance: Notifications\.AndroidImportance\.HIGH/);
  assert.match(notifications, /vibrationPattern: \[0, 180, 90, 180\]/);
  assert.match(notifications, /sound: 'default'/);
});


test('support notification mute suppresses foreground banners and sounds', () => {
  assert.ok(notifications.includes("const isSupportUpdate = notificationType === 'support_reply'"));
  assert.ok(notifications.includes("prefs.supportUpdatesEnabled !== false"));
  assert.ok(notifications.includes("(!isSupportUpdate || supportUpdatesEnabled)"));
});

test('silent Android channels exist for quiet hours and disabled sounds', () => {
  assert.ok(notifications.includes("setNotificationChannelAsync('default-silent'"));
  assert.ok(notifications.includes("setNotificationChannelAsync('support-silent'"));
  assert.ok(notifications.includes("sound: null"));
  assert.ok(notifications.includes("name: 'Support updates (silent)'"));
});

test('background preference sync stores support mute, sound, quiet hours and timezone', () => {
  assert.ok(notifications.includes('syncPushNotificationPreferences'));
  assert.ok(notifications.includes('support_updates_enabled'));
  assert.ok(notifications.includes('sound_enabled'));
  assert.ok(notifications.includes('quiet_hours_enabled'));
  assert.ok(notifications.includes('quiet_hours_start'));
  assert.ok(notifications.includes('quiet_hours_end'));
  assert.ok(notifications.includes('timezone'));
});

test('Status reply and reaction pushes honor independent foreground preferences and open Updates', () => {
  assert.ok(notifications.includes("notificationType === 'status_reply'"));
  assert.ok(notifications.includes("notificationType === 'status_reaction'"));
  assert.ok(notifications.includes('prefs.statusRepliesEnabled !== false'));
  assert.ok(notifications.includes('prefs.statusReactionsEnabled !== false'));
  assert.ok(notifications.includes('statusActivityEnabled'));
  assert.ok(notifications.includes("navigationRef.navigate('StatusUpdates', { statusNotification: data })"));
  assert.ok(notifications.includes('statusActivityId'));
  assert.ok(notifications.includes('status:'));
});


test('disabling push revokes only this installation token, not every device on the account', () => {
  assert.match(notifications, /readExpoPushToken\(\{ storage: AsyncStorage, userId \}\)/);
  assert.match(notifications, /\.delete\(\)\s*\.eq\('user_id', userId\)\s*\.eq\('expo_push_token', token\)/);
  assert.doesNotMatch(notifications, /from\('push_tokens'\)\s*\.delete\(\)\s*\.eq\('user_id', authData\.user\.id\)\s*;/);
  assert.match(notifications, /clearExpoPushToken\(\{ storage: AsyncStorage, userId \}\)/);
  const start = notifications.indexOf('export async function unregisterPushNotifications()');
  const end = notifications.indexOf('\n}\n', start) + 2;
  const implementation = notifications.slice(start, end);
  assert.ok(implementation.indexOf('if (error) throw error;') < implementation.indexOf('clearExpoPushToken({ storage: AsyncStorage, userId })'));
});

test('push token remains cached when server revocation fails so the user can retry safely', () => {
  const start = notifications.indexOf('export async function unregisterPushNotifications()');
  const end = notifications.indexOf('\n}\n', start) + 2;
  const implementation = notifications.slice(start, end);
  assert.match(implementation, /if \(error\) throw error/);
  assert.match(implementation, /clearExpoPushToken/);
  assert.ok(implementation.indexOf('if (error) throw error') < implementation.indexOf('clearExpoPushToken'));
  assert.match(implementation, /return false/);
});


test('local token-cache cleanup failure does not undo a successful server-side push opt-out', () => {
  const start = notifications.indexOf('export async function unregisterPushNotifications()');
  const end = notifications.indexOf('\n}\n', start) + 2;
  const implementation = notifications.slice(start, end);
  assert.match(implementation, /try \{\s*await clearExpoPushToken/);
  assert.match(implementation, /Server revocation already succeeded/);
  assert.match(implementation, /return true;\s*\} catch \(err\)/);
});


test('scheduled-call invitation and reminder taps open the Schedule tab', () => {
  assert.ok(notifications.includes("'scheduled_call_invite'"));
  assert.ok(notifications.includes("'scheduled_call_reminder'"));
  assert.ok(notifications.includes("'scheduled_call_cancelled'"));
  assert.ok(notifications.includes("'scheduled_call_response'"));
  assert.ok(notifications.includes("navigationRef.navigate('Main', { screen: 'Calls', params: { initialSection: 'schedule', scheduledCallId } })"));
});
