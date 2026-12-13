import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, View, Text, FlatList, TextInput, TouchableOpacity, StyleSheet, RefreshControl, ScrollView, ActivityIndicator, Modal, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useBottomTabBarHeight } from '@react-navigation/bottom-tabs';
import { useTheme } from '../theme/ThemeContext';
import ChatListItem from '../components/ChatListItem';
import Avatar from '../components/Avatar';
import GlassCard from '../components/GlassCard';
import Knot from '../components/Knot';
import ActionSheet from '../components/ActionSheet';
import { fetchConversations, subscribeToConversationListChanges, toggleFavorite, setConversationFlags, deleteConversationForCurrentUser, getCurrentUser } from '../services/api';
import { subscribePresence } from '../services/presence';
import { supabase, SUPABASE_ENABLED } from '../services/supabaseClient';
import { hexToRgba } from '../utils/color';
import { filterConversations as filterChatList } from '../utils/filterConversations';
import { filterByChatFolder } from '../utils/chatFolders';
import { loadChatFolders } from '../services/chatFolders';
import { listActiveStatuses, resolveStatusUserProfiles, subscribeToStatusChanges } from '../services/statusUpdates';
import { readSeenStatusIds } from '../utils/statusSeen';
import { listMyStaffInvitations } from '../services/staffInvitations';
import { buildStoryTrayGroups } from '../utils/storyTray';
import { navigateToUpdates } from '../navigation/updatesNavigation';

// All / Unread / Favorites / Groups / Archived — the same category set
// WhatsApp itself uses, confirmed against real screenshots rather than
// guessed. Archived chats are hidden from every filter except their
// own, which is what "archive" means everywhere else too.
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'favorites', label: 'Favorites' },
  { key: 'groups', label: 'Groups' },
  { key: 'archived', label: 'Archived' },
];

const PAGE_SIZE = 50;

