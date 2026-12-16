import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { persistExpoPushToken, readExpoPushToken, clearExpoPushToken } from './pushTokenDeviceStorage';
import { supabase, SUPABASE_ENABLED } from './supabaseClient';
import { updateCallStatus, getCallParticipantName } from './calls';
import { getNotificationPrefs, loadNotificationPrefs } from './notificationPrefs';
import { shouldQuietForegroundNotification } from '../utils/quietHours';

const STATUS_ACTIVITY_NOTIFICATIONS_ENABLED = process.env.EXPO_PUBLIC_STATUS_ACTIVITY_NOTIFICATIONS_ENABLED === 'true';
const STATUS_COLLABORATION_ENABLED = process.env.EXPO_PUBLIC_STATUS_COLLABORATION_ENABLED === 'true';

// Preferences are loaded once at module scope (module-level handlers
// can't await a fresh read per notification) and kept warm in memory —
// setNotificationPrefs updates the same cache the handler reads.
loadNotificationPrefs();

// Foreground notifications get a banner + sound too, not just
// background ones — a message you're not currently looking at should
// still announce itself even while the app is open. Both honor the
// user's notification preferences (see NotificationsScreen).
Notifications.setNotificationHandler({
  handleNotification: async ({ notification } = {}) => {
    const prefs = getNotificationPrefs();
    const notificationType = notification?.request?.content?.data?.type;
    const isIncomingCall = notificationType === 'incoming_call';
    const isSupportUpdate = notificationType === 'support_reply';
    const isStatusReply = notificationType === 'status_reply';
    const isStatusReaction = notificationType === 'status_reaction';
    const isStatusCollaborationInvite = notificationType === 'status_collaboration_invitation';
    const statusActivityEnabled = (!isStatusReply || prefs.statusRepliesEnabled !== false)
      && (!isStatusReaction || prefs.statusReactionsEnabled !== false)
      && (!isStatusCollaborationInvite || prefs.statusCollaborationInvitesEnabled !== false);
    const supportUpdatesEnabled = prefs.supportUpdatesEnabled !== false;
    const quietNow = shouldQuietForegroundNotification(new Date(), prefs);
    return {
      shouldShowAlert: prefs.bannersEnabled && (!isSupportUpdate || supportUpdatesEnabled) && statusActivityEnabled && !quietNow,
      shouldPlaySound: !isIncomingCall && prefs.soundEnabled && (!isSupportUpdate || supportUpdatesEnabled) && statusActivityEnabled && !quietNow,
      shouldSetBadge: false,
    };
  },
});

// Registers this device for push and upserts the token to Supabase —
// called once from App.js after a session exists. Returns null (with a
// console log explaining why) for every legitimate reason this can't
// proceed, rather than throwing: a simulator, a denied permission, and
// no EAS project configured are all expected, recoverable states, not
// bugs to alarm the user about.
//
// IMPORTANT: remote push requires a physical device AND a development
// build — it does not work in Expo Go on Android (SDK 53+) or in
// Snack's Web/iframe preview at all. See the frontend README.
function buildServerPushPreferenceFields(prefs = {}) {
  let timezone = 'UTC';
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) {}
  return {
    sound_enabled: prefs.soundEnabled !== false,
    support_updates_enabled: prefs.supportUpdatesEnabled !== false,
    ...(STATUS_ACTIVITY_NOTIFICATIONS_ENABLED ? {
      status_replies_enabled: prefs.statusRepliesEnabled !== false,
      status_reactions_enabled: prefs.statusReactionsEnabled !== false,
    } : {}),
    ...(STATUS_COLLABORATION_ENABLED ? {
      status_collaboration_invites_enabled: prefs.statusCollaborationInvitesEnabled !== false,
    } : {}),
    quiet_hours_enabled: Boolean(prefs.quietHoursEnabled),
    quiet_hours_start: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(prefs.quietHoursStart || '') ? prefs.quietHoursStart : '22:00',
    quiet_hours_end: /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(prefs.quietHoursEnd || '') ? prefs.quietHoursEnd : '08:00',
    timezone: String(timezone).slice(0, 64),
  };
}

function isMissingPushPreferenceColumns(error) {
  return ['42703', 'PGRST204'].includes(error?.code)
    || /column .* does not exist|could not find the .* column|schema cache/i.test(error?.message || '');
}

export async function syncPushNotificationPreferences(prefs = getNotificationPrefs()) {
  if (!SUPABASE_ENABLED || !supabase || !prefs?.pushEnabled || !Device.isDevice) return false;
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return false;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  if (!projectId) return false;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  if (!token) return false;
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData?.user) return false;
  const baseTokenRow = {
    user_id: authData.user.id,
    expo_push_token: token,
    platform: Platform.OS,
    updated_at: new Date().toISOString(),
  };
  let { error } = await supabase.from('push_tokens')
    .upsert({ ...baseTokenRow, ...buildServerPushPreferenceFields(prefs) }, { onConflict: 'expo_push_token' });
  if (error && isMissingPushPreferenceColumns(error)) {
    const fallback = await supabase.from('push_tokens').upsert(baseTokenRow, { onConflict: 'expo_push_token' });
    error = fallback.error;
    if (!error) return false;
  }
  if (error) throw error;
  try { await persistExpoPushToken({ storage: AsyncStorage, userId: authData.user.id, token }); } catch (_) {}
  return true;
}

