import React, { useEffect, useRef, useState } from 'react';
import { Animated, DeviceEventEmitter, StyleSheet, View, Platform, Linking } from 'react-native';
import { NavigationContainer, DarkTheme, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import { useReducedMotion } from '../utils/motion';

import OnboardingScreen from '../screens/OnboardingScreen';
import LoginScreen from '../screens/LoginScreen';
import SignupScreen from '../screens/SignupScreen';
import PasswordRecoveryScreen from '../screens/PasswordRecoveryScreen';
import VerifyEmailScreen from '../screens/VerifyEmailScreen';
import PasswordResetScreen from '../screens/PasswordResetScreen';
import AuthRequiredScreen from '../screens/AuthRequiredScreen';
import ChatListScreen from '../screens/ChatListScreen';
import StatusUpdatesScreen from '../screens/StatusUpdatesScreen';
import CreatorVerificationScreen from '../screens/CreatorVerificationScreen';
import ChannelsScreen from '../screens/ChannelsScreen';
import ChatScreen from '../screens/ChatScreen';
import NewChatScreen from '../screens/NewChatScreen';
import CreateGroupScreen from '../screens/CreateGroupScreen';
import ProfileScreen from '../screens/ProfileScreen';
import PeerProfileScreen from '../screens/PeerProfileScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import SettingsScreen from '../screens/SettingsScreen';
import PrivacySecurityScreen from '../screens/PrivacySecurityScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import HelpScreen from '../screens/HelpScreen';
import QRContactScreen from '../screens/QRContactScreen';
import ContactDiscoveryScreen from '../screens/ContactDiscoveryScreen';
import DiscoverConnectScreen from '../screens/DiscoverConnectScreen';
import ForwardMessageScreen from '../screens/ForwardMessageScreen';
import DataStorageScreen from '../screens/DataStorageScreen';
import DataExportScreen from '../screens/DataExportScreen';
import SessionsScreen from '../screens/SessionsScreen';
import ChatAppearanceScreen from '../screens/ChatAppearanceScreen';
import SharedMediaScreen from '../screens/SharedMediaScreen';
import SavedMessagesScreen from '../screens/SavedMessagesScreen';
import DraftsScreen from '../screens/DraftsScreen';
import PinnedMessagesScreen from '../screens/PinnedMessagesScreen';
import ChatFoldersScreen from '../screens/ChatFoldersScreen';
import PollsScreen from '../screens/PollsScreen';
import EventsScreen from '../screens/EventsScreen';
import GroupManagementScreen from '../screens/GroupManagementScreen';
import JoinGroupScreen from '../screens/JoinGroupScreen';
import ScheduledMessagesScreen from '../screens/ScheduledMessagesScreen';
import CallScreen from '../screens/CallScreen';
import IncomingCallScreen from '../screens/IncomingCallScreen';
import OutgoingCallScreen from '../screens/OutgoingCallScreen';
import CallHistoryScreen from '../screens/CallHistoryScreen';
import GroupCallScreen from '../screens/GroupCallScreen';
import LiveHubScreen from '../screens/LiveHubScreen';
import LivePreflightScreen from '../screens/LivePreflightScreen';
import LiveStreamScreen from '../screens/LiveStreamScreen';
import LiveReplayScreen from '../screens/LiveReplayScreen';
import LiveCreatorStudioScreen from '../screens/LiveCreatorStudioScreen';
import LiveReplayLibraryScreen from '../screens/LiveReplayLibraryScreen';
import LiveGuestQueueScreen from '../screens/LiveGuestQueueScreen';
import LiveModerationScreen from '../screens/LiveModerationScreen';
import LiveReportsScreen from '../screens/LiveReportsScreen';
import LiveAnalyticsScreen from '../screens/LiveAnalyticsScreen';
import LivePostStreamSummaryScreen from '../screens/LivePostStreamSummaryScreen';
import LiveLeaderboardScreen from '../screens/LiveLeaderboardScreen';
import LiveSettingsScreen from '../screens/LiveSettingsScreen';
import LiveEventsScreen from '../screens/LiveEventsScreen';
import LiveWalletScreen from '../screens/LiveWalletScreen';
import LiveGiftStoreScreen from '../screens/LiveGiftStoreScreen';
import LivePresentationStudioScreen from '../screens/LivePresentationStudioScreen';
import LiveCreatorPartnershipsScreen from '../screens/LiveCreatorPartnershipsScreen';
import LiveAudienceInteractionScreen from '../screens/LiveAudienceInteractionScreen';
import LiveAudienceQuestionsScreen from '../screens/LiveAudienceQuestionsScreen';
import LiveHighlightsStudioScreen from '../screens/LiveHighlightsStudioScreen';
import LiveCommandCentreScreen from '../screens/LiveCommandCentreScreen';
import LiveLanguageAccessibilityScreen from '../screens/LiveLanguageAccessibilityScreen';
import LiveMyGiftsScreen from '../screens/LiveMyGiftsScreen';
import LiveTransactionsScreen from '../screens/LiveTransactionsScreen';
import LivePaymentResolutionScreen from '../screens/LivePaymentResolutionScreen';
import LiveCreatorEarningsScreen from '../screens/LiveCreatorEarningsScreen';
import LiveCreatorPayoutScreen from '../screens/LiveCreatorPayoutScreen';
import LivePayoutReviewScreen from '../screens/LivePayoutReviewScreen';
import LiveRewardPolicyAdminScreen from '../screens/LiveRewardPolicyAdminScreen';
import LiveSparkCatalogueAdminScreen from '../screens/LiveSparkCatalogueAdminScreen';
import { supabase, SUPABASE_ENABLED } from '../services/supabaseClient';
import { getCallParticipantProfile, getCallSessionById, subscribeToIncomingCalls, updateCallStatus } from '../services/calls';
import { clearNativeCallMapping, getNativeCallMapping, initializeNativeCallSystem, reportIncomingCallIfNeeded, reportNativeCallEnded } from '../services/nativeCallSystem';
import { completeGoogleOAuthCallback } from '../services/googleAuth';
import { takePendingAuthRoute } from './pendingAuthRoute';
import CallRouteErrorBoundary from '../components/CallRouteErrorBoundary';
import CallMiniPlayer from '../components/CallMiniPlayer';
import LiveRouteErrorBoundary from '../components/LiveRouteErrorBoundary';
import StatusRouteErrorBoundary from '../components/StatusRouteErrorBoundary';

const STATUS_VERIFIED_PUBLISHER_ENABLED = process.env.EXPO_PUBLIC_STATUS_VERIFIED_PUBLISHER_ENABLED === 'true';

// Lets code outside the component tree (the push-notification tap
// handler in App.js) trigger navigation — the standard React
// Navigation pattern for exactly that case.
export const navigationRef = createNavigationContainerRef();

const RootStack = createNativeStackNavigator();

const styles = StyleSheet.create({
  tabBackground: { borderRadius: 26, overflow: 'hidden' },
  cameraTabIcon: { width: 50, height: 50, borderRadius: 25, marginTop: -18, borderWidth: 2, borderColor: 'rgba(255,255,255,0.48)' },
  tabIconShell: {
    width: 38,
    height: 34,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
const MainTabs = createBottomTabNavigator();

// The bottom tab bar's background — real blur of whatever's scrolling
// underneath, tinted toward the mood's background color.
function GlassTabBackground() {
  const { colors, resolvedMode } = useTheme();
  // Match GlassCard's low-end Android fallback so the floating tab bar
  // never forces a live blur pass on Android 10/11 devices.
  const supportsBackdropBlur = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
  return (
    <View style={[StyleSheet.absoluteFill, styles.tabBackground]}>
      {supportsBackdropBlur ? (
        <BlurView
          intensity={32}
          tint={resolvedMode}
          style={StyleSheet.absoluteFill}
          experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: hexToRgba(colors.background, 0.84) }]} />
    </View>
  );
}

function TabIcon({ name, color, size, focused, accent, cameraAccent, cameraForeground, isCamera, reducedMotion }) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reducedMotion) {
      scale.setValue(1);
      return undefined;
    }
    const animation = Animated.spring(scale, {
      toValue: focused ? 1.08 : 1,
      useNativeDriver: true,
      tension: 170,
      friction: 13,
    });
    animation.start();
    return () => animation.stop();
  }, [focused, reducedMotion, scale]);

  const activeAccent = isCamera ? cameraAccent : accent;
  return (
    <Animated.View
      style={[
        styles.tabIconShell,
        isCamera && styles.cameraTabIcon,
        {
          transform: [{ scale }],
          backgroundColor: isCamera ? cameraAccent : focused ? hexToRgba(activeAccent, 0.17) : 'transparent',
          borderColor: isCamera ? hexToRgba(cameraAccent, 0.72) : focused ? hexToRgba(activeAccent, 0.38) : 'transparent',
          shadowColor: activeAccent,
          shadowOpacity: isCamera ? 0.42 : focused ? 0.32 : 0,
          shadowRadius: isCamera ? 17 : focused ? 11 : 0,
          elevation: isCamera ? 8 : focused ? 4 : 0,
        },
      ]}
    >
      <Ionicons name={name} size={isCamera ? 25 : focused ? 23 : size} color={isCamera ? cameraForeground : color} />
    </Animated.View>
  );
}