export default function ChatListScreen({ navigation }) {
  const { colors, mood, spacing, typography, radii, layout } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const { height: viewportHeight } = useWindowDimensions();
  const compactVerticalLayout = viewportHeight < 720;
  const [conversations, setConversations] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState('');
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [customFolders, setCustomFolders] = useState([]);
  const [storyGroups, setStoryGroups] = useState([]);
  const [ownProfile, setOwnProfile] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sheetFor, setSheetFor] = useState(null); // conversation whose long-press sheet is open
  const [onlineIds, setOnlineIds] = useState(new Set());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [conversationActionError, setConversationActionError] = useState('');
  const pendingConversationActions = useRef(new Set());
  const loadRequestRef = useRef(0);
  const loadMoreRequestRef = useRef(0);
  const focusRequestRef = useRef(0);
  const activeUserIdRef = useRef(undefined);
  const [crownAccessInvite, setCrownAccessInvite] = useState(null);
  const [crownInviteDismissed, setCrownInviteDismissed] = useState(false);
  const lastCrownPromptIdRef = useRef('');



  // Surface private staff invitations on the Chats home screen. Poll only
  // while focused and let the authenticated backend scope the invitation.
  useFocusEffect(useCallback(() => {
    let active = true;
    let checking = false;
    const checkInvitations = async () => {
      if (checking || !SUPABASE_ENABLED || !ownProfile?.id) return;
      checking = true;
      try {
        const invitations = await listMyStaffInvitations();
        if (!active) return;
        const pending = (Array.isArray(invitations) ? invitations : []).find((item) => item && item.id && item.status === 'pending');
        if (!pending) {
          setCrownAccessInvite(null);
          setCrownInviteDismissed(false);
          lastCrownPromptIdRef.current = '';
          return;
        }
        if (lastCrownPromptIdRef.current !== pending.id) {
          lastCrownPromptIdRef.current = pending.id;
          setCrownInviteDismissed(false);
        }
        setCrownAccessInvite(pending);
      } catch (_) {
        // The dedicated Notifications screen remains the retry surface.
      } finally {
        checking = false;
      }
    };
    checkInvitations();
    const timer = setInterval(checkInvitations, 45000);
    return () => { active = false; clearInterval(timer); };
  }, [ownProfile?.id]));

  // Real presence: every "online" dot used to be mock data (the
  // profiles.online column existed but nothing ever set it). Now the
  // app tracks itself on a shared Presence channel and the dots reflect
  // who's actually connected right now. Mock mode keeps its own flags.
  useEffect(() => subscribePresence((ids) => {
    if (activeUserIdRef.current === ownProfile?.id || (!SUPABASE_ENABLED && ownProfile?.id == null)) setOnlineIds(ids);
  }), [ownProfile?.id]);

  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    const expectedUserId = activeUserIdRef.current;
    if (SUPABASE_ENABLED && !expectedUserId) {
      setConversations([]);
      setInitialLoading(false);
      return;
    }
    setLoadError('');
    try {
      const { conversations: data, hasMore: more } = await fetchConversations({ limit: PAGE_SIZE, offset: 0 });
      // A slower earlier focus/realtime refresh or previous account must not
      // overwrite the active account's conversation list.
      if (requestId === loadRequestRef.current && activeUserIdRef.current === expectedUserId) {
        setConversations(Array.isArray(data) ? data : []);
        setHasMore(Boolean(more));
      }
    } catch (error) {
      if (requestId === loadRequestRef.current && activeUserIdRef.current === expectedUserId) {
        setLoadError(error?.message || 'Could not load your chats. Check your connection and try again.');
      }
      throw error;
    } finally {
      if (requestId === loadRequestRef.current) setInitialLoading(false);
    }
  }, []);

  const clearAccountScopedState = useCallback(() => {
    loadRequestRef.current += 1;
    loadMoreRequestRef.current += 1;
    setConversations([]);
    setStoryGroups([]);
    setCustomFolders([]);
    setOwnProfile(null);
    setInitialLoading(true);
    setHasMore(false);
    setLoadingMore(false);
    setLoadMoreError('');
    setLoadError('');
    setQuery('');
    setActiveFilter('all');
    setSheetFor(null);
    setOnlineIds(new Set());
    setDeleteTarget(null);
    setDeleting(false);
    setDeleteError('');
    setConversationActionError('');
    setRefreshing(false);
    setCrownAccessInvite(null);
    setCrownInviteDismissed(false);
    lastCrownPromptIdRef.current = '';
    pendingConversationActions.current.clear();
  }, []);

  useEffect(() => {
    if (!SUPABASE_ENABLED || !supabase?.auth?.onAuthStateChange) return undefined;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user?.id || null;
      if (activeUserIdRef.current === undefined) {
        activeUserIdRef.current = nextUserId;
        return;
      }
      if (activeUserIdRef.current === nextUserId) return;
      activeUserIdRef.current = nextUserId;
      focusRequestRef.current += 1;
      clearAccountScopedState();
      if (nextUserId) {
        Promise.resolve().then(async () => {
          const user = await getCurrentUser().catch(() => null);
          if (activeUserIdRef.current !== nextUserId) return;
          setOwnProfile(user || null);
          const folders = await loadChatFolders(nextUserId).catch(() => []);
          if (activeUserIdRef.current !== nextUserId) return;
          setCustomFolders(folders);
          await load();
        }).catch(() => {
          if (activeUserIdRef.current === nextUserId) setInitialLoading(false);
        });
      } else {
        setInitialLoading(false);
      }
    });
    return () => data?.subscription?.unsubscribe?.();
  }, [clearAccountScopedState, load]);

  useFocusEffect(useCallback(() => {
    let alive = true;
    const focusRequestId = ++focusRequestRef.current;
    (async () => {
      try {
        const user = await getCurrentUser();
        if (!alive || focusRequestId !== focusRequestRef.current) return;
        const userId = user?.id || (SUPABASE_ENABLED ? null : 'guest');
        // If an auth event has already published a different owner, this
        // focus lookup is stale and must not revert the active identity.
        if (activeUserIdRef.current !== undefined && activeUserIdRef.current !== userId) {
          if (SUPABASE_ENABLED) return;
          clearAccountScopedState();
        }
        activeUserIdRef.current = userId;
        setOwnProfile(user || null);
        const folders = await loadChatFolders(userId || 'guest');
        if (!alive || focusRequestId !== focusRequestRef.current || activeUserIdRef.current !== userId) return;
        setCustomFolders(folders);
        await load();
      } catch (_) {
        if (alive && focusRequestId === focusRequestRef.current) {
          setOwnProfile(null);
          setCustomFolders([]);
          setConversations([]);
          setInitialLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
      focusRequestRef.current += 1;
      loadRequestRef.current += 1;
      loadMoreRequestRef.current += 1;
    };
  }, [load, clearAccountScopedState]));

  // Refresh story groups whenever Chats regains focus, the app resumes, or
  // the status feed changes. Requests are bound to the active account and
  // stale refreshes cannot overwrite newer feed state.
  useFocusEffect(useCallback(() => {
    let alive = true;
    let refreshTimer = null;
    let requestId = 0;
    const userId = ownProfile?.id;
    if (!SUPABASE_ENABLED || !userId) {
      setStoryGroups([]);
      return () => { alive = false; };
    }

    const refreshStories = async () => {
      const currentRequestId = ++requestId;
      try {
        const [statuses, seenIds] = await Promise.all([
          listActiveStatuses(),
          readSeenStatusIds(AsyncStorage, userId),
        ]);
        if (!alive || currentRequestId !== requestId || activeUserIdRef.current !== userId) return;
        const profiles = await resolveStatusUserProfiles(statuses.map((status) => status.user_id), userId);
        if (alive && currentRequestId === requestId && activeUserIdRef.current === userId) {
          setStoryGroups(buildStoryTrayGroups(statuses, profiles, seenIds));
        }
      } catch (_) {
        if (alive && currentRequestId === requestId && activeUserIdRef.current === userId) setStoryGroups([]);
      }
    };

    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (alive) refreshStories();
      }, 300);
    };

    refreshStories();
    const unsubscribe = subscribeToStatusChanges(scheduleRefresh);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && alive) scheduleRefresh();
    });

    return () => {
      alive = false;
      requestId += 1;
      if (refreshTimer) clearTimeout(refreshTimer);
      appStateSubscription?.remove?.();
      unsubscribe();
    };
  }, [ownProfile?.id]));

  // Keep the inbox current while it stays focused. Realtime payloads are
  // only invalidation signals; fetchConversations remains the authoritative,
  // RLS-protected source for previews, unread counts and ordering.
  useFocusEffect(useCallback(() => {
    let active = true;
    let refreshTimer = null;
    const unsubscribe = subscribeToConversationListChanges(() => {
      if (AppState.currentState && AppState.currentState !== 'active') return;
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (active) load().catch(() => {});
      }, 250);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && active) load().catch(() => {});
    });
    return () => {
      active = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      appStateSubscription?.remove?.();
      unsubscribe();
    };
  }, [load, ownProfile?.id]));

  async function handleRefresh() {
    setRefreshing(true);
    try { await load(); } catch (_) { /* Inline error state offers a retry. */ }
    finally { setRefreshing(false); }
  }

  // Older conversations page in on scroll — created_at desc pages from
  // the API, re-sorted into the list by actual last activity.
  async function handleLoadMore() {
    if (loadingMore || !hasMore || (SUPABASE_ENABLED && !activeUserIdRef.current)) return;
    const requestId = ++loadMoreRequestRef.current;
    const expectedUserId = activeUserIdRef.current;
    setLoadingMore(true);
    setLoadMoreError('');
    try {
      const { conversations: older, hasMore: more } = await fetchConversations({
        limit: PAGE_SIZE,
        offset: conversations.length,
      });
      if (requestId !== loadMoreRequestRef.current || activeUserIdRef.current !== expectedUserId) return;
      if (!Array.isArray(older)) throw new Error('The server returned an invalid chat page.');
      setConversations((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const next = [...prev];
        for (const item of older) {
          if (item && item.id != null && !seen.has(item.id)) {
            seen.add(item.id);
            next.push(item);
          }
        }
        return next;
      });
      setHasMore(Boolean(more));
    } catch (err) {
      if (requestId === loadMoreRequestRef.current && activeUserIdRef.current === expectedUserId) {
        // Keep pagination available and give the user an explicit retry path.
        setLoadMoreError(err?.message || 'Could not load older chats. Check your connection and try again.');
      }
    } finally {
      if (requestId === loadMoreRequestRef.current) setLoadingMore(false);
    }
  }

  function patchConversation(id, patch) {
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  // Optimistic actions stay responsive, but now roll back visibly on write
  // failure. A per-conversation/field lock prevents rapid taps from racing
  // multiple contradictory writes to the participant row.
  async function updateConversationFlag(conversation, field, persist) {
    if (!conversation?.id) return;
    const actionKey = `${conversation.id}:${field}`;
    const expectedUserId = activeUserIdRef.current;
    if (pendingConversationActions.current.has(actionKey)) return;
    const previousValue = Boolean(conversation[field]);
    const nextValue = !previousValue;
    pendingConversationActions.current.add(actionKey);
    setConversationActionError('');
    patchConversation(conversation.id, { [field]: nextValue });
    try {
      await persist(conversation.id, nextValue);
      if (activeUserIdRef.current !== expectedUserId) return;
    } catch (error) {
      if (activeUserIdRef.current !== expectedUserId) return;
      // Roll back only the field involved; preserve unrelated newer updates.
      patchConversation(conversation.id, { [field]: previousValue });
      setConversationActionError(`Couldn't save ${field === 'isFavorite' ? 'favorite' : field === 'isMuted' ? 'mute setting' : 'archive setting'}. Please try again.`);
    } finally {
      if (activeUserIdRef.current === expectedUserId) pendingConversationActions.current.delete(actionKey);
    }
  }

  function handleToggleFavorite(conversation) {
    return updateConversationFlag(conversation, 'isFavorite', (id, value) => toggleFavorite(id, value));
  }

  function handleToggleMute(conversation) {
    return updateConversationFlag(conversation, 'isMuted', (id, value) => setConversationFlags(id, { isMuted: value }));
  }

  function handleToggleArchive(conversation) {
    return updateConversationFlag(conversation, 'isArchived', (id, value) => setConversationFlags(id, { isArchived: value }));
  }

  async function performDeleteConversation(conversation) {
    if (!conversation || deleting) return;

    const expectedUserId = activeUserIdRef.current;
    const previous = conversations;
    setDeleting(true);
    setDeleteError('');
    setConversations((current) =>
      current.filter((item) => item.id !== conversation.id)
    );

    try {
      await deleteConversationForCurrentUser(conversation.id);
      if (activeUserIdRef.current !== expectedUserId) return;
      setDeleteTarget(null);
      setSheetFor(null);
    } catch (error) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setConversations(previous);
      const message = error?.message || 'Please try again.';
      setDeleteError(message);
    } finally {
      if (activeUserIdRef.current === expectedUserId) setDeleting(false);
    }
  }

  function confirmDeleteConversation(conversation) {
    if (!conversation) return;
    setDeleteError('');
    setDeleteTarget(conversation);
  }

  async function handleConfirmDeleteConversation() {
    await performDeleteConversation(deleteTarget);
  }

  // Live presence overrides the stored online flag for 1:1 rows —
  // "online" now means "has the app open right now".
  function withPresence(conversation) {
    if (!SUPABASE_ENABLED || conversation.isGroup || !conversation.participant?.id) return conversation;
    return {
      ...conversation,
      participant: { ...conversation.participant, online: onlineIds.has(conversation.participant.id) },
    };
  }

  // Inbox search is limited to loaded conversations and their latest preview.
  // Global people/group/message-history search belongs in a dedicated experience.
  const selectedFolder = customFolders.find((folder) => `custom:${folder.id}` === activeFilter);
  const filtered = selectedFolder
    ? filterByChatFolder(conversations, selectedFolder).filter((conversation) => {
        const needle = String(query || '').trim().toLocaleLowerCase();
        return !needle || [conversation?.participant?.name, conversation?.name, conversation?.lastMessage].filter((part) => typeof part === 'string').join(' ').toLocaleLowerCase().includes(needle);
      })
    : filterChatList(conversations, activeFilter, query);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }}>
      <View style={[styles.header, { paddingHorizontal: spacing.md }, compactVerticalLayout && { minHeight: 64, marginBottom: 6 }]}>
        <View style={styles.titleRow}>
          <Knot size={30} signalColor={mood.signal} threadColor={mood.thread} strokeWidth={5} animated />
          <View style={styles.brandCopy}>
            <Text numberOfLines={1} style={[typography.small, styles.brandEyebrow, { color: colors.warning }]}>YOUR SPACE</Text>
            <Text numberOfLines={1} style={[typography.title, { color: colors.textPrimary }]}>Chats</Text>
            {!compactVerticalLayout ? <Text numberOfLines={1} style={[typography.small, styles.brandSubtitle, { color: colors.textSecondary }]}>Your people, close.</Text> : null}
          </View>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.cameraBtn, { backgroundColor: colors.accent, borderColor: hexToRgba(colors.accent, 0.5), shadowColor: colors.accent }]}
            onPress={() => navigateToUpdates(navigation)}
            accessibilityLabel="Open camera and updates"
            accessibilityRole="button"
          >
            <Ionicons name="camera" size={19} color={colors.onAccent} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.draftsBtn, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.pill }]}
            onPress={() => navigation.navigate('Drafts')}
            accessibilityLabel="Open unsent drafts"
            accessibilityRole="button"
          >
            <Ionicons name="document-text-outline" size={19} color={colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.newChatBtn, { backgroundColor: colors.primary, borderRadius: radii.pill }]}
            onPress={() => navigation.navigate('NewChat')}
            accessibilityLabel="Start a new chat"
            accessibilityRole="button"
          >
            <Ionicons name="add" size={22} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {crownAccessInvite && !crownInviteDismissed ? (
        <View style={{ marginHorizontal: spacing.md, marginBottom: spacing.sm, padding: spacing.sm, borderRadius: radii.md || 14, borderWidth: 1, borderColor: hexToRgba(colors.primary, 0.32), backgroundColor: hexToRgba(colors.primary, 0.08), flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
          <TouchableOpacity onPress={() => navigation.navigate('Notifications')} accessibilityRole="button" accessibilityLabel="Review staff invitation in Notifications" style={{ flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' }}>
            <Text numberOfLines={1} style={[typography.bodyStrong, { color: colors.textPrimary }]}>Staff invitation received</Text>
            <Text numberOfLines={1} style={[typography.small, { color: colors.textSecondary }]}>Review your private invitation in Notifications</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setCrownInviteDismissed(true)} accessibilityRole="button" accessibilityLabel="Dismiss staff invitation banner" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={18} color={colors.textSecondary} /></TouchableOpacity>
        </View>
      ) : null}

      <View style={{ marginBottom: compactVerticalLayout ? spacing.xs : spacing.sm }}>
        <View style={[styles.storyHeading, compactVerticalLayout && { marginBottom: 5 }]}>
          <View style={{ gap: 1 }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Moments</Text>
            {!compactVerticalLayout ? <Text style={[typography.small, { color: colors.textSecondary, fontSize: 10, letterSpacing: 1.05 }]}>FROM YOUR CIRCLE</Text> : null}
          </View>
          <TouchableOpacity onPress={() => navigateToUpdates(navigation)} accessibilityRole="button" accessibilityLabel="See all moments" style={{ minHeight: 48, paddingHorizontal: 8, justifyContent: 'center' }}>
            <Text style={[typography.small, { color: colors.primary, letterSpacing: 0.7 }]}>VIEW ALL</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.storyTray, compactVerticalLayout && { gap: 10 }]}>
          <TouchableOpacity onPress={() => navigateToUpdates(navigation)} accessibilityRole="button" accessibilityLabel="Add or view your story" style={[styles.storyItem, compactVerticalLayout && { width: 56 }]}>
            <View style={[styles.storyRing, compactVerticalLayout && { width: 54, height: 54, borderRadius: 27 }, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Avatar name={ownProfile?.name || "You"} color={ownProfile?.avatarColor || colors.primary} imageUrl={ownProfile?.avatarUrl || ownProfile?.avatar_url} size={compactVerticalLayout ? 44 : 52} />
              <View style={[styles.storyAdd, { backgroundColor: colors.primary, borderColor: colors.background }]}>
                <Ionicons name="add" size={14} color={colors.onPrimary} />
              </View>
            </View>
            <Text numberOfLines={1} style={[typography.small, { color: colors.textSecondary, marginTop: 6 }]}>Your story</Text>
          </TouchableOpacity>
          {storyGroups.filter((group) => !group.isOwn).map((group) => (
            <TouchableOpacity key={group.userId} onPress={() => navigateToUpdates(navigation, { userId: group.userId })} accessibilityRole="button" accessibilityLabel={`Open moments from ${group.name}`} style={[styles.storyItem, compactVerticalLayout && { width: 56 }]}>
              <View style={[styles.storyRing, compactVerticalLayout && { width: 54, height: 54, borderRadius: 27 }, { borderColor: group.unseenCount > 0 ? colors.primary : colors.border, backgroundColor: group.unseenCount > 0 ? hexToRgba(colors.primary, 0.16) : colors.surface }]}>
                <View style={[styles.storyInnerRing, compactVerticalLayout && { borderRadius: 25 }, { borderColor: colors.background }]}>
                  <Avatar name={group.name} color={group.avatarColor || colors.accent} imageUrl={group.avatarUrl} online={onlineIds.has(group.userId) ? true : undefined} size={compactVerticalLayout ? 44 : 52} />
                </View>
              </View>
              <Text numberOfLines={1} style={[typography.small, { color: colors.textSecondary, marginTop: 6 }]}>{group.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <View style={{ paddingHorizontal: spacing.md, marginBottom: compactVerticalLayout ? spacing.xs : spacing.sm }}>
        <GlassCard noPadding intensity={28} tintAlpha={0.42} glow>
          <View style={[styles.searchBar, compactVerticalLayout && { minHeight: 44 }]}>
            <Ionicons name="search" size={16} color={colors.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search loaded chats"
              placeholderTextColor={colors.textSecondary}
              style={[typography.body, { color: colors.textPrimary, marginLeft: 8, flex: 1, minWidth: 0 }]}
              accessibilityLabel="Search chats"
            />
          </View>
        </GlassCard>
      </View>

      <View style={{ flexGrow: 0, flexShrink: 0, marginBottom: compactVerticalLayout ? spacing.xs : spacing.sm }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm, gap: 8 }}
        >
          {[...FILTERS, ...customFolders.map((folder) => ({ key: `custom:${folder.id}`, label: folder.name }))].map((filter) => {
          const active = activeFilter === filter.key;
          return (
            <TouchableOpacity
              key={filter.key}
              onPress={() => setActiveFilter(filter.key)}
              accessibilityLabel={`${filter.label} filter`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <View
                style={[
                  styles.filterPill,
                  compactVerticalLayout && { minHeight: 44 },
                  {
                    backgroundColor: active ? colors.primary : hexToRgba(colors.surface, 0.6),
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[typography.caption, { color: active ? colors.onPrimary : colors.textSecondary }]}>{filter.label}</Text>
              </View>
            </TouchableOpacity>
          );
          })}
          <TouchableOpacity
            onPress={() => navigation.navigate('ChatFolders')}
            accessibilityRole="button"
            accessibilityLabel="Manage chat folders"
            style={{ minHeight: compactVerticalLayout ? 44 : 48, paddingHorizontal: spacing.md, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: hexToRgba(colors.surface, 0.6), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs }}
          >
            <Ionicons name="folder-open-outline" size={15} color={colors.primary} />
            <Text style={[typography.caption, { color: colors.textSecondary }]}>Manage</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {!SUPABASE_ENABLED && (
        <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.sm }}>
          <View style={[styles.demoPill, { backgroundColor: hexToRgba(colors.gold, 0.14), borderColor: hexToRgba(colors.gold, 0.35) }]}>
            <Ionicons name="flask-outline" size={13} color={colors.gold} />
            <Text style={[typography.small, { color: colors.gold, marginLeft: 6 }]}>
              DEMO DATA — connect Supabase to go live
            </Text>
          </View>
        </View>
      )}

      {conversationActionError ? (
        <View style={{ marginHorizontal: spacing.md, marginBottom: spacing.sm, padding: spacing.sm, borderRadius: radii.md || 12, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
          <Text accessibilityRole="alert" style={[typography.caption, { color: colors.textPrimary, flex: 1, minWidth: 0, marginHorizontal: spacing.sm }]}>{conversationActionError}</Text>
          <TouchableOpacity onPress={() => setConversationActionError('')} accessibilityRole="button" accessibilityLabel="Dismiss chat action error" style={{ minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : null}

      <FlatList keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={50}
        windowSize={9}
        style={{ flex: 1 }}
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: tabBarHeight + spacing.lg }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        renderItem={({ item }) => (
          <ChatListItem
            conversation={withPresence(item)}
            onPress={() => navigation.navigate('Chat', { conversation: withPresence(item) })}
            onLongPressActions={() => setSheetFor(item)}
            onOpenActions={() => setSheetFor(item)}
          />
        )}
        ListFooterComponent={
          loadingMore ? (
            <View accessibilityLiveRegion="polite" style={{ paddingVertical: spacing.md, alignItems: 'center' }}>
              <ActivityIndicator color={colors.textSecondary} />
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: spacing.xs }]}>Loading older chats…</Text>
            </View>
          ) : loadMoreError ? (
            <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.md, alignItems: 'center' }}>
              <Text accessibilityRole="alert" style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.sm }]}>{loadMoreError}</Text>
              <TouchableOpacity onPress={handleLoadMore} accessibilityRole="button" accessibilityLabel="Retry loading older chats" style={{ minHeight: 48, paddingHorizontal: spacing.lg, justifyContent: 'center', borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border }}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Retry loading older chats</Text>
              </TouchableOpacity>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <View style={{ paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl || spacing.xl, alignItems: 'center' }}>
            {initialLoading ? (
              <>
                <ActivityIndicator color={colors.primary} size="large" />
                <Text accessibilityRole="text" style={[typography.body, { color: colors.textSecondary, marginTop: spacing.md }]}>Loading your conversations…</Text>
              </>
            ) : loadError ? (
              <>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md }}>
                  <Ionicons name="cloud-offline-outline" size={28} color={colors.textSecondary} />
                </View>
                <Text accessibilityRole="header" style={[typography.bodyStrong, { color: colors.textPrimary, marginBottom: spacing.xs, textAlign: 'center' }]}>Your chats couldn't load</Text>
                <Text accessibilityRole="alert" style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.md }]}>{loadError}</Text>
                <TouchableOpacity onPress={() => load().catch(() => {})} accessibilityRole="button" accessibilityLabel="Retry loading chats" style={{ minHeight: 48, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={[typography.bodyStrong, { color: colors.onPrimary }]}>Try again</Text>
                </TouchableOpacity>
              </>
            ) : query.trim() ? (
              <>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md }}>
                  <Ionicons name="search-outline" size={28} color={colors.textSecondary} />
                </View>
                <Text accessibilityRole="header" style={[typography.bodyStrong, { color: colors.textPrimary, marginBottom: spacing.xs }]}>No matches found</Text>
                <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.md }]}>Try another chat name or recent message preview.</Text>
                <TouchableOpacity onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear chat search" style={{ minHeight: 48, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Clear search</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md }}>
                  <Ionicons name={activeFilter === 'all' ? 'chatbubbles-outline' : 'filter-outline'} size={30} color={colors.primary} />
                </View>
                <Text accessibilityRole="header" style={[typography.bodyStrong, { color: colors.textPrimary, marginBottom: spacing.xs }]}>{activeFilter === 'all' ? 'Your conversations start here' : `No ${activeFilter} chats yet`}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.md }]}>{activeFilter === 'all' ? 'Start a private conversation or create a group. Your chats will appear here.' : 'Try another filter, or start a conversation to build your chat list.'}</Text>
                {activeFilter === 'all' ? (
                  <TouchableOpacity onPress={() => navigation.navigate('NewChat')} accessibilityRole="button" accessibilityLabel="Start your first chat" style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radii.pill, backgroundColor: colors.primary }}>
                    <Ionicons name="add" size={19} color={colors.onPrimary} />
                    <Text style={[typography.bodyStrong, { color: colors.onPrimary, marginLeft: spacing.xs }]}>Start a chat</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>
        }
      />
      </View>



      {/* The action sheet is reachable from the visible row overflow and
          the retained long-press shortcut. */}
      <ActionSheet
        visible={Boolean(sheetFor)}
        title={sheetFor?.participant?.name}
        options={
          sheetFor
            ? [
                {
                  key: 'favorite',
                  label: sheetFor.isFavorite ? 'Remove from favorites' : 'Add to favorites',
                  icon: sheetFor.isFavorite ? 'star' : 'star-outline',
                  onPress: () => { handleToggleFavorite(sheetFor); setSheetFor(null); },
                },
                {
                  key: 'mute',
                  label: sheetFor.isMuted ? 'Unmute' : 'Mute notifications',
                  icon: sheetFor.isMuted ? 'volume-high-outline' : 'volume-mute-outline',
                  onPress: () => { handleToggleMute(sheetFor); setSheetFor(null); },
                },
                {
                  key: 'archive',
                  label: sheetFor.isArchived ? 'Unarchive' : 'Archive',
                  icon: 'archive-outline',
                  onPress: () => { handleToggleArchive(sheetFor); setSheetFor(null); },
                },
                {
                  key: 'delete',
                  label: 'Delete chat',
                  icon: 'trash-outline',
                  destructive: true,
                  onPress: () => {
                    const conversation = sheetFor;
                    setSheetFor(null);
                    confirmDeleteConversation(conversation);
                  },
                },
              ]
            : []
        }
        onClose={() => setSheetFor(null)}
      />

      <Modal
        visible={Boolean(deleteTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: spacing.lg,
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
          }}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 420,
              alignSelf: 'center',
              padding: spacing.lg,
              borderRadius: 16,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Text
              style={[
                typography.title,
                { color: colors.textPrimary, marginBottom: spacing.sm },
              ]}
            >
              Delete this chat?
            </Text>

            <Text
              style={[
                typography.body,
                { color: colors.textSecondary, marginBottom: spacing.md },
              ]}
            >
              This removes the chat from your list. Other participants will
              keep their chat and message history.
            </Text>

            {deleteError ? (
              <Text
                accessibilityRole="alert"
                style={{
                  color: colors.danger,
                  marginBottom: spacing.md,
                }}
              >
                Could not delete chat: {deleteError}
              </Text>
            ) : null}

            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: spacing.sm,
                flexWrap: 'wrap',
              }}
            >
              <TouchableOpacity
                disabled={deleting}
                onPress={() => {
                  setDeleteTarget(null);
                  setDeleteError('');
                }}
                accessibilityRole="button"
                accessibilityLabel="Cancel delete chat"
                style={{
                  minWidth: 88,
                  minHeight: 48,
                  paddingVertical: spacing.sm,
                  paddingHorizontal: spacing.md,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: colors.textPrimary }}>
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={deleting}
                onPress={handleConfirmDeleteConversation}
                accessibilityRole="button"
                accessibilityLabel="Confirm delete chat"
                style={{
                  minWidth: 112,
                  minHeight: 48,
                  paddingVertical: spacing.sm,
                  paddingHorizontal: spacing.md,
                  borderRadius: 10,
                  backgroundColor: deleting ? colors.border : colors.danger,
                  opacity: deleting ? 0.7 : 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: colors.onDanger, fontWeight: '600' }}>
                  {deleting ? 'Deleting…' : 'Delete chat'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  storyHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 9 },
  storyTray: { paddingHorizontal: 16, gap: 14 },
  storyItem: { width: 64, alignItems: 'center' },
  storyRing: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  storyInnerRing: { borderWidth: 2, borderRadius: 30, padding: 2 },
  storyAdd: { position: 'absolute', right: -1, bottom: -1, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  draftsBtn: { width: 48, height: 48, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  cameraBtn: { width: 48, height: 48, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 15, shadowOpacity: 0.34, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 5 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 76, marginBottom: 10, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, gap: 9 },
  brandCopy: { flex: 1, minWidth: 0, gap: 0 },
  brandEyebrow: { fontSize: 9, lineHeight: 13, letterSpacing: 1.15, fontWeight: '800' },
  brandSubtitle: { fontSize: 10.5, lineHeight: 15, letterSpacing: 0.1 },
  newChatBtn: { width: 48, height: 48, minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  searchBar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 9 },
  filterPill: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  demoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
});
