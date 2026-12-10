import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./ChatListScreen.js', import.meta.url), 'utf8');

test('inbox filter chips keep a 48-point minimum touch height with centered labels', () => {
  assert.match(screen, /filterPill: \{ minHeight: 48/);
  assert.match(screen, /filterPill: \{[^}]*alignItems: 'center'[^}]*justifyContent: 'center'/);
});

test('inbox filters expose the selected state to assistive technology', () => {
  assert.ok(screen.includes('accessibilityRole="button"'));
  assert.ok(screen.includes('accessibilityState={{ selected: active }}'));
  assert.ok(screen.includes('accessibilityLabel={`${filter.label} filter`}'));
});

test('Chats header actions and search field keep moderate accessible dimensions', () => {
  assert.match(screen, /cameraBtn: \{ width: 48, height: 48, minWidth: 48, minHeight: 48/);
  assert.match(screen, /draftsBtn: \{ width: 48, height: 48, minWidth: 48, minHeight: 48/);
  assert.match(screen, /newChatBtn: \{ width: 48, height: 48, minWidth: 48, minHeight: 48/);
  assert.match(screen, /searchBar: \{ minHeight: 48/);
  assert.match(screen, /accessibilityLabel="See all moments" style=\{\{ minHeight: 48/);
});


test('inbox refreshes while focused from realtime message and participant changes', () => {
  assert.ok(screen.includes('subscribeToConversationListChanges'));
  assert.ok(screen.includes('useFocusEffect(useCallback(() => {'));
  assert.ok(screen.includes('setTimeout(() => {'));
  assert.ok(screen.includes('load().catch(() => {})'));
  assert.ok(screen.includes('unsubscribe()'));
  assert.ok(screen.includes('loadRequestRef.current'));
  assert.ok(screen.includes('AppState.addEventListener(\'change\''));
  assert.ok(screen.includes('state === \'active\' && active'));
  assert.ok(screen.includes('AppState.currentState && AppState.currentState !== \'active\''));
});


test('chat-list story tray reads seen markers for the active account and invalidates stale loads', () => {
  assert.ok(screen.includes('readSeenStatusIds(AsyncStorage, userId)'));
  assert.ok(screen.includes('}, [ownProfile?.id]);'));
  assert.ok(screen.includes('const userId = ownProfile?.id;'));
  assert.ok(screen.includes('if (!alive) return;'));
  assert.equal(screen.includes('readSeenStatusIds(AsyncStorage)'), false);
});


test('chat list clears conversations, folders, story groups and filters when auth owner changes', () => {
  assert.ok(screen.includes("import { supabase, SUPABASE_ENABLED } from '../services/supabaseClient'"));
  assert.ok(screen.includes('const activeUserIdRef = useRef(undefined)'));
  assert.ok(screen.includes('supabase.auth.onAuthStateChange'));
  assert.ok(screen.includes('const nextUserId = session?.user?.id || null'));
  assert.ok(screen.includes('clearAccountScopedState()'));
  assert.ok(screen.includes('setConversations([])'));
  assert.ok(screen.includes('setCustomFolders([])'));
  assert.ok(screen.includes('setStoryGroups([])'));
  assert.ok(screen.includes("setActiveFilter('all')"));
  assert.ok(screen.includes('data?.subscription?.unsubscribe?.()'));
});

test('chat list history and pagination reject stale responses from a previous account', () => {
  assert.ok(screen.includes('activeUserIdRef.current === expectedUserId'));
  assert.ok(screen.includes('requestId === loadRequestRef.current'));
  assert.ok(screen.includes('requestId !== loadMoreRequestRef.current'));
  assert.ok(screen.includes('loadMoreRequestRef.current += 1'));
  assert.ok(screen.includes('if (SUPABASE_ENABLED && !expectedUserId)'));
});

test('chat list realtime and presence subscriptions follow the active account', () => {
  assert.ok(screen.includes('activeUserIdRef.current === ownProfile?.id'));
  assert.ok(screen.includes('[load, ownProfile?.id]'));
});


test('chat list optimistic actions and deletes cannot restore old-account conversations', () => {
  assert.ok(screen.includes('const expectedUserId = activeUserIdRef.current'));
  assert.ok(screen.includes('if (activeUserIdRef.current !== expectedUserId) return'));
  assert.ok(screen.includes('if (activeUserIdRef.current === expectedUserId) setDeleting(false)'));
  assert.ok(screen.includes('if (activeUserIdRef.current === expectedUserId) pendingConversationActions.current.delete(actionKey)'));
});


test('inbox conversation list uses a bounded virtualized render window', () => {
  assert.ok(screen.includes('initialNumToRender={12}'));
  assert.ok(screen.includes('maxToRenderPerBatch={10}'));
  assert.ok(screen.includes('updateCellsBatchingPeriod={50}'));
  assert.ok(screen.includes('windowSize={9}'));
  assert.ok(screen.includes('onEndReached={handleLoadMore}'));
});


test('Crown Aurora inbox uses a distinctive brand lockup and clear content hierarchy', () => {
  assert.ok(screen.includes('YOUR SPACE'));
  assert.ok(screen.includes('Your people, close.'));
  assert.ok(screen.includes('FROM YOUR CIRCLE'));
  assert.ok(screen.includes('Find a person, group or message'));
  assert.ok(screen.includes('letterSpacing: 1.15'));
  assert.ok(screen.includes('numberOfLines={1}'));
});

test('Crown Aurora inbox keeps the header compact and its primary actions touch-friendly', () => {
  assert.match(screen, /header: \{[^}]*minHeight: 76/);
  assert.match(screen, /brandCopy: \{ flex: 1, minWidth: 0/);
  assert.match(screen, /cameraBtn: \{ width: 48, height: 48/);
  assert.match(screen, /newChatBtn: \{ width: 48, height: 48/);
});


test('Crown Access pending invitations proactively open a private chat-home prompt', () => {
  assert.match(screen, /listMyStaffInvitations/);
  assert.match(screen, /setInterval\(checkInvitations, 45000\)/);
  assert.match(screen, /You have a staff invitation/);
  assert.match(screen, /Review staff invitation/);
  assert.match(screen, /navigation\.navigate\('Notifications'\)/);
  assert.match(screen, /lastCrownPromptIdRef/);
});


test('Crown Access pending invitations proactively open a private chat-home prompt', () => {
  assert.match(screen, /listMyStaffInvitations/);
  assert.match(screen, /setInterval\(checkInvitations, 45000\)/);
  assert.match(screen, /You have a staff invitation/);
  assert.match(screen, /Review staff invitation/);
  assert.match(screen, /navigation\.navigate\('Notifications'\)/);
  assert.match(screen, /lastCrownPromptIdRef/);
});