function MainTabNavigator() {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();

  return (
    <MainTabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarAccessibilityLabel: route.name === 'Channels' ? 'Explore tab' : `${route.name} tab`,
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700', letterSpacing: 0.2, marginTop: 1 },
        tabBarItemStyle: { paddingTop: 5, paddingBottom: 5 },
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopColor: hexToRgba(colors.textPrimary, 0.12),
          position: 'absolute',
          height: 76,
          marginHorizontal: 10,
          marginBottom: Platform.OS === 'ios' ? 0 : 7,
          paddingTop: 7,
          paddingBottom: Platform.OS === 'ios' ? 18 : 9,
          borderTopWidth: 1,
          borderWidth: 1,
          borderColor: hexToRgba(colors.textPrimary, 0.1),
          borderRadius: 26,
          elevation: 12,
          shadowColor: colors.primary,
          shadowOpacity: 0.18,
          shadowRadius: 22,
          shadowOffset: { width: 0, height: -4 },
        },
        tabBarBackground: () => <GlassTabBackground />,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarIcon: ({ color, size, focused }) => {
          const icons = { Chats: 'chatbubbles', Calls: 'call', LIVE: 'radio', Updates: 'camera', Channels: 'compass', Profile: 'person-circle' };
          return <TabIcon name={icons[route.name]} color={color} size={size} focused={focused} accent={colors.primary} cameraAccent={colors.accent} cameraForeground={colors.onAccent} isCamera={route.name === 'Updates'} reducedMotion={reducedMotion} />;
        },
      })}
    >
      <MainTabs.Screen name="Chats" component={ChatListScreen} />
      <MainTabs.Screen name="Calls" component={CallHistoryRoute} />
      <MainTabs.Screen name="LIVE" component={LiveHubRoute} options={{ tabBarLabel: "LIVE" }} />
      <MainTabs.Screen name="Updates" component={StatusUpdatesRoute} options={{ tabBarLabel: 'Updates' }} />
      <MainTabs.Screen name="Channels" component={ChannelsScreen} options={{ tabBarLabel: 'Explore' }} />
      <MainTabs.Screen name="Profile" component={ProfileScreen} />
    </MainTabs.Navigator>
  );
}