export async function registerForPushNotifications(expectedUserId = null) {
  try {
    await Notifications.setNotificationCategoryAsync('incoming-call', [
      { identifier: 'ANSWER_CALL', buttonTitle: 'Answer', options: { opensAppToForeground: true } },
      { identifier: 'DECLINE_CALL', buttonTitle: 'Decline', options: { opensAppToForeground: true, isDestructive: true } },
    ]);
  } catch (error) {
    console.warn('[notifications] call actions unavailable:', error?.message || error);
  }
  if (!SUPABASE_ENABLED || !supabase) return null;
  const prefs = await loadNotificationPrefs();
  if (!prefs.pushEnabled) {
    console.log('[push] skipped — push notifications are disabled in this account on this device.');
    return null;
  }

  if (!Device.isDevice) {
    console.log('[push] skipped — physical device required (this is a simulator/emulator).');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    console.log('[push] skipped — notification permission was not granted.');
    return null;
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn('[push] skipped — no EAS project ID found. Run `eas init` (see README) first.');
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Messages and activity',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 180, 90, 180],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
    await Notifications.setNotificationChannelAsync('default-silent', {
      name: 'Messages and activity (silent)',
      importance: Notifications.AndroidImportance.HIGH,
      sound: null,
      vibrationPattern: [],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
    await Notifications.setNotificationChannelAsync('calls', {
      name: 'Incoming calls',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'call_ring.wav',
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    await Notifications.setNotificationChannelAsync('support', {
      name: 'Support updates',
      description: 'Replies and updates from ZannyChat Support',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 180, 90, 180],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
    await Notifications.setNotificationChannelAsync('support-silent', {
      name: 'Support updates (silent)',
      description: 'Silent replies and updates from ZannyChat Support',
      importance: Notifications.AndroidImportance.HIGH,
      sound: null,
      vibrationPattern: [],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
    await Notifications.setNotificationChannelAsync('status', {
      name: 'Status activity',
      description: 'Replies and reactions to your Status updates',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 180, 90, 180],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
    await Notifications.setNotificationChannelAsync('status-silent', {
      name: 'Status activity (silent)',
      description: 'Silent replies and reactions to your Status updates',
      importance: Notifications.AndroidImportance.HIGH,
      sound: null,
      vibrationPattern: [],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }

  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!authData?.user || (expectedUserId && authData.user.id !== expectedUserId)) return null;

    const baseTokenRow = {
      user_id: expectedUserId || authData.user.id,
      expo_push_token: token,
      platform: Platform.OS,
      updated_at: new Date().toISOString(),
    };
    let { error: tokenError } = await supabase.from('push_tokens')
      .upsert({ ...baseTokenRow, ...buildServerPushPreferenceFields(prefs) }, { onConflict: 'expo_push_token' });
    if (tokenError && isMissingPushPreferenceColumns(tokenError)) {
      const fallback = await supabase.from('push_tokens')
        .upsert(baseTokenRow, { onConflict: 'expo_push_token' });
      tokenError = fallback.error;
    }
    if (tokenError) throw tokenError;

    // Keep this device's token locally so device-local sign-out can revoke
    // exactly this token without depending on a fresh Expo token request.
    try {
      await persistExpoPushToken({ storage: AsyncStorage, userId: authData.user.id, token });
    } catch (storageError) {
      console.warn('[push] device token could not be cached for sign-out cleanup:', storageError?.message || storageError);
    }

    return token;
  } catch (err) {
    console.warn('[push] registration failed:', err.message);
    return null;
  }
}

// Disable push on this device only. Preferences are device-local, so
// deleting every token for the account would silently disable notifications
// on the user's other phones and tablets. Revoke only the token cached for
// this installation; recover it from Expo when upgrading from an older build.
export async function unregisterPushNotifications() {
  if (!SUPABASE_ENABLED || !supabase) return false;
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    const userId = authData?.user?.id;
    if (!userId) return false;

    let token = await readExpoPushToken({ storage: AsyncStorage, userId });
    if (!token && Device.isDevice) {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
      if (!projectId) return false;
      const result = await Notifications.getExpoPushTokenAsync({ projectId });
      token = result?.data || null;
    }
    if (typeof token !== 'string' || !token) return false;

    const { error } = await supabase.from('push_tokens')
      .delete()
      .eq('user_id', userId)
      .eq('expo_push_token', token);
    if (error) throw error;

    // Clear the local token only after the server confirms revocation. If
    // the request fails, the cached token remains available for a safe retry.
    try {
      await clearExpoPushToken({ storage: AsyncStorage, userId });
    } catch (storageError) {
      // Server revocation already succeeded. A local cleanup failure must
      // not report the push opt-out as failed; a repeated delete is harmless.
      console.warn('[push] revoked token could not be cleared from local storage:', storageError?.message || storageError);
    }
    return true;
  } catch (err) {
    console.warn('[push] device token unregister failed:', err.message);
    return false;
  }
}

// Called once from App.js with the navigationRef AppNavigator exports.
// When someone taps a notification (app was backgrounded or fully
// closed), this opens the conversation it was about. Only a
// conversation id travels in the push payload, not the full
// participant details ChatScreen's header wants — ChatScreen itself
// resolves those via fetchConversations() when it notices they're
// missing, so this stays simple rather than duplicating that lookup.
export function subscribeToNotificationTaps(navigationRef) {
  const handled = new Set();
  let pending = null;
  let active = true;

  const navigateResponse = async (response) => {
    if (!active || !response) return;
    const data = response.notification?.request?.content?.data || {};
    const callId = typeof data.callId === 'string' ? data.callId : null;
    const groupCallId = typeof data.groupCallId === 'string' ? data.groupCallId : null;
    const callType = data.callType === 'video' ? 'video' : 'audio';
    const conversationId = typeof data.conversationId === 'string' ? data.conversationId : null;
    const liveType = typeof data.type === 'string' && data.type.startsWith('live_') ? data.type : null;
    const liveStreamId = typeof data.streamId === 'string' ? data.streamId : null;
    const supportCaseId = data.type === 'support_reply' && typeof data.caseId === 'string' ? data.caseId : null;
    const statusActivityId = ['status_reply', 'status_reaction'].includes(data.type) && typeof data.statusId === 'string' ? data.statusId : null;
    const scheduledCallType = ['scheduled_call_invite', 'scheduled_call_reminder', 'scheduled_call_cancelled', 'scheduled_call_response'].includes(data.type) ? data.type : null;
    const scheduledCallId = scheduledCallType && typeof data.scheduledCallId === 'string' ? data.scheduledCallId : null;
    const supportNotificationId = supportCaseId && typeof data.messageId === 'string' ? data.messageId : supportCaseId;
    const actionIdentifier = response.actionIdentifier;
    const key = callId ? `call:${callId}:${actionIdentifier}`
      : groupCallId ? `group-call:${groupCallId}`
        : supportCaseId ? `support:${supportNotificationId}`
          : statusActivityId ? `status:${data.type}:${statusActivityId}`
            : scheduledCallId ? `scheduled-call:${scheduledCallId}:${scheduledCallType}`
              : conversationId ? `chat:${conversationId}`
            : liveType ? `live:${liveType}:${data.eventId || data.replayId || liveStreamId || data.creatorId || data.followerId || 'hub'}`
              : null;
    if (!key || handled.has(key)) return;
    if (!navigationRef.isReady()) { pending = response; return; }
    handled.add(key);
    if (handled.size > 100) handled.delete(handled.values().next().value);

    if (callId && supabase && SUPABASE_ENABLED) {
      const { data: call, error } = await supabase.from('call_sessions')
        .select('id,conversation_id,caller_id,callee_id,call_type,status,expires_at')
        .eq('id', callId).maybeSingle();
      if (!active || error || !call || call.status !== 'ringing' || new Date(call.expires_at).getTime() <= Date.now()) return;
      if (actionIdentifier === 'DECLINE_CALL') {
        await updateCallStatus(callId, 'declined');
        return;
      }
      const participantName = await getCallParticipantName(call.caller_id);
      if (active && navigationRef.isReady()) {
        navigationRef.navigate('IncomingCall', { call, participantName, autoAnswer: actionIdentifier === 'ANSWER_CALL' });
      }
      return;
    }
    if (groupCallId) {
      navigationRef.navigate('GroupCall', { roomId: groupCallId, conversationId, conversationName: 'Group call', callType });
      return;
    }
    if (scheduledCallId) {
      navigationRef.navigate('Main', { screen: 'Calls', params: { initialSection: 'schedule', scheduledCallId } });
      return;
    }
    if (liveType) {
      navigationRef.navigate('LiveHub', { liveNotification: data });
      return;
    }
    if (supportCaseId) {
      navigationRef.navigate('Help', { supportCaseId });
      return;
    }
    if (statusActivityId) {
      navigationRef.navigate('StatusUpdates', { statusNotification: data });
      return;
    }
    if (conversationId) navigationRef.navigate('Chat', { conversation: { id: conversationId, participant: {} } });
  };

  const flush = () => {
    if (!pending || !navigationRef.isReady()) return;
    const response = pending;
    pending = null;
    navigateResponse(response).catch(() => {});
  };
  const readySubscription = navigationRef.addListener?.('ready', flush);
  const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
    navigateResponse(response).catch(() => {});
  });
  Promise.resolve(Notifications.getLastNotificationResponseAsync?.()).then((response) => {
    if (response) navigateResponse(response).catch(() => {});
  }).catch(() => {});

  return {
    remove() {
      active = false;
      pending = null;
      responseSubscription.remove();
      readySubscription?.();
    },
  };
}
