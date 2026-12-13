import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./NotificationsScreen.js', import.meta.url), 'utf8');
const service = fs.readFileSync(new URL('../services/notifications.js', import.meta.url), 'utf8');

test('push registration respects the persisted master preference on app startup', () => {
  assert.match(service, /const prefs = await loadNotificationPrefs\(\)/);
  assert.match(service, /if \(!prefs\.pushEnabled\)\s*\{/);
  assert.match(service, /push notifications are disabled/);
});

test('push registration only reports success after the token is saved', () => {
  assert.match(service, /let \{ error: tokenError \} = await supabase\.from\('push_tokens'\)/);
  assert.match(service, /if \(tokenError\) throw tokenError/);
  assert.match(service, /const \{ data: authData, error: authError \} = await supabase\.auth\.getUser\(\)/);
});

test('push opt-out confirms server token deletion before changing the local master preference', () => {
  assert.match(service, /export async function unregisterPushNotifications\(\)[\s\S]*?return true/);
  assert.match(service, /catch \(err\) \{[\s\S]*?return false/);
  const handlerStart = screen.indexOf('async function handlePushToggle');
  const handlerEnd = screen.indexOf('\n  }', handlerStart) + 4;
  const handler = screen.slice(handlerStart, handlerEnd);
  assert.ok(handler.indexOf('await unregisterPushNotifications()') < handler.indexOf("await update({ pushEnabled: false })"));
  assert.match(handler, /if \(!removed\)/);
});

test('notification settings distinguish preference state from confirmed device registration', () => {
  assert.match(screen, /const \[pushRegistrationState, setPushRegistrationState\] = useState\('unknown'\)/);
  assert.match(screen, /const token = await registerForPushNotifications\(\)/);
  assert.match(screen, /setPushRegistrationState\(token \? 'registered' : 'not_registered'\)/);
  assert.match(screen, /Registered on this device/);
  assert.match(screen, /device is not registered yet/);
  assert.match(screen, /pushActionBusy/);
});

test('notification preference storage failures are visible and recoverable', () => {
  const prefs = fs.readFileSync(new URL('../services/notificationPrefs.js', import.meta.url), 'utf8');
  assert.match(prefs, /getNotificationPrefsPersistenceError/);
  assert.match(prefs, /could not be saved on this device/);
  assert.match(screen, /setPersistenceError\(getNotificationPrefsPersistenceError\(\)\)/);
  assert.match(screen, /Device storage issue/);
  assert.match(screen, /accessibilityRole="alert"/);
  assert.match(screen, /Try saving again/);
  assert.match(screen, /if \(!saved\) return/);
});


test('notification settings retry control meets the shared 48-point mobile target', () => {
  assert.match(screen, /retryButton: \{ minHeight: 48/);
});

test('notification settings use a Crown Aurora control-center hierarchy', () => {
  assert.match(screen, /YOUR ATTENTION, YOUR RULES/);
  assert.match(screen, /Stay in the loop\./);
  assert.match(screen, /DELIVERY & SOUND/);
  assert.match(screen, /MAKE ROOM FOR QUIET/);
  assert.match(screen, /CONVERSATION CONTROL/);
  assert.match(screen, /Choose how ZannyChat reaches you/);
});


test('support updates can be muted per device and background sound preferences are synced', () => {
  const prefs = fs.readFileSync(new URL('../services/notificationPrefs.js', import.meta.url), 'utf8');
  assert.match(prefs, /supportUpdatesEnabled: true/);
  assert.match(screen, /label="Support updates"/);
  assert.match(screen, /supportUpdatesEnabled/);
  assert.match(screen, /syncPushNotificationPreferences\(next\)/);
  assert.match(service, /support_updates_enabled: prefs\.supportUpdatesEnabled !== false/);
  assert.match(service, /sound_enabled: prefs\.soundEnabled !== false/);
});

test('quiet hours are synced to the backend using the device timezone', () => {
  assert.match(service, /quiet_hours_enabled: Boolean\(prefs\.quietHoursEnabled\)/);
  assert.match(service, /quiet_hours_start: \/\^\(\[01\]\[0-9\]\|2\[0-3\]\):\[0-5\]\[0-9\]\$\/\.test\(prefs\.quietHoursStart/);
  assert.match(service, /quiet_hours_end: \/\^\(\[01\]\[0-9\]\|2\[0-3\]\):\[0-5\]\[0-9\]\$\/\.test\(prefs\.quietHoursEnd/);
  assert.match(service, /Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone/);
  assert.match(screen, /Background message and support notifications remain visible but are sent silently during quiet hours/);
});

test('Status replies and reactions have separate device preferences and foreground controls', () => {
  const prefs = fs.readFileSync(new URL('../services/notificationPrefs.js', import.meta.url), 'utf8');
  assert.match(prefs, /statusRepliesEnabled: true/);
  assert.match(prefs, /statusReactionsEnabled: true/);
  assert.match(screen, /STATUS_ACTIVITY_NOTIFICATIONS_ENABLED \? \(/);
  assert.match(screen, /label="Status replies"/);
  assert.match(screen, /label="Status reactions"/);
  assert.match(screen, /statusRepliesEnabled/);
  assert.match(screen, /statusReactionsEnabled/);
  assert.match(screen, /statusRepliesEnabled', 'statusReactionsEnabled/);
  assert.match(service, /STATUS_ACTIVITY_NOTIFICATIONS_ENABLED \? \{/);
  assert.match(service, /status_replies_enabled: prefs\.statusRepliesEnabled !== false/);
  assert.match(service, /status_reactions_enabled: prefs\.statusReactionsEnabled !== false/);
});

test('Status activity notification taps open Updates and deduplicate by status and activity type', () => {
  assert.match(service, /statusActivityId/);
  assert.match(service, /status:\$\{data\.type\}:\$\{statusActivityId\}/);
  assert.match(service, /navigationRef\.navigate\('StatusUpdates', \{ statusNotification: data \}\)/);
  assert.match(service, /setNotificationChannelAsync\('status'/);
  assert.match(service, /setNotificationChannelAsync\('status-silent'/);
});


test('Status collaboration invitations have a separate local and server-side notification preference', () => {
  const prefs = fs.readFileSync(new URL('../services/notificationPrefs.js', import.meta.url), 'utf8');
  assert.match(prefs, /statusCollaborationInvitesEnabled: true/);
  assert.match(screen, /STATUS_COLLABORATION_ENABLED \? \(/);
  assert.match(screen, /label="Status collaboration invites"/);
  assert.match(screen, /statusCollaborationInvitesEnabled/);
  assert.match(screen, /statusCollaborationInvitesEnabled', 'quietHoursEnabled/);
  assert.match(service, /STATUS_COLLABORATION_ENABLED \? \{/);
  assert.match(service, /status_collaboration_invites_enabled: prefs\.statusCollaborationInvitesEnabled !== false/);
  assert.match(service, /isStatusCollaborationInvite = notificationType === 'status_collaboration_invitation'/);
});


test('remote push control is disabled on web where browser call alerts are configured separately', () => {
  assert.match(screen, /Platform\\.OS\\s*===\\s*'web'\\s*\\?\\s*'Remote push is available in installed native apps/);
  assert.match(screen, /disabled=\{!SUPABASE_ENABLED \|\| pushActionBusy \|\| Platform\.OS === 'web'\}/);
  assert.match(screen, /if \(pushActionBusy \|\| !SUPABASE_ENABLED \|\| Platform\.OS === 'web'\) return/);
  assert.match(screen, /Browser incoming call alerts/);
});