// initialRouteName is resolved once in App.js from whether a Supabase
// session already exists, so a returning, signed-in user lands
// straight in Main instead of seeing Onboarding again every launch.
function withCallRouteBoundary(Screen, routeName) {
  function IsolatedCallRoute(props) {
    return (
      <CallRouteErrorBoundary navigation={props.navigation} routeName={routeName}>
        <Screen {...props} />
      </CallRouteErrorBoundary>
    );
  }
  IsolatedCallRoute.displayName = `Isolated${routeName}Route`;
  return IsolatedCallRoute;
}

const CallHistoryRoute = withCallRouteBoundary(CallHistoryScreen, 'CallHistory');
const IncomingCallRoute = withCallRouteBoundary(IncomingCallScreen, 'IncomingCall');
const OutgoingCallRoute = withCallRouteBoundary(OutgoingCallScreen, 'OutgoingCall');
const DirectCallRoute = withCallRouteBoundary(CallScreen, 'Call');
const GroupCallRoute = withCallRouteBoundary(GroupCallScreen, 'GroupCall');
function withLiveRouteBoundary(Screen, routeName) {
  function IsolatedLiveRoute(props) {
    return (
      <LiveRouteErrorBoundary navigation={props.navigation} routeName={routeName}>
        <Screen {...props} />
      </LiveRouteErrorBoundary>
    );
  }
  IsolatedLiveRoute.displayName = 'Isolated' + routeName + 'Route';
  return IsolatedLiveRoute;
}

function withStatusRouteBoundary(Screen, routeName) {
  function IsolatedStatusRoute(props) {
    return (
      <StatusRouteErrorBoundary navigation={props.navigation} routeName={routeName}>
        <Screen {...props} />
      </StatusRouteErrorBoundary>
    );
  }
  IsolatedStatusRoute.displayName = 'Isolated' + routeName + 'Route';
  return IsolatedStatusRoute;
}

const StatusUpdatesRoute = withStatusRouteBoundary(StatusUpdatesScreen, 'Updates');
const LiveHubRoute = withLiveRouteBoundary(LiveHubScreen, 'LiveHub');
const LivePreflightRoute = withLiveRouteBoundary(LivePreflightScreen, 'LivePreflight');
const LiveStreamRoute = withLiveRouteBoundary(LiveStreamScreen, 'LiveStream');
const LiveReplayRoute = withLiveRouteBoundary(LiveReplayScreen, 'LiveReplay');
const LiveCreatorStudioRoute = withLiveRouteBoundary(LiveCreatorStudioScreen, 'LiveCreatorStudio');
const LiveCreatorProfileRoute = withLiveRouteBoundary(PeerProfileScreen, 'LiveCreatorProfile');
const LiveReplayLibraryRoute = withLiveRouteBoundary(LiveReplayLibraryScreen, 'LiveReplayLibrary');
const LiveGuestQueueRoute = withLiveRouteBoundary(LiveGuestQueueScreen, 'LiveGuestQueue');
const LiveModerationRoute = withLiveRouteBoundary(LiveModerationScreen, 'LiveModeration');
const LiveReportsRoute = withLiveRouteBoundary(LiveReportsScreen, 'LiveReports');
const LiveAnalyticsRoute = withLiveRouteBoundary(LiveAnalyticsScreen, 'LiveAnalytics');
const LivePostStreamSummaryRoute = withLiveRouteBoundary(LivePostStreamSummaryScreen, 'LivePostStreamSummary');
const LiveLeaderboardRoute = withLiveRouteBoundary(LiveLeaderboardScreen, 'LiveLeaderboard');
const LiveSettingsRoute = withLiveRouteBoundary(LiveSettingsScreen, 'LiveSettings');
const LiveEventsRoute = withLiveRouteBoundary(LiveEventsScreen, 'LiveEvents');
const LiveWalletRoute = withLiveRouteBoundary(LiveWalletScreen, 'LiveWallet');
const LiveGiftStoreRoute = withLiveRouteBoundary(LiveGiftStoreScreen, 'LiveGiftStore');
const LivePresentationStudioRoute = withLiveRouteBoundary(LivePresentationStudioScreen, 'LivePresentationStudio');
const LiveCreatorPartnershipsRoute = withLiveRouteBoundary(LiveCreatorPartnershipsScreen, 'LiveCreatorPartnerships');
const LiveAudienceInteractionRoute = withLiveRouteBoundary(LiveAudienceInteractionScreen, 'LiveAudienceInteraction');
const LiveAudienceQuestionsRoute = withLiveRouteBoundary(LiveAudienceQuestionsScreen, 'LiveAudienceQuestions');
const LiveHighlightsStudioRoute = withLiveRouteBoundary(LiveHighlightsStudioScreen, 'LiveHighlightsStudio');
const LiveCommandCentreRoute = withLiveRouteBoundary(LiveCommandCentreScreen, 'LiveCommandCentre');
const LiveLanguageAccessibilityRoute = withLiveRouteBoundary(LiveLanguageAccessibilityScreen, 'LiveLanguageAccessibility');
const LiveMyGiftsRoute = withLiveRouteBoundary(LiveMyGiftsScreen, 'LiveMyGifts');
const LiveTransactionsRoute = withLiveRouteBoundary(LiveTransactionsScreen, 'LiveTransactions');
const LivePaymentResolutionRoute = withLiveRouteBoundary(LivePaymentResolutionScreen, 'LivePaymentResolution');
const LiveSparkCatalogueAdminRoute = withLiveRouteBoundary(LiveSparkCatalogueAdminScreen, 'LiveSparkCatalogueAdmin');
const LiveCreatorEarningsRoute = withLiveRouteBoundary(LiveCreatorEarningsScreen, 'LiveCreatorEarnings');
const LiveCreatorPayoutRoute = withLiveRouteBoundary(LiveCreatorPayoutScreen, 'LiveCreatorPayout');


export default function AppNavigator({ initialRouteName = 'Onboarding', isAuthenticated = false }) {
  const { colors } = useTheme();
  const [miniCall, setMiniCall] = useState(null);
  const [currentRouteName, setCurrentRouteName] = useState(initialRouteName);
  // In a configured production build, register private app routes only after a
  // Supabase session exists. Demo mode intentionally keeps its local preview.
  const canAccessApp = !SUPABASE_ENABLED || isAuthenticated;
  useEffect(() => {
    if (Platform.OS === 'web' || !SUPABASE_ENABLED || !supabase) return undefined;
    let active = true;
    const handleUrl = (url) => {
      if (!url || !url.startsWith('zannychat://auth/callback')) return;
      completeGoogleOAuthCallback(supabase, url).catch(() => {
        // A malformed or expired callback must not crash the app or log OAuth codes.
      });
    };
    Linking.getInitialURL().then((url) => { if (active) handleUrl(url); }).catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => { active = false; subscription?.remove?.(); };
  }, []);

  useEffect(() => {
    const started = DeviceEventEmitter.addListener('zannychat:call-mini-player', (payload) => {
      if (!payload?.id || !['Call', 'GroupCall'].includes(payload.routeName)) return;
      setMiniCall(payload);
    });
    const restored = DeviceEventEmitter.addListener('zannychat:call-mini-player-restored', ({ id } = {}) => {
      setMiniCall((current) => (!id || current?.id === id ? null : current));
    });
    const status = DeviceEventEmitter.addListener('zannychat:call-mini-player-status', ({ id, status: nextStatus } = {}) => {
      setMiniCall((current) => (current?.id === id ? { ...current, status: nextStatus } : current));
    });
    const ended = DeviceEventEmitter.addListener('zannychat:call-mini-player-ended', ({ id } = {}) => {
      setMiniCall((current) => (current?.id === id ? { ...current, status: 'Call ended' } : current));
    });
    return () => {
      started.remove();
      restored.remove();
      status.remove();
      ended.remove();
    };
  }, []);

  const restoreMiniCall = () => {
    if (!miniCall || !navigationRef.isReady()) return;
    const state = navigationRef.getRootState();
    const topRoute = state?.routes?.[state.index];
    const previousRoute = state?.routes?.[state.index - 1];
    if (topRoute?.name === 'Main' && previousRoute?.name === miniCall.routeName) {
      navigationRef.dispatch(StackActions.pop(1));
      return;
    }
    const existingCallRoute = state?.routes?.find((item) => item.name === miniCall.routeName);
    if (existingCallRoute) {
      navigationRef.dispatch(StackActions.popTo(miniCall.routeName));
    }
  };

  const endMiniCall = () => {
    if (!miniCall?.id) return;
    setMiniCall((current) => (current?.id === miniCall.id ? { ...current, status: 'Ending call…' } : current));
    DeviceEventEmitter.emit('zannychat:call-mini-player-end', { id: miniCall.id });
  };

  const incomingUnsubscribeRef = useRef(null);
  const incomingIdsRef = useRef(new Set());
  const pendingIncomingRef = useRef(null);

  // Reset only after the route groups have re-rendered. Dispatching a reset
  // from the auth callback races React Navigation's conditional screen removal.
  useEffect(() => {
    if (!SUPABASE_ENABLED || !navigationRef.isReady()) return;
    const currentRouteState = navigationRef.getCurrentRoute();
    const currentRoute = currentRouteState?.name;
    const requiredLinkParams = { QRContact: 'userId', JoinGroup: 'token', LiveStream: 'streamId', LiveReplay: 'replayId' };
    if (Object.prototype.hasOwnProperty.call(requiredLinkParams, currentRoute)) {
      if (isAuthenticated) {
        const pendingRoute = takePendingAuthRoute();
        if (pendingRoute?.name === currentRoute && !currentRouteState?.params?.[requiredLinkParams[currentRoute]]) {
          const routes = [{ name: 'Main' }, pendingRoute];
          navigationRef.resetRoot({ index: routes.length - 1, routes });
        }
      }
      return;
    }
    if (!isAuthenticated && ['PasswordRecovery', 'PasswordReset'].includes(currentRoute)) return;

    if (isAuthenticated) {
      const pendingRoute = takePendingAuthRoute();
      if (pendingRoute) {
        const routes = [{ name: 'Main' }, pendingRoute];
        navigationRef.resetRoot({ index: routes.length - 1, routes });
        return;
      }
    }

    const targetRoute = isAuthenticated ? 'Main' : 'Onboarding';
    if (currentRoute !== targetRoute) {
      navigationRef.resetRoot({ index: 0, routes: [{ name: targetRoute }] });
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!SUPABASE_ENABLED || !supabase) return undefined;
    let active = true;
    let attachedUserId = null;
    let activeUserId = null;
    const deliverIncoming = async (incoming) => {
      if (!active || !incoming?.id || incoming.callee_id !== activeUserId || incomingIdsRef.current.has(incoming.id)) return;
      // Claim before awaiting profile/native work so realtime and backfill
      // cannot race and open duplicate incoming-call screens.
      incomingIdsRef.current.add(incoming.id);
      try {
        const callerProfile = await getCallParticipantProfile(incoming.caller_id);
        const callerName = callerProfile.name;
        const nativeCallId = Platform.OS === 'web' ? null : await reportIncomingCallIfNeeded(incoming, callerName);
        if (!active || incoming.callee_id !== activeUserId) {
          incomingIdsRef.current.delete(incoming.id);
          return;
        }
        if (incomingIdsRef.current.size > 50) {
          incomingIdsRef.current.delete(incomingIdsRef.current.values().next().value);
        }
        const params = { call: incoming, participantName: callerName, avatarColor: callerProfile.avatarColor, avatarUrl: callerProfile.avatarUrl, ...(nativeCallId ? { nativeCallId } : {}) };

        if (Platform.OS === 'web' && typeof window !== 'undefined' &&
            typeof Notification !== 'undefined' && Notification.permission === 'granted' &&
            typeof document !== 'undefined' && document.visibilityState !== 'visible') {
          try {
            const notice = new Notification(
              incoming.call_type === 'video' ? 'Incoming video call' : 'Incoming audio call',
              { body: `${callerName} is calling you`, tag: `zannychat-call-${incoming.id}` }
            );
            notice.onclick = () => {
              try { window.focus(); } catch (_) {}
              if (navigationRef.isReady()) navigationRef.navigate('IncomingCall', params);
              notice.close();
            };
          } catch (_) {
            // Browser notifications are optional; the in-app call screen remains available.
          }
        }

        if (navigationRef.isReady()) navigationRef.navigate('IncomingCall', params);
        else pendingIncomingRef.current = params;
      } catch (error) {
        incomingIdsRef.current.delete(incoming.id);
        console.warn('[calls] incoming invitation could not be displayed:', error?.message || error);
      }
    };

    const attach = (userId) => {
      if (userId === attachedUserId) return;
      attachedUserId = userId;
      activeUserId = userId;
      incomingUnsubscribeRef.current?.();
      incomingUnsubscribeRef.current = null;
      incomingIdsRef.current.clear();
      pendingIncomingRef.current = null;
      if (!userId) return;

      // Subscribe first, then recover invitations created before this client
      // connected. This closes the realtime-subscription timing gap.
      incomingUnsubscribeRef.current = subscribeToIncomingCalls(userId, deliverIncoming);
      void (async () => {
        const { data, error } = await supabase.from('call_sessions')
          .select('id,conversation_id,caller_id,callee_id,call_type,status,created_at,expires_at')
          .eq('callee_id', userId)
          .eq('status', 'ringing')
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(5);
        if (error) throw error;
        for (const incoming of data || []) await deliverIncoming(incoming);
      })().catch((error) => {
        if (active) console.warn('[calls] pending invitation backfill failed:', error?.message || error);
      });
    };
    supabase.auth.getSession().then(({ data }) => { if (active) attach(data?.session?.user?.id || null); }).catch(() => {});
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => attach(session?.user?.id || null));
    return () => {
      active = false;
      incomingUnsubscribeRef.current?.();
      incomingUnsubscribeRef.current = null;
      authListener?.subscription?.unsubscribe();
      incomingIdsRef.current.clear();
      pendingIncomingRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !SUPABASE_ENABLED || !supabase) return undefined;
    let active = true;
    const handleIncomingSession = async (event) => {
      const session = event?.session;
      const callId = session?.incomingCallEvent?.serverCallId;
      if (!callId || !active || incomingIdsRef.current.has(callId)) return;
      try {
        const call = await getCallSessionById(callId);
        if (!active || !call || call.status !== 'ringing' || new Date(call.expires_at).getTime() <= Date.now()) {
          if (call?.status === 'ringing') await updateCallStatus(callId, 'missed').catch(() => {});
          if (session?.id) await reportNativeCallEnded(session.id, 'unanswered');
          return;
        }
        incomingIdsRef.current.add(callId);
        const participantProfile = await getCallParticipantProfile(call.caller_id);
        if (!active) return;
        const params = { call, participantName: participantProfile.name, avatarColor: participantProfile.avatarColor, avatarUrl: participantProfile.avatarUrl, nativeCallId: session.id };
        if (navigationRef.isReady()) navigationRef.navigate('IncomingCall', params);
        else pendingIncomingRef.current = params;
      } catch (error) {
        console.warn('[calls] could not restore native incoming call:', error?.message || error);
      }
    };
    const unsubscribe = initializeNativeCallSystem({
      onSessionAdded: handleIncomingSession,
      onAnswered: async ({ id, requestId, session }) => {
        const callId = session?.incomingCallEvent?.serverCallId;
        if (!active || !callId) return;
        try {
          const call = await getCallSessionById(callId);
          if (!call || call.status !== 'ringing' || new Date(call.expires_at).getTime() <= Date.now()) {
            if (call?.status === 'ringing') await updateCallStatus(callId, 'missed').catch(() => {});
            await reportNativeCallEnded(id, 'unanswered');
            return;
          }
          const accepted = await updateCallStatus(callId, 'accepted');
          const participantProfile = await getCallParticipantProfile(call.caller_id);
          if (active && navigationRef.isReady()) {
            navigationRef.navigate('Call', {
              call: accepted, callType: call.call_type, isCaller: false,
              participantName: participantProfile.name, avatarColor: participantProfile.avatarColor, avatarUrl: participantProfile.avatarUrl,
              nativeCallId: id, nativeRequestId: requestId,
            });
          }
        } catch (error) {
          console.warn('[calls] native answer could not be completed:', error?.message || error);
        }
      },
      onEnded: async ({ id, session, reason }) => {
        const nativeMapping = session?.incomingCallEvent?.serverCallId ? null : await getNativeCallMapping(id);
        const callId = session?.incomingCallEvent?.serverCallId || nativeMapping?.serverCallId || null;
        if (!callId) return;
        let mappingCanBeCleared = false;
        try {
          const call = await getCallSessionById(callId);
          if (!call || !['ringing', 'accepted'].includes(call.status)) {
            mappingCanBeCleared = true;
          } else {
            const status = call.status === 'ringing'
              ? (reason === 'unanswered' ? 'missed' : (session?.origin === 'incoming' ? 'declined' : 'cancelled'))
              : 'ended';
            await updateCallStatus(callId, status);
            mappingCanBeCleared = true;
          }
        } catch (error) {
          // Keep the encrypted mapping so the killed-app receiver or a later
          // lifecycle event can retry reconciliation after transient failures.
          console.warn('[calls] native call end could not be synchronized:', error?.message || error);
        } finally {
          if (mappingCanBeCleared) await clearNativeCallMapping(id);
        }
      },
      onMuted: ({ id, isMuted }) => {
        DeviceEventEmitter.emit('zannychat:native-call-muted', { id, isMuted });
      },
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const navTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: colors.background,
      card: colors.background,
      text: colors.textPrimary,
      border: colors.border,
      primary: colors.primary,
    },
  };

  return (
    <NavigationContainer ref={navigationRef} onReady={() => { setCurrentRouteName(navigationRef.getCurrentRoute()?.name || initialRouteName); if (pendingIncomingRef.current) { const pending = pendingIncomingRef.current; pendingIncomingRef.current = null; navigationRef.navigate('IncomingCall', pending); } }} onStateChange={() => setCurrentRouteName(navigationRef.getCurrentRoute()?.name || '')} theme={navTheme} linking={{ prefixes: ['zannychat://'], config: { screens: { PasswordReset: 'reset-password', JoinGroup: 'join-group', QRContact: 'contact/:userId', LiveStream: 'LiveStream', LiveReplay: 'LiveReplay' } } }}>
      <>
      <RootStack.Navigator screenOptions={{ headerShown: false }} initialRouteName={initialRouteName}>
        {(!SUPABASE_ENABLED || !isAuthenticated) && <RootStack.Group navigationKey="guest">
          <RootStack.Screen name="Onboarding" component={OnboardingScreen} />
          <RootStack.Screen name="Login" component={LoginScreen} />
          <RootStack.Screen name="Signup" component={SignupScreen} />
          <RootStack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
          {SUPABASE_ENABLED && !isAuthenticated ? <RootStack.Screen name="QRContact" component={AuthRequiredScreen} /> : null}
          {SUPABASE_ENABLED && !isAuthenticated ? <RootStack.Screen name="JoinGroup" component={AuthRequiredScreen} /> : null}
          {SUPABASE_ENABLED && !isAuthenticated ? <RootStack.Screen name="LiveStream" component={AuthRequiredScreen} /> : null}
          {SUPABASE_ENABLED && !isAuthenticated ? <RootStack.Screen name="LiveReplay" component={AuthRequiredScreen} /> : null}
        </RootStack.Group>}
        <RootStack.Screen name="PasswordRecovery" component={PasswordRecoveryScreen} />
        <RootStack.Screen name="PasswordReset" component={PasswordResetScreen} />
        {canAccessApp && <RootStack.Group navigationKey={isAuthenticated ? 'authenticated' : 'demo'}>
          <RootStack.Screen name="Main" component={MainTabNavigator} />
          <RootStack.Screen name="Chat" component={ChatScreen} />
          <RootStack.Screen name="IncomingCall" component={IncomingCallRoute} options={{ gestureEnabled: false, animation: 'fade' }} />
          <RootStack.Screen name="OutgoingCall" component={OutgoingCallRoute} options={{ gestureEnabled: false, animation: 'fade' }} />
          <RootStack.Screen name="Call" component={DirectCallRoute} options={{ gestureEnabled: false, animation: 'fade' }} />
          <RootStack.Screen name="GroupCall" component={GroupCallRoute} options={{ gestureEnabled: false, animation: 'fade' }} />
          {/* LIVE EXPERIENCE: one canonical Hub entry in MainTabs; all supporting routes live in this group. */}
          <RootStack.Group>
            <RootStack.Screen name="LivePreflight" component={LivePreflightRoute} options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
            <RootStack.Screen name="LiveStream" component={LiveStreamRoute} options={{ gestureEnabled: false, animation: 'fade' }} />
            <RootStack.Screen name="LiveReplay" component={LiveReplayRoute} options={{ animation: 'fade' }} />
            <RootStack.Screen name="LiveCreatorStudio" component={LiveCreatorStudioRoute} options={{ animation: 'fade' }} />
            <RootStack.Screen name="LiveCreatorProfile" component={LiveCreatorProfileRoute} options={{ animation: 'fade' }} />
            <RootStack.Screen name="LiveReplayLibrary" component={LiveReplayLibraryRoute} options={{ animation: 'fade' }} />
            <RootStack.Screen name="LiveGuestQueue" component={LiveGuestQueueRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveModeration" component={LiveModerationRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveReports" component={LiveReportsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveAnalytics" component={LiveAnalyticsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LivePostStreamSummary" component={LivePostStreamSummaryRoute} options={{ animation: 'fade' }} />
            <RootStack.Screen name="LiveLeaderboard" component={LiveLeaderboardRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveSettings" component={LiveSettingsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveEvents" component={LiveEventsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveWallet" component={LiveWalletRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveGiftStore" component={LiveGiftStoreRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LivePresentationStudio" component={LivePresentationStudioRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveCreatorPartnerships" component={LiveCreatorPartnershipsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveAudienceInteraction" component={LiveAudienceInteractionRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveAudienceQuestions" component={LiveAudienceQuestionsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveHighlightsStudio" component={LiveHighlightsStudioRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveCommandCentre" component={LiveCommandCentreRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveLanguageAccessibility" component={LiveLanguageAccessibilityRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveMyGifts" component={LiveMyGiftsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveTransactions" component={LiveTransactionsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LivePaymentResolution" component={LivePaymentResolutionRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveCreatorEarnings" component={LiveCreatorEarningsRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveCreatorPayout" component={LiveCreatorPayoutRoute} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LivePayoutReview" component={LivePayoutReviewScreen} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveRewardPolicyAdmin" component={LiveRewardPolicyAdminScreen} options={{ animation: 'slide_from_right' }} />
            <RootStack.Screen name="LiveSparkCatalogueAdmin" component={LiveSparkCatalogueAdminRoute} options={{ animation: 'slide_from_right' }} />
          </RootStack.Group>
          <RootStack.Screen name="PeerProfile" component={PeerProfileScreen} />
          <RootStack.Screen name="NewChat" component={NewChatScreen} options={{ presentation: 'modal' }} />
          <RootStack.Screen name="QRContact" component={QRContactScreen} options={{ presentation: 'modal' }} />
          <RootStack.Screen name="ContactDiscovery" component={ContactDiscoveryScreen} options={{ presentation: 'modal' }} />
          <RootStack.Screen name="DiscoverConnect" component={DiscoverConnectScreen} options={{ animation: 'slide_from_right' }} />
          <RootStack.Screen name="ForwardMessage" component={ForwardMessageScreen} options={{ presentation: 'modal' }} />
          <RootStack.Screen name="CreateGroup" component={CreateGroupScreen} options={{ presentation: 'modal' }} />
          <RootStack.Screen name="Settings" component={SettingsScreen} />
          <RootStack.Screen name="ChatAppearance" component={ChatAppearanceScreen} />
          <RootStack.Screen name="SharedMedia" component={SharedMediaScreen} />
          <RootStack.Screen name="SavedMessages" component={SavedMessagesScreen} />
          <RootStack.Screen name="Drafts" component={DraftsScreen} />
          <RootStack.Screen name="PinnedMessages" component={PinnedMessagesScreen} />
          <RootStack.Screen name="ChatFolders" component={ChatFoldersScreen} />
          <RootStack.Screen name="StatusUpdates" component={StatusUpdatesRoute} />
          {STATUS_VERIFIED_PUBLISHER_ENABLED ? <RootStack.Screen name="CreatorVerification" component={CreatorVerificationScreen} options={{ animation: 'slide_from_right' }} /> : null}
          <RootStack.Screen name="Polls" component={PollsScreen} />
          <RootStack.Screen name="Events" component={EventsScreen} />
          <RootStack.Screen name="ScheduledMessages" component={ScheduledMessagesScreen} />
          <RootStack.Screen name="GroupManagement" component={GroupManagementScreen} />
          <RootStack.Screen name="JoinGroup" component={JoinGroupScreen} />
          <RootStack.Screen name="Channels" component={ChannelsScreen} />
          <RootStack.Screen name="EditProfile" component={EditProfileScreen} />
          <RootStack.Screen name="PrivacySecurity" component={PrivacySecurityScreen} />
          <RootStack.Screen name="Notifications" component={NotificationsScreen} />
          <RootStack.Screen name="DataStorage" component={DataStorageScreen} />
          <RootStack.Screen name="DataExport" component={DataExportScreen} />
          <RootStack.Screen name="Sessions" component={SessionsScreen} />
          <RootStack.Screen name="Help" component={HelpScreen} />
        </RootStack.Group>}
      </RootStack.Navigator>
      {canAccessApp && miniCall && !['Call', 'GroupCall', 'IncomingCall', 'OutgoingCall'].includes(currentRouteName) ? <CallMiniPlayer call={miniCall} onRestore={restoreMiniCall} onEnd={endMiniCall} /> : null}
      </>
    </NavigationContainer>
  );
}
