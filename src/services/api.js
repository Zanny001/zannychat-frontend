import { normalizeEmail, parseRecoveryCallback } from '../utils/authValidation';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { getOAuthRedirectUrl, getPasswordRecoveryRedirectUrl } from '../utils/oauthRedirect';
import { getSafeMessageSendError } from '../utils/safeMessagingError';
import { retryTransient } from '../utils/retry';
import { subscribeToConversationListEvents } from './conversationListRealtime';
import { subscribeToParticipantReadState } from './participantReadStateRealtime';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { clearDraftsForUser } from './drafts';
import { clearPinnedMessagesForUser } from './pinnedMessages';
import { clearPendingMessagesForUser } from './messageOutbox';
import { clearPendingAttachmentsForUser } from './attachmentOutbox';
import { clearStatusDraft } from '../utils/statusDraftStorage';
import { clearStatusDraftMediaForUser } from '../utils/statusDraftMedia';
import { clearChannelPostDraftsForUser } from '../utils/channelDraftStorage';
import { clearSavedMessagesForUser } from './savedMessages';
import { clearChatFoldersForUser } from './chatFolders';
import { clearMemberFavoritesForUser } from '../utils/memberFavorites';
import { supabase, SUPABASE_ENABLED, SUPABASE_URL } from './supabaseClient';
import { backendFetch, BACKEND_ENABLED } from './backendClient';
import { validateMessageCursor } from '../utils/messagePagination';
import { getActiveVoipPushToken, getActiveApnsAlertToken } from './voipPushTokenState';
import { isMissingRpcFunction } from './rpcErrors';
import { cleanupExpoPushTokensForSignOut } from './pushTokenCleanup';
import { stopPresence } from './presence';
import {
  CURRENT_USER,
  MOCK_CONTACTS,
  MOCK_CONVERSATIONS,
  MOCK_MESSAGES,
} from './mockData';

// ---------------------------------------------------------------------
// This file is the ONLY place that knows whether ZannyChat is talking
// to a real backend or running on local mock data — AND the only place
// that knows Supabase's raw rows are snake_case (sender_id, avatar_url)
// while every screen was built against mock data's camelCase shape
// (senderId, avatarUrl). The normalize* functions below are what make
// that invisible to screens. Skipping this was a real bug, not just
// style: without it every message from a real account would render as
// "theirs" (item.senderId is undefined on a raw row) and the chat list
// would crash on the raw join shape Supabase actually returns.
//
// Two backends are involved, each with its own flag:
//   SUPABASE_ENABLED — direct reads/writes for profiles, conversations,
//     and messages (see supabaseClient.js).
//   BACKEND_ENABLED — the Express service on Render, used only for the
//     handful of things a client shouldn't do directly: creating a
//     conversation (a multi-table write), AI features, and link
//     previews (see zannychat-backend's README for why).
//
// Actual Supabase schema (see zannychat-backend/supabase/migrations):
//   profiles(id, name, avatar_color, avatar_url, status, online)
//   conversations(id, created_at, name, is_group)
//   conversation_participants(conversation_id, user_id)
//   messages(id, conversation_id, sender_id, text, created_at, reply_to_id,
//            media_url, media_type, media_name, media_size, media_duration,
//            shared_user_id)
//   push_tokens(user_id, expo_push_token, platform)
// ---------------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Deliberately not Intl.DateTimeFormat / toLocaleTimeString — older
// Hermes builds have had inconsistent Intl support, and this is simple
// enough to just not depend on it at all.
function formatTimestamp(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    let hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const suffix = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${suffix}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';

  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

function mediaPreviewText(mediaType) {
  if (mediaType === 'image') return '📷 Photo';
  if (mediaType === 'file') return '📄 File';
  if (mediaType === 'voice') return '🎤 Voice message';
  if (mediaType === 'contact') return '👤 Contact';
  return '';
}

function normalizeProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    avatarColor: row.avatar_color,
    avatarUrl: row.avatar_url,
    status: row.status,
    online: row.online,
    username: row.username || null,
    zannychatId: row.zannychat_id || row.zannychatId || null,
  };
}

function normalizeMessage(row) {
  if (!row) return row;
  return {
    id: row.id,
    senderId: row.sender_id,
    senderName: row.sender?.name,
    text: row.text,
    createdAt: formatTimestamp(row.created_at),
    createdAtRaw: row.created_at,
    editedAt: row.edited_at || null,
    deletedAt: row.deleted_at || null,
    replyToId: row.reply_to_id,
    mediaUrl: row.media_url,
    mediaType: row.media_type,
    mediaName: row.media_name,
    mediaSize: row.media_size,
    mediaDuration: row.media_duration,
    sharedUserId: row.shared_user_id,
  };
}

// Chat media is stored privately. Database rows contain a storage:// marker
// (new writes) or a legacy Supabase public URL (existing rows); convert either
// to a short-lived signed URL only after the current user's Storage SELECT RLS
// policy confirms they belong to the conversation. Local mock URIs and other
// non-Supabase URLs are passed through unchanged.
const CHAT_MEDIA_BUCKET = 'chat-media';
const CHAT_MEDIA_SIGNED_URL_TTL_SECONDS = 24 * 60 * 60;

function isSafeChatMediaPath(path) {
  if (typeof path !== 'string' || !path || path.startsWith('/') || path.includes('\\')) return false;
  // Object paths are relative and must not contain dot segments. This avoids
  // signing malformed paths that could be interpreted differently by URL,
  // proxy, or Storage layers.
  const segments = path.split('/');
  return segments.length >= 2 && segments.every((segment) => segment && segment !== '.' && segment !== '..');
}

function chatMediaObjectPath(value) {
  if (typeof value !== 'string' || !value) return null;
  const marker = 'storage://chat-media/';
  if (value.startsWith(marker)) {
    const path = value.slice(marker.length);
    return isSafeChatMediaPath(path) ? path : null;
  }

  // Never treat an arbitrary third-party URL that happens to resemble a
  // Supabase Storage URL as authority to sign an object from our bucket.
  // Legacy rows are accepted only when their origin matches this project.
  let url;
  try {
    url = new URL(value);
  } catch (_) {
    return null;
  }
  if (url.origin !== SUPABASE_URL) return null;

  const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign)\/chat-media\/(.+)$/);
  if (!match) return null;
  try {
    const path = decodeURIComponent(match[1]);
    return isSafeChatMediaPath(path) ? path : null;
  } catch (_) {
    return null;
  }
}

async function normalizeMessageWithMedia(row) {
  const message = normalizeMessage(row);
  const path = chatMediaObjectPath(message?.mediaUrl);
  if (!path || !SUPABASE_ENABLED) return message;

  try {
    const { data, error } = await supabase.storage
      .from(CHAT_MEDIA_BUCKET)
      .createSignedUrl(path, CHAT_MEDIA_SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) return { ...message, mediaUrl: null };
    return { ...message, mediaUrl: data.signedUrl };
  } catch (_) {
    // A media signing failure should not make ordinary text history fail to load.
    return { ...message, mediaUrl: null };
  }
}

// row is one item from the nested conversations/participants/messages
// select in fetchConversations — see the query there for the exact
// shape this expects.
//
// Groups reuse the same `participant` field every screen already reads
// (ChatListItem, ChatScreen's header) rather than introducing a
// parallel shape — for a group it's a synthesized pseudo-participant
// (the group's name/color standing in for a person's), plus isGroup
// and memberCount for the places that do need to know the difference
// (Avatar's group badge, ChatBubble's sender-name label).
const GROUP_AVATAR_COLOR = '#3E7BFA';

// Unread count and favorite status both come from the CURRENT user's
// own row in conversation_participants (see 0004_unread_and_favorites.sql)
// — every participant has their own last_read_at and is_favorite, not a
// single shared value. Unread = messages from someone else, newer than
// my last_read_at (or every message from someone else, if I've never
// opened this conversation at all).
function normalizeConversation(row, currentUserId) {
  const participants = row.conversation_participants || [];
  const messages = [...(row.messages || [])].sort(
    (a, b) => new Date(a.created_at) - new Date(b.created_at)
  );
  const last = messages[messages.length - 1];
  const sortKey = last?.created_at || row.created_at;
  const lastMessage = last ? last.text || mediaPreviewText(last.media_type) : '';
  const lastMessageAt = formatTimestamp(sortKey);

  const mine = participants.find((p) => p.user_id === currentUserId);
  const myLastReadAt = row.my_last_read_at ? new Date(row.my_last_read_at) : null;
  const unreadCount = messages.filter(
    (m) => m.sender_id !== currentUserId && (!myLastReadAt || new Date(m.created_at) > myLastReadAt)
  ).length;
  const isFavorite = Boolean(mine?.is_favorite);
  const isMuted = Boolean(mine?.is_muted);
  const isArchived = Boolean(mine?.is_archived);

  if (row.is_group) {
    return {
      id: row.id,
      isGroup: true,
      memberCount: participants.length,
      participant: {
        name: row.name || 'Group',
        avatarColor: GROUP_AVATAR_COLOR,
        avatarUrl: null,
        online: false,
      },
      lastMessage,
      lastMessageAt,
      unreadCount,
      isFavorite,
      isMuted,
      isArchived,
      _sortKey: sortKey,
    };
  }

  const other = participants.find((p) => p.user_id !== currentUserId) || participants[0];
  const profile = normalizeProfile(other?.profiles) || {};

  return {
    id: row.id,
    isGroup: false,
    participant: {
      id: other?.user_id,
      name: profile.name || 'Unknown',
      avatarColor: profile.avatarColor || '#6C5CE7',
      avatarUrl: profile.avatarUrl,
      online: profile.online || false,
    },
    lastMessage,
    lastMessageAt,
    unreadCount,
    isFavorite,
    isMuted,
    isArchived,
    _sortKey: sortKey,
  };
}

// Mutable in-memory clones so mock mode "remembers" changes for the
// lifetime of the app session — sent messages, and now profile edits
// from EditProfileScreen.
const mockMessageStore = JSON.parse(JSON.stringify(MOCK_MESSAGES));
const mockUser = { ...CURRENT_USER };

export async function getCurrentUser() {
  if (!SUPABASE_ENABLED) return mockUser;

  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) return null;

  const [{ data, error }, { data: zannychatId, error: idError }] = await Promise.all([
    supabase.rpc('get_my_profile'),
    supabase.rpc('get_my_zannychat_id'),
  ]);
  if (error) throw error;
  if (idError) throw idError;
  const profile = Array.isArray(data) ? data[0] : data;
  if (!profile) throw new Error('Your profile is still being set up. Please try again.');
  const [resolved] = await resolveProfileAvatarUrls([profile]);
  return { ...normalizeProfile(resolved || profile), zannychatId: typeof zannychatId === 'string' ? zannychatId : null };
}

// Edits made in mock mode persist on mockUser for the session but
// don't survive an app restart — same honesty tradeoff as everything
// else that's mock-backed.
export async function updateProfile({ name, status, username }) {
  const normalizedUsername = username === undefined
    ? undefined
    : typeof username === 'string'
      ? username.trim().replace(/^@/, '').toLowerCase()
      : '';
  if (normalizedUsername !== undefined && !/^[a-z0-9_]{3,24}$/.test(normalizedUsername)) {
    throw new Error('Choose a username using 3–24 letters, numbers or underscores.');
  }

  if (!SUPABASE_ENABLED) {
    if (name !== undefined) mockUser.name = name;
    if (status !== undefined) mockUser.status = status;
    if (normalizedUsername !== undefined) mockUser.username = normalizedUsername;
    return mockUser;
  }

  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user?.id) throw new Error('Sign in to update your profile.');
  const { error } = await supabase
    .from('profiles')
    .update({ ...(name !== undefined && { name }), ...(status !== undefined && { status }), ...(normalizedUsername !== undefined && { username: normalizedUsername }) })
    .eq('id', authData.user.id);

  if (error?.code === '23505') throw new Error('That username is already taken. Try another one.');
  if (error) throw error;
  const savedProfile = await getCurrentUser();
  const profileMismatch = (name !== undefined && String(savedProfile?.name ?? '') !== String(name ?? ''))
    || (status !== undefined && String(savedProfile?.status ?? '') !== String(status ?? ''))
    || (normalizedUsername !== undefined
      && String(savedProfile?.username || '').trim().toLowerCase() !== normalizedUsername);
  if (profileMismatch) {
    throw new Error('Your profile changes could not be confirmed as saved. Please try again.');
  }
  return savedProfile;
}

const PROFILE_DETAIL_DEFAULTS = Object.freeze({
  about: '', occupation: '', location: '', website: '', birthday: null, pronouns: '',
  cover_image_url: null, cover_path: null, profile_visibility: 'everyone', show_location: false,
  show_occupation: false, show_website: true, show_birthday: false, show_pronouns: true,
  show_last_seen: false, show_online_status: true, show_read_receipts: true,
  photo_visibility: 'everyone', group_invite_permission: 'everyone',
  call_permission: 'everyone', status_audience: 'contacts',
});

export async function getMyProfileDetails() {
  if (!SUPABASE_ENABLED) return { ...PROFILE_DETAIL_DEFAULTS };
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Sign in to edit your profile.');
  const { data, error } = await supabase.from('profile_details').select('*').eq('user_id', authData.user.id).maybeSingle();
  if (error) throw error;
  const details = { ...PROFILE_DETAIL_DEFAULTS, ...(data || {}) };
  details.cover_image_url = details.cover_path
    ? await getPrivateProfileCoverUrl(authData.user.id)
    : null;
  return details;
}

function getLegacyAvatarStoragePath(avatarUrl, userId) {
  if (typeof avatarUrl !== 'string' || !avatarUrl || !userId) return null;
  try {
    const parsed = new URL(avatarUrl);
    const marker = '/storage/v1/object/public/avatars/';
    const markerIndex = parsed.pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    const objectPath = decodeURIComponent(parsed.pathname.slice(markerIndex + marker.length));
    if (!objectPath.startsWith(`${userId}/`) || objectPath.includes('..') || objectPath.includes('\\')) return null;
    return objectPath;
  } catch {
    return null;
  }
}

async function getOwnProfileRow() {
  const { data, error } = await supabase.rpc('get_my_profile');
  if (error) throw error;
  return Array.isArray(data) ? data[0] || null : data || null;
}

async function ensurePrivateAvatarCopy(userId, avatarUrl, currentAvatarPath) {
  if (typeof currentAvatarPath === 'string'
      && currentAvatarPath.startsWith(`${userId}/`)
      && !currentAvatarPath.includes('..')) {
    const { data: existingPrivateImage, error: privateReadError } = await supabase.storage.from('private-avatars').download(currentAvatarPath);
    if (!privateReadError && existingPrivateImage) return currentAvatarPath;
  }
  const legacyPath = getLegacyAvatarStoragePath(avatarUrl, userId);
  if (!legacyPath) {
    if (avatarUrl) throw new Error('Your existing profile photo could not be secured. Upload a new photo before changing its visibility.');
    return null;
  }
  const { data: image, error: downloadError } = await supabase.storage.from('avatars').download(legacyPath);
  if (downloadError || !image) throw downloadError || new Error('Could not prepare your existing profile photo for private access.');
  const { error: uploadError } = await supabase.storage.from('private-avatars').upload(legacyPath, image, {
    upsert: true,
    contentType: image.type || 'image/jpeg',
    cacheControl: '0',
  });
  if (uploadError) throw uploadError;
  const { error: detailsError } = await supabase.from('profile_details')
    .upsert({ user_id: userId, avatar_path: legacyPath }, { onConflict: 'user_id' });
  if (detailsError) throw detailsError;
  return legacyPath;
}

async function removeLegacyPublicAvatar(userId, avatarUrl) {
  const bucket = supabase.storage.from('avatars');
  const paths = new Set();
  const legacyPath = getLegacyAvatarStoragePath(avatarUrl, userId);
  if (legacyPath) paths.add(legacyPath);

  // Remove every legacy object owned by this profile, not only the current
  // pointer. Older uploads could otherwise remain publicly reachable.
  let offset = 0;
  while (true) {
    const { data, error } = await bucket.list(userId, { limit: 1000, offset });
    if (error) throw error;
    const entries = Array.isArray(data) ? data : [];
    for (const entry of entries) {
      if (entry?.id && typeof entry.name === 'string' && entry.name) {
        paths.add(`${userId}/${entry.name}`);
      }
    }
    if (entries.length < 1000) break;
    offset += entries.length;
  }

  const allPaths = [...paths];
  for (let start = 0; start < allPaths.length; start += 1000) {
    const { error } = await bucket.remove(allPaths.slice(start, start + 1000));
    if (error) throw error;
  }
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', userId);
  if (error) throw error;
}

async function ensureLegacyPublicAvatar(userId, avatarUrl, privatePath) {
  const existingPath = getLegacyAvatarStoragePath(avatarUrl, userId);
  if (existingPath) {
    const { data: existingImage, error: existingError } = await supabase.storage.from('avatars').download(existingPath);
    if (!existingError && existingImage) return avatarUrl;
  }
  if (!privatePath || !privatePath.startsWith(`${userId}/`) || privatePath.includes('..')) return null;
  const { data: image, error: downloadError } = await supabase.storage.from('private-avatars').download(privatePath);
  if (downloadError || !image) throw downloadError || new Error('Could not prepare your profile photo for public visibility.');
  const { error: uploadError } = await supabase.storage.from('avatars').upload(privatePath, image, {
    upsert: true,
    contentType: image.type || 'image/jpeg',
  });
  if (uploadError) throw uploadError;
  const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(privatePath);
  const publicUrl = publicUrlData?.publicUrl || null;
  if (!publicUrl) throw new Error('Could not create the public profile photo URL.');
  const { error: updateError } = await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', userId);
  if (updateError) throw updateError;
  return publicUrl;
}

async function syncAvatarVisibility(userId, nextProfileVisibility, nextPhotoVisibility) {
  const [profile, detailsResult] = await Promise.all([
    getOwnProfileRow(),
    supabase.from('profile_details').select('avatar_path').eq('user_id', userId).maybeSingle(),
  ]);
  if (detailsResult.error) throw detailsResult.error;
  const currentAvatarPath = detailsResult.data?.avatar_path || null;
  const needsPrivate = nextProfileVisibility !== 'everyone' || nextPhotoVisibility !== 'everyone';
  if (needsPrivate) {
    await ensurePrivateAvatarCopy(userId, profile?.avatar_url, currentAvatarPath);
    await removeLegacyPublicAvatar(userId, profile?.avatar_url);
    return;
  }
  await ensureLegacyPublicAvatar(userId, profile?.avatar_url, currentAvatarPath);
}

export async function updateMyProfileDetails(details = {}) {
  if (!SUPABASE_ENABLED) return { ...PROFILE_DETAIL_DEFAULTS, ...details };
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Sign in to edit your profile.');
  // cover_image_url is a temporary signed URL for rendering only.
  // Persist only cover_path; never write a signed or public URL to the row.
  const allowed = Object.keys(PROFILE_DETAIL_DEFAULTS).filter((key) => key !== 'cover_image_url');
  const row = { user_id: authData.user.id };
  for (const key of allowed) if (Object.prototype.hasOwnProperty.call(details, key)) row[key] = details[key];
  if (typeof row.website === 'string' && row.website.trim()) {
    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(row.website.trim()) ? row.website.trim() : `https://${row.website.trim()}`;
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) throw new Error('Enter a valid website URL.');
    row.website = parsed.href;
  }
  if (row.birthday === '') row.birthday = null;
  for (const key of ['profile_visibility', 'photo_visibility']) {
    if (row[key] !== undefined && !['everyone', 'contacts', 'nobody'].includes(row[key])) {
      throw new Error('Choose a valid profile visibility setting.');
    }
  }
  const { data: currentDetails, error: currentDetailsError } = await supabase
    .from('profile_details')
    .select('profile_visibility,photo_visibility')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (currentDetailsError) throw currentDetailsError;
  const currentProfileVisibility = currentDetails?.profile_visibility ?? 'everyone';
  const currentPhotoVisibility = currentDetails?.photo_visibility ?? 'everyone';
  const nextProfileVisibility = row.profile_visibility ?? currentProfileVisibility;
  const nextPhotoVisibility = row.photo_visibility ?? currentPhotoVisibility;
  const visibilityChanged = nextProfileVisibility !== currentProfileVisibility
    || nextPhotoVisibility !== currentPhotoVisibility;
  const needsPrivateAvatar = nextProfileVisibility !== 'everyone' || nextPhotoVisibility !== 'everyone';

  // Public storage objects are removed before a private transition. The
  // database RPC then verifies the private copy and blocks legacy direct writes.
  if (needsPrivateAvatar) {
    await syncAvatarVisibility(authData.user.id, nextProfileVisibility, nextPhotoVisibility);
  }

  const rowToSave = { ...row };
  if (visibilityChanged) {
    delete rowToSave.profile_visibility;
    delete rowToSave.photo_visibility;
  }
  const { data, error } = await supabase.from('profile_details').upsert(rowToSave, { onConflict: 'user_id' }).select('*').single();
  if (error) throw error;

  if (visibilityChanged) {
    const { error: visibilityError } = await supabase.rpc('update_my_profile_visibility', {
      p_profile_visibility: nextProfileVisibility,
      p_photo_visibility: nextPhotoVisibility,
    });
    if (visibilityError) throw visibilityError;
  }

  // For a public transition, make the preference public before creating the
  // public object. A failed copy leaves no public URL or object to expose.
  if (!needsPrivateAvatar) {
    await syncAvatarVisibility(authData.user.id, nextProfileVisibility, nextPhotoVisibility);
  }
  const saved = {
    ...PROFILE_DETAIL_DEFAULTS,
    ...data,
    profile_visibility: nextProfileVisibility,
    photo_visibility: nextPhotoVisibility,
  };
  saved.cover_image_url = saved.cover_path
    ? await getPrivateProfileCoverUrl(authData.user.id)
    : null;
  return saved;
}

export async function getPublicProfileDetails(userId) {
  if (!SUPABASE_ENABLED || !userId) return {};
  const { data, error } = await supabase.rpc('get_public_profile_details', { p_user_id: userId });
  if (error) throw error;
  return data || {};
}

async function readUploadArrayBuffer(source) {
  if (source && typeof source !== 'string' && typeof source.arrayBuffer === 'function') return source.arrayBuffer();
  if (typeof source !== 'string' || !source) throw new Error('The selected media file is unavailable.');
  const response = await fetch(source);
  if (!response.ok) throw new Error('Could not read the selected media file.');
  return response.arrayBuffer();
}

const MAX_PROFILE_MEDIA_BYTES = 10 * 1024 * 1024;

function assertProfileMediaSize(arrayBuffer) {
  if (arrayBuffer?.byteLength > MAX_PROFILE_MEDIA_BYTES) {
    const error = new Error('Profile pictures and covers must be 10 MiB or smaller.');
    error.code = 'FILE_TOO_LARGE';
    throw error;
  }
}

export async function uploadProfileCover(localUri, mimeType = 'image/jpeg') {
  if (!SUPABASE_ENABLED) return { path: null, url: localUri };
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) throw new Error('Not signed in');
  const extension = (mimeType.split('/')[1] || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'jpg';
  const objectPath = `${userId}/cover-${Date.now()}.${extension}`;
  const arrayBuffer = await readUploadArrayBuffer(localUri);
  assertProfileMediaSize(arrayBuffer);
  const { error: uploadError } = await supabase.storage
    .from('private-avatars')
    .upload(objectPath, arrayBuffer, { contentType: mimeType, upsert: true });
  if (uploadError) throw uploadError;
  const { data: signed, error: signError } = await supabase.storage
    .from('private-avatars')
    .createSignedUrl(objectPath, 3600);
  if (signError) throw signError;
  return { path: objectPath, url: signed?.signedUrl || null };
}

// Uploads a picked photo to the "avatars" bucket and points the
// profile at it. mimeType comes from whatever picked the file
// (expo-image-picker) — api.js stays free of Expo-specific APIs so
// screens are the only place that import them.
export async function uploadAvatar(localUri, mimeType = 'image/jpeg') {
  if (!SUPABASE_ENABLED) {
    mockUser.avatarUrl = localUri;
    return localUri;
  }

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) throw new Error('Not signed in');
  const safeMimeType = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(String(mimeType).toLowerCase())
    ? String(mimeType).toLowerCase()
    : 'image/jpeg';
  const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' })[safeMimeType];
  const path = `${userId}/avatar-${Date.now()}.${extension}`;
  const arrayBuffer = await readUploadArrayBuffer(localUri);
  assertProfileMediaSize(arrayBuffer);
  const [profile, detailsResult] = await Promise.all([
    getOwnProfileRow(),
    supabase.from('profile_details').select('profile_visibility,photo_visibility').eq('user_id', userId).maybeSingle(),
  ]);
  if (detailsResult.error) throw detailsResult.error;
  const needsPrivate = (detailsResult.data?.profile_visibility || 'everyone') !== 'everyone'
    || (detailsResult.data?.photo_visibility || 'everyone') !== 'everyone';
  const { error: privateUploadError } = await supabase.storage.from('private-avatars')
    .upload(path, arrayBuffer, { contentType: safeMimeType, upsert: true });
  if (privateUploadError) throw privateUploadError;

  let avatarUrl = null;
  if (!needsPrivate) {
    const { error: legacyUploadError } = await supabase.storage.from('avatars')
      .upload(path, arrayBuffer, { contentType: safeMimeType, upsert: true, cacheControl: '0' });
    if (legacyUploadError) throw legacyUploadError;
    const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(path);
    avatarUrl = publicUrlData?.publicUrl || null;
    if (!avatarUrl) throw new Error('Could not create the public profile photo URL.');
  } else {
    await removeLegacyPublicAvatar(userId, profile?.avatar_url);
  }

  const { error: detailsError } = await supabase.from('profile_details')
    .upsert({ user_id: userId, avatar_path: path }, { onConflict: 'user_id' });
  if (detailsError) throw detailsError;
  const { error: updateError } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', userId);
  if (updateError) throw updateError;

  if (avatarUrl) return avatarUrl;
  return await getPrivateProfileAvatarUrl(userId);
}

// Resolves a private cover only after the database checks profile visibility,
// photo visibility, contact relationship and bidirectional blocks.
export async function getPrivateProfileCoverUrl(userId, expiresIn = 3600) {
  if (!SUPABASE_ENABLED || !userId) return null;
  const { data: coverPath, error } = await supabase.rpc(
    'get_visible_profile_cover_path',
    { p_user_id: userId },
  );
  if (error) throw error;
  if (!coverPath || typeof coverPath !== 'string'
      || !coverPath.startsWith(`${userId}/`) || coverPath.includes('..')) return null;
  const { data: signed, error: signError } = await supabase.storage
    .from('private-avatars')
    .createSignedUrl(coverPath, expiresIn);
  if (signError) throw signError;
  return signed?.signedUrl || null;
}

// Resolves a private avatar only after Storage RLS evaluates the viewer's
// photo_visibility/contact/block relationship. The public legacy URL remains
// the fallback until every client has completed the staged cutover.
export async function getPrivateProfileAvatarUrl(userId, expiresIn = 3600) {
  if (!SUPABASE_ENABLED || !userId) return null;
  const { data: avatarPath, error } = await supabase.rpc('get_visible_profile_avatar_path', { p_user_id: userId });
  if (error) throw error;
  if (!avatarPath || typeof avatarPath !== 'string' || !avatarPath.startsWith(`${userId}/`) || avatarPath.includes('..')) return null;
  const { data: signed, error: signError } = await supabase.storage.from('private-avatars').createSignedUrl(avatarPath, expiresIn);
  if (signError) throw signError;
  return signed?.signedUrl || null;
}

// Resolves avatars in one bounded authorization query and one Storage signing
// request. A hidden profile never falls back to a public legacy URL.
export async function resolveProfileAvatarUrls(profiles = [], expiresIn = 3600) {
  if (!SUPABASE_ENABLED || !Array.isArray(profiles) || profiles.length === 0) return profiles || [];
  const ids = [...new Set(profiles.map((profile) => profile?.id).filter(Boolean))];
  if (!ids.length) return profiles;
  const accessRows = [];
  for (let start = 0; start < ids.length; start += 500) {
    const { data, error } = await supabase.rpc('get_visible_profile_avatar_paths', { p_user_ids: ids.slice(start, start + 500) });
    if (error) {
      if (isMissingRpcFunction(error, 'get_visible_profile_avatar_paths')) {
        // Fail closed during an incomplete backend rollout: public legacy URLs
        // cannot prove that the current viewer is allowed to see the photo.
        return profiles.map((profile) => ({ ...profile, avatar_url: null, avatarUrl: null }));
      }
      throw error;
    }
    accessRows.push(...(Array.isArray(data) ? data : []));
  }
  const accessById = new Map(accessRows.map((entry) => [entry.user_id, entry]));
  const pathEntries = accessRows.filter((entry) =>
    entry?.can_view && typeof entry.avatar_path === 'string'
    && entry.avatar_path.startsWith(`${entry.user_id}/`)
    && !entry.avatar_path.includes('..')
  );
  const paths = [...new Set(pathEntries.map((entry) => entry.avatar_path))];
  let signedByPath = new Map();
  if (paths.length) {
    const { data: signedRows, error: signError } = await supabase.storage.from('private-avatars').createSignedUrls(paths, expiresIn);
    if (signError) throw signError;
    signedByPath = new Map((signedRows || []).filter((entry) => entry?.signedUrl).map((entry) => [entry.path, entry.signedUrl]));
  }
  return profiles.map((profile) => {
    const access = accessById.get(profile?.id);
    if (!access?.can_view) return { ...profile, avatar_url: null, avatarUrl: null };
    const signedUrl = access.avatar_path ? signedByPath.get(access.avatar_path) : null;
    const legacyUrl = access.requires_private ? null : (profile.avatar_url || profile.avatarUrl || null);
    const avatarUrl = signedUrl || legacyUrl;
    return { ...profile, avatar_url: avatarUrl, avatarUrl };
  });
}

export async function signInWithEmail(email, password) {
  if (!SUPABASE_ENABLED) return { user: CURRENT_USER };
  const { data, error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(email, password, name) {
  if (!SUPABASE_ENABLED) return { user: { ...CURRENT_USER, name }, session: { mock: true }, requiresEmailConfirmation: false };
  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: { data: { name }, emailRedirectTo: getOAuthRedirectUrl() },
  });
  if (error) throw error;
  return { ...data, requiresEmailConfirmation: Boolean(data?.user && !data?.session) };
}

export async function verifySignupEmailOtp(email, token) {
  if (!SUPABASE_ENABLED) throw new Error('Email verification requires a configured Supabase project.');
  const normalizedEmail = normalizeEmail(email);
  const cleanToken = String(token || '').replace(/\s+/g, '');
  if (!/^[0-9]{6}$/.test(cleanToken)) throw new Error('Enter the 6-digit code from your email.');
  const { data, error } = await supabase.auth.verifyOtp({
    email: normalizedEmail,
    token: cleanToken,
    type: 'signup',
  });
  if (error) throw error;
  if (!data?.session || !data?.user) throw new Error('Verification did not create a session. Please sign in.');
  return data;
}

export async function resendSignupEmailOtp(email) {
  if (!SUPABASE_ENABLED) throw new Error('Email verification requires a configured Supabase project.');
  const normalizedEmail = normalizeEmail(email);
  const { error } = await supabase.auth.resend({ type: 'signup', email: normalizedEmail, options: { emailRedirectTo: getOAuthRedirectUrl() } });
  if (error) throw error;
  return { requested: true };
}

export async function requestPasswordReset(email) {
  if (!SUPABASE_ENABLED) return { mock: true };
  const normalizedEmail = normalizeEmail(email);
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
    // Add the hosted web origin and native scheme to Supabase Auth's redirect
    // allowlist. The browser callback is required for desktop recovery links.
    redirectTo: getPasswordRecoveryRedirectUrl(),
  });
  if (error) throw error;
  // Do not return whether an account exists; the UI always shows the same
  // generic success message to avoid account enumeration.
  return { requested: true };
}

export async function changePassword(newPassword) {
  if (!SUPABASE_ENABLED) throw new Error('Password changes require a configured Supabase account.');
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    throw new Error('Use a password between 8 and 128 characters.');
  }
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  if (!data?.user) throw new Error('Your session may have expired. Sign in again and retry.');
  return { updated: true };
}

export async function completePasswordReset(callbackUrl, newPassword) {
  if (!SUPABASE_ENABLED) throw new Error('Password reset requires a configured Supabase project.');
  // On web, Supabase JS consumes the PKCE code from the hosted callback URL
  // during client initialization. Verify that this is our same-origin recovery
  // route and then update only through the currently authenticated recovery session.
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    let parsedWebCallback = null;
    try { parsedWebCallback = new URL(callbackUrl); } catch (_) {}
    const isSameOriginRecovery = parsedWebCallback
      && parsedWebCallback.origin === window.location.origin
      && parsedWebCallback.searchParams.get('reset-password') === '1';
    if (isSameOriginRecovery) {
      const { data: currentSession, error: currentSessionError } = await supabase.auth.getSession();
      if (currentSessionError || !currentSession?.session) throw new Error('The recovery link is expired or invalid. Request a new one.');
      const { error: webUpdateError } = await supabase.auth.updateUser({ password: newPassword });
      if (webUpdateError) throw webUpdateError;
      return { updated: true };
    }
  }
  const callback = parseRecoveryCallback(callbackUrl);
  if (!callback) throw new Error('The recovery link is expired or invalid. Request a new one.');
  // Supabase can return a PKCE authorization code or implicit-flow tokens.
  // Exchange the code on this device when present so the stored PKCE verifier
  // is used; otherwise restore the recovery session from the token pair.
  const sessionResult = callback.code
    ? await supabase.auth.exchangeCodeForSession(callback.code)
    : await supabase.auth.setSession({ access_token: callback.accessToken, refresh_token: callback.refreshToken });
  if (sessionResult.error) throw sessionResult.error;
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
  return { updated: true };
}


// Permanently delete the authenticated account. Email/password users can
// reauthenticate with their password; OAuth users reauthenticate with their
// provider first. The backend independently enforces a fresh JWT auth_time.
export async function deleteAccount(currentPassword) {
  if (!SUPABASE_ENABLED || !BACKEND_ENABLED) {
    throw new Error('Account deletion requires a configured Supabase project and backend.');
  }
  if (currentPassword != null && typeof currentPassword !== 'string') {
    throw new Error('The password verification value is invalid.');
  }
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user?.email) {
    throw new Error('Your session has expired. Sign in again before deleting your account.');
  }
  if (currentPassword) {
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: normalizeEmail(userData.user.email),
      password: currentPassword,
    });
    if (reauthError) throw new Error('Password verification failed. Check your password and try again.');
  }

  try {
    await backendFetch('/account/delete', {
      method: 'POST',
      body: JSON.stringify({ confirmation: 'DELETE' }),
    });
  } catch (error) {
    if (/verify your password again|verify your password/i.test(error?.message || '')) {
      throw new Error('Your session is no longer recent enough. Re-verify with your sign-in provider, return here, and confirm deletion within five minutes.');
    }
    throw error;
  }
  // Account is already removed server-side. Clear this account's drafts,
  // pins, saved messages, folders, status/channel drafts and pending outbox records before dropping
  // the local session. Cleanup is best-effort, but its result is reported so
  // the user can clear app storage if the device storage adapter failed.
  const cleanupResults = await Promise.all([
    clearDraftsForUser(userData.user.id),
    clearPinnedMessagesForUser(userData.user.id),
    clearPendingMessagesForUser(userData.user.id),
    clearPendingAttachmentsForUser(userData.user.id),
    clearStatusDraft(AsyncStorage, userData.user.id),
    clearStatusDraftMediaForUser(FileSystem, userData.user.id),
    clearChannelPostDraftsForUser(AsyncStorage, userData.user.id),
    clearSavedMessagesForUser(userData.user.id),
    clearChatFoldersForUser(userData.user.id),
    clearMemberFavoritesForUser(AsyncStorage, userData.user.id),
  ].map((cleanup) => cleanup.catch(() => false)));
  const localCleanupComplete = cleanupResults.every(Boolean);
  let localSessionCleared = true;
  await stopPresence();
  try {
    const signOutResult = await supabase.auth.signOut({ scope: 'local' });
    localSessionCleared = !signOutResult?.error;
  } catch {
    localSessionCleared = false;
  }
  return { deleted: true, localCleanupComplete: localCleanupComplete && localSessionCleared };
}

export async function getSessionSecurityInfo() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Session management requires a connected account.');
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const session = sessionData?.session;
  if (!session) return null;
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  return {
    email: userData?.user?.email || session.user?.email || null,
    expiresAt: session.expires_at ? new Date(session.expires_at * 1000).toISOString() : null,
  };
}

async function removeExpoPushTokensBeforeSignOut(scope) {
  if (!SUPABASE_ENABLED || !supabase) return;
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    const userId = authData?.user?.id;
    if (!userId) return;

    await cleanupExpoPushTokensForSignOut({
      supabase,
      storage: AsyncStorage,
      userId,
      scope,
      resolveExpoPushToken: async () => {
        // Migration fallback for older app installs that predate the local
        // token cache. Never broaden local cleanup if resolution fails.
        if (!Device.isDevice) return null;
        const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
        if (!projectId) return null;
        const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
        return token || null;
      },
    });
  } catch (error) {
    // Keep the local token cache on failure so a later sign-out can retry.
    // Never fall back to deleting all devices for a local sign-out.
    console.warn('[push] Expo token cleanup during sign-out failed:', error?.message || error);
  }
}

async function removeVoipTokensBeforeSignOut(scope) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) return;
  try {
    if (scope === 'global') {
      await backendFetch('/calls/voip-token', {
        method: 'DELETE',
        body: JSON.stringify({ all: true }),
      });
      return;
    }
    // A local sign-out must remove every native push credential for this
    // device, including the separate standard APNs alert token on iOS.
    const tokens = [...new Set([getActiveVoipPushToken(), getActiveApnsAlertToken()].filter(Boolean))];
    for (const token of tokens) {
      await backendFetch('/calls/voip-token', {
        method: 'DELETE',
        body: JSON.stringify({ token }),
      });
    }
  } catch (error) {
    // Push cleanup is best-effort so a temporary backend outage never traps
    // the user in an authenticated session. The next sign-in re-registers
    // the current device token and replaces its previous owner association.
    console.warn('[calls] VoIP token cleanup during sign-out failed:', error?.message || error);
  }
}

export async function signOutThisDevice() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Session management requires a connected account.');
  await removeExpoPushTokensBeforeSignOut('local');
  await removeVoipTokensBeforeSignOut('local');
  await stopPresence();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
  return { signedOut: true, scope: 'local' };
}

export async function signOutEverywhere() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Session management requires a connected account.');
  await removeExpoPushTokensBeforeSignOut('global');
  await removeVoipTokensBeforeSignOut('global');
  await stopPresence();
  const { error } = await supabase.auth.signOut({ scope: 'global' });
  if (error) throw error;
  return { signedOut: true, scope: 'global' };
}

export async function signOut() {
  if (!SUPABASE_ENABLED || !supabase) return;
  // Settings logout is device-local; global revocation is explicit in Devices & sessions.
  await removeExpoPushTokensBeforeSignOut('local');
  await removeVoipTokensBeforeSignOut('local');
  await stopPresence();
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

// Excludes your own profile — without this, "New chat" showed yourself
// as a contact, and tapping it failed anyway (the backend explicitly
// rejects starting a conversation with yourself).
export async function fetchContactById(userId) {
  if (!SUPABASE_ENABLED) throw new Error('QR contact discovery requires a connected account.');
  if (typeof userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error('That QR code is not a valid ZannyChat contact.');
  }
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) throw new Error('Sign in before connecting to a contact.');
  if (authData.user.id === userId) throw new Error("That's your own QR code. Scan someone else's code.");
  // QR codes can introduce two people who have never chatted. The legacy
  // contact-directory RPC intentionally requires a shared conversation;
  // resolve the QR through the privacy-aware public profile lookup instead.
  const { data, error } = await supabase.rpc('get_public_profile_by_id', { p_user_id: userId });
  if (error) throw error;
  const profile = Array.isArray(data) ? data[0] : null;
  if (!profile) {
    throw new Error('profile is private, unavailable, or not discoverable');
  }
  const [resolved] = await resolveProfileAvatarUrls([profile]);
  return normalizeProfile(resolved || profile);
}

// Private phone discovery: send only numbers the user explicitly selects.
// Never log or persist the submitted phone list on the client.
export async function getPhoneDiscoverySettings() {
  return backendFetch('/discovery/enrollment');
}

export async function setPhoneDiscoverability(discoverable) {
  if (typeof discoverable !== 'boolean') throw new Error('Choose whether people can find you by phone.');
  return backendFetch('/discovery/enrollment', { method: 'POST', body: JSON.stringify({ discoverable }) });
}

export async function matchPhoneContacts(phones) {
  if (!Array.isArray(phones) || phones.length > 100) throw new Error('Match up to 100 selected phone numbers at a time.');
  return backendFetch('/discovery/match', { method: 'POST', body: JSON.stringify({ phones }) });
}

export async function fetchContacts() {
  if (!SUPABASE_ENABLED) return MOCK_CONTACTS;

  const { data, error } = await supabase.rpc('get_contact_directory');
  if (error) throw error;
  const resolved = await resolveProfileAvatarUrls(Array.isArray(data) ? data : []);
  return resolved.map(normalizeProfile);
}

// Search all discoverable members without exposing private auth metadata.
// The database RPC enforces profile visibility, block relationships and
// bounded pagination; the shared-chat directory remains a separate source.
export async function searchPublicProfiles(query, { limit = 20, offset = 0 } = {}) {
  const normalizedQuery = String(query || '').trim().replace(/^@/, '').toLowerCase();
  if (normalizedQuery.length < 2) return [];
  if (normalizedQuery.length > 40) throw new Error('Search must be 40 characters or fewer.');
  const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 30));
  const safeOffset = Math.max(0, Math.min(Number(offset) || 0, 1000));

  if (!SUPABASE_ENABLED) {
    return MOCK_CONTACTS.filter((member) =>
      [member.name, member.username].some((value) =>
        typeof value === 'string' && value.toLowerCase().includes(normalizedQuery)
      )
    ).slice(safeOffset, safeOffset + safeLimit);
  }

  const { data, error } = await supabase.rpc('search_public_profiles', {
    p_query: normalizedQuery,
    p_limit: safeLimit,
    p_offset: safeOffset,
  });
  if (error) throw error;
  const resolved = await resolveProfileAvatarUrls(Array.isArray(data) ? data : []);
  return resolved.map(normalizeProfile);
}

// Resolve one exact ten-digit ZannyChat ID. Unlike general people search, this
// never falls back to names or usernames and returns at most one visible profile.
export async function lookupPublicProfileByZannyChatId(value) {
  const zannychatId = String(value || '').trim();
  if (!/^\\d{10}$/.test(zannychatId)) throw new Error('Enter the full 10-digit ZannyChat ID.');
  if (!SUPABASE_ENABLED) {
    const match = MOCK_CONTACTS.find((member) => String(member.zannychatId || '') === zannychatId);
    return match ? [match] : [];
  }
  const { data, error } = await supabase.rpc('lookup_public_profile_by_zannychat_id', {
    p_zannychat_id: zannychatId,
  });
  if (error) throw error;
  const resolved = await resolveProfileAvatarUrls(Array.isArray(data) ? data : []);
  return resolved.map(normalizeProfile);
}

// Paginated since the Oct 2026 audit ("no pagination anywhere"): the
// conversation list pages by created_at desc, and each conversation's
// nested messages are capped at the 30 most recent — enough for the
// last-message preview and an unread count (which is therefore capped
// at 30; honest tradeoff, noted on the badge rather than fetching
// unbounded history per row like before).
// Server-backed scheduled messages. These helpers intentionally use the authenticated
// backend rather than direct Supabase writes because the queue is service-role-only.
export async function fetchScheduledMessages() {
  const result = await backendFetch('/conversations/scheduled-messages');
  return result.scheduledMessages || [];
}

export async function scheduleMessage(conversationId, text, scheduledFor) {
  if (typeof conversationId !== 'string' || !conversationId.trim()) throw new Error('A conversation is required');
  if (typeof text !== 'string' || !text.trim() || text.trim().length > 4000) throw new Error('Message text must be 1–4000 characters');
  if (typeof scheduledFor !== 'string' || !Number.isFinite(Date.parse(scheduledFor))) throw new Error('A valid scheduled date is required');
  const result = await backendFetch('/conversations/scheduled-messages', {
    method: 'POST',
    body: JSON.stringify({ conversationId, text: text.trim(), scheduledFor }),
  });
  return result.scheduledMessage;
}

export async function cancelScheduledMessage(scheduledMessageId) {
  if (typeof scheduledMessageId !== 'string' || !scheduledMessageId.trim()) throw new Error('A scheduled message ID is required');
  await backendFetch(`/conversations/scheduled-messages/${encodeURIComponent(scheduledMessageId)}`, { method: 'DELETE' });
  return true;
}

export async function fetchConversations({ limit = 50, offset = 0 } = {}) {
  if (!SUPABASE_ENABLED) return { conversations: MOCK_CONVERSATIONS, hasMore: false };

  const { data: authData } = await supabase.auth.getUser();
  const currentUserId = authData?.user?.id;

  const { data, error } = await supabase
    .from('conversations')
    .select(
      `id, created_at, name, is_group,
       conversation_participants(user_id, is_favorite, is_muted, is_archived),
       messages!messages_conversation_id_fkey(sender_id, text, created_at, media_type)`
    )
    .order('created_at', { ascending: false, referencedTable: 'messages' })
    .limit(30, { referencedTable: 'messages' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  // Group rows only need a member count in the chat list; avoid fetching
  // every group member's profile when only direct-chat peer identity is shown.
  const participantIds = [...new Set(
    (data || [])
      .filter((row) => !row.is_group)
      .flatMap((row) => (row.conversation_participants || []).map((participant) => participant.user_id))
      .filter(Boolean),
  )];
  const participantProfiles = [];
  for (let start = 0; start < participantIds.length; start += 500) {
    const { data: batchProfiles, error: participantProfilesError } = await supabase.rpc(
      'get_conversation_profile_directory',
      { p_user_ids: participantIds.slice(start, start + 500) },
    );
    if (participantProfilesError) throw participantProfilesError;
    participantProfiles.push(...(batchProfiles || []));
  }
  const profilesWithResolvedAvatars = await resolveProfileAvatarUrls(participantProfiles);
  const profilesById = new Map(profilesWithResolvedAvatars.map((profile) => [profile.id, profile]));
  for (const row of data || []) {
    row.conversation_participants = (row.conversation_participants || []).map((participant) => ({
      ...participant,
      profiles: profilesById.get(participant.user_id) || null,
    }));
  }

  let readCursors;
  const { data: rpcReadCursors, error: readCursorError } = await supabase.rpc('get_my_read_cursors');
  if (readCursorError) {
    if (!isMissingRpcFunction(readCursorError, 'get_my_read_cursors')) throw readCursorError;
    if (currentUserId) {
      const { data: participantRows, error: participantError } = await supabase
        .from('conversation_participants')
        .select('conversation_id, last_read_at')
        .eq('user_id', currentUserId);
      if (participantError) throw participantError;
      readCursors = participantRows;
    } else {
      readCursors = [];
    }
  } else {
    readCursors = rpcReadCursors;
  }
  const readCursorByConversation = new Map((readCursors || []).map((item) => [item.conversation_id, item.last_read_at]));
  for (const row of data || []) row.my_last_read_at = readCursorByConversation.get(row.id) || null;

  const conversations = data
    .map((row) => normalizeConversation(row, currentUserId))
    .sort((a, b) => new Date(b._sortKey) - new Date(a._sortKey))
    .map(({ _sortKey, ...rest }) => rest);

  return { conversations, hasMore: data.length === limit };
}

// Removes the current user's membership in a conversation. This is a
// user-scoped "delete chat": it removes the chat from this account's list
// without deleting the other participants' conversation or message history.
// The database must permit users to delete only their own participant row;
// if RLS rejects the operation, surface the error rather than pretending it worked.
export async function deleteConversationForCurrentUser(conversationId) {
  if (!SUPABASE_ENABLED) return;

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  const userId = authData?.user?.id;
  if (!userId) throw new Error('Sign in to delete a chat.');

  const { data, error } = await supabase
    .from('conversation_participants')
    .delete()
    .eq('conversation_id', conversationId)
    .eq('user_id', userId)
    .select('conversation_id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('This chat could not be deleted. You may no longer be a participant.');
  }
}

const CONVERSATION_HISTORY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function callConversationHistoryRpc(functionName, conversationId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Chat history management requires a connected ZannyChat account.');
  if (!CONVERSATION_HISTORY_UUID.test(String(conversationId || ''))) throw new Error('The conversation identifier is invalid.');
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData?.user?.id) throw new Error('Sign in to manage this chat history.');
  const { data, error } = await supabase.rpc(functionName, { p_conversation_id: conversationId });
  if (error) throw error;
  return Number(data) || 0;
}

export async function clearConversationHistoryForCurrentUser(conversationId) {
  return callConversationHistoryRpc('clear_my_conversation_history', conversationId);
}

export async function restoreConversationHistoryForCurrentUser(conversationId) {
  return callConversationHistoryRpc('restore_my_conversation_history', conversationId);
}

export async function getHiddenConversationHistoryCount(conversationId) {
  return callConversationHistoryRpc('get_my_hidden_conversation_history_count', conversationId);
}

// Called when ChatScreen gains focus — zeroes this conversation's
// unread count for the current user by advancing their own
// last_read_at, and (in a 1:1) is what the other person's "seen" tick
// is watching for via subscribeToParticipantUpdates below. Mock mode
// has nothing to persist this to, so it's a no-op there.
export async function markConversationRead(conversationId) {
  if (!SUPABASE_ENABLED) return;

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return;

  const { error } = await supabase
    .from('conversation_participants')
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function toggleFavorite(conversationId, isFavorite) {
  if (!SUPABASE_ENABLED) return;

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return;

  const { error } = await supabase
    .from('conversation_participants')
    .update({ is_favorite: isFavorite })
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);

  if (error) throw error;
}

// Returns { [userId]: last_read_at } for everyone in a conversation —
// what ChatScreen uses to compute each of its own messages' "seen"
// state at render time. Only meaningful in a 1:1 today (a group's
// "seen by 4 of 6" is a real feature this doesn't attempt — see the
// backend README).
export async function fetchParticipantReadState(conversationId) {
  if (!SUPABASE_ENABLED) return {};

  const { data, error } = await supabase.rpc('get_conversation_read_state', {
    p_conversation_id: conversationId,
  });

  if (error) throw error;
  return Object.fromEntries((data || []).map((row) => [row.user_id, row.last_read_at]));
}

// Live "seen" ticks: fires whenever ANYONE's last_read_at in this
// conversation changes (including your own, which the caller just
// ignores) — the same postgres_changes mechanism subscribeToMessages
// uses, just watching UPDATE on a different table.
export function subscribeToParticipantUpdates(conversationId, onUpdate) {
  if (!SUPABASE_ENABLED || !conversationId || typeof onUpdate !== 'function') return () => {};
  let active = true;
  const latestByUser = new Map();
  const emit = (user_id, last_read_at) => {
    if (!active || !user_id) return;
    const previous = latestByUser.get(user_id);
    // Read cursors are monotonic. Ignore a slower initial snapshot if a newer
    // Realtime UPDATE has already arrived while that snapshot was in flight.
    if (previous && (!last_read_at || (Date.parse(last_read_at) < Date.parse(previous)))) return;
    latestByUser.set(user_id, last_read_at ?? null);
    onUpdate({ user_id, last_read_at: last_read_at ?? null });
  };

  const unsubscribe = subscribeToParticipantReadState({
    supabase,
    enabled: SUPABASE_ENABLED,
    conversationId,
    onUpdate: (updated) => emit(updated.user_id, updated.last_read_at),
    onSubscribed: () => {
      fetchParticipantReadState(conversationId)
        .then((state) => {
          if (!active) return;
          for (const [user_id, last_read_at] of Object.entries(state)) emit(user_id, last_read_at);
        })
        .catch(() => {
          // Keep the Realtime channel alive; a later UPDATE or screen focus
          // will reconcile the read cursors after a transient RPC failure.
        });
    },
  });

  return () => {
    active = false;
    unsubscribe();
  };
}

// Starts a conversation with a contact. When the backend is deployed,
// this is a single trusted server call that creates the conversation
// and both participant rows together (see zannychat-backend's
// POST /conversations). Otherwise it falls back to a locally-faked
// conversation, same as before — good enough to demo the Chat screen
// without any backend at all.
export async function createConversation(participantId, participantProfile) {
  if (BACKEND_ENABLED && SUPABASE_ENABLED) {
    const conversation = await backendFetch('/conversations', {
      method: 'POST',
      body: JSON.stringify({ participantId }),
    });
    return {
      ...conversation,
      isGroup: false,
      participant: participantProfile,
      lastMessage: '',
      lastMessageAt: '',
      unreadCount: 0,
    };
  }

  return {
    id: `new-${participantId}`,
    isGroup: false,
    participant: participantProfile,
    lastMessage: '',
    lastMessageAt: '',
    unreadCount: 0,
  };
}

// Same idea as createConversation but for 2+ other people plus a name —
// see zannychat-backend's POST /conversations/group. memberProfiles is
// only used to synthesize a reasonable local object in mock mode /
// before the group's own member list has been fetched; the real
// `participant` (group name/color) always comes from the server round
// trip once BACKEND_ENABLED && SUPABASE_ENABLED.
export async function createGroupConversation(participantIds, name, memberProfiles = []) {
  if (BACKEND_ENABLED && SUPABASE_ENABLED) {
    const conversation = await backendFetch('/conversations/group', {
      method: 'POST',
      body: JSON.stringify({ participantIds, name }),
    });
    return {
      ...conversation,
      isGroup: true,
      memberCount: participantIds.length + 1,
      participant: {
        name,
        avatarColor: GROUP_AVATAR_COLOR,
        avatarUrl: null,
        online: false,
      },
      lastMessage: '',
      lastMessageAt: '',
      unreadCount: 0,
    };
  }

  return {
    id: `new-group-${Date.now()}`,
    isGroup: true,
    memberCount: memberProfiles.length + 1,
    participant: {
      name,
      avatarColor: GROUP_AVATAR_COLOR,
      avatarUrl: null,
      online: false,
    },
    lastMessage: '',
    lastMessageAt: '',
    unreadCount: 0,
  };
}

// Resolves each message's replyToId into the actual quoted text
// (replyPreview) from within the same fetched batch — replies almost
// always quote something still in view. subscribeToMessages does the
// same resolution for realtime-delivered messages, against whatever's
// currently in ChatScreen's state. The sender join (disambiguated by
// column name, since messages has two FKs to profiles — sender_id and
// shared_user_id) is what makes group messages show "who" without a
// second query.
// Paginated since the Oct 2026 audit: loads the most recent `limit`
// messages (default 30), newest-first from the DB then flipped back to
// chronological for display. Pass `before` (the oldest currently-loaded
// message's createdAtRaw) to fetch the next older page. Returns
// { messages, hasMore } — hasMore=true means another older page likely
// exists.
//
// Resolves each message's replyToId into the actual quoted text
// (replyPreview) from within the fetched batch. A reply quoting a
// message older than the current page shows no preview until that page
// loads — a bounded, acceptable gap (previously the whole history was
// loaded so this never came up; pagination trades that away on
// purpose).
export async function fetchMessages(conversationId, { limit = 30, before = null } = {}) {
  if (!SUPABASE_ENABLED) {
    return { messages: mockMessageStore[conversationId] || [], hasMore: false };
  }

  const cursor = before && typeof before === 'object' ? validateMessageCursor(before) : null;
  let query = supabase
    .from('messages')
    .select('*, sender:profiles!sender_id(name)')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit);

  if (cursor) {
    // Stable keyset cursor: rows with the same timestamp are ordered by UUID too.
    // The timestamp is kept verbatim so PostgreSQL microseconds are not truncated.
    query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
  } else if (typeof before === 'string' && before) {
    // Backward compatibility for older callers; new pagination should pass the full cursor.
    query = query.lt('created_at', before);
  }

  const { data, error } = await query;
  if (error) throw error;

  const normalized = (await Promise.all(data.map(normalizeMessageWithMedia))).reverse(); // back to chronological
  const byId = Object.fromEntries(normalized.map((m) => [m.id, m]));
  return {
    messages: normalized.map((m) => ({
      ...m,
      replyPreview: m.replyToId ? byId[m.replyToId]?.text : undefined,
    })),
    hasMore: data.length === limit,
  };
}

// Edit own message — the RLS policy from 0006 scopes this to the
// sender, so the client just does the update; the server enforces it.
export async function editMessage(messageId, text) {
  if (!SUPABASE_ENABLED) {
    for (const list of Object.values(mockMessageStore)) {
      const found = list.find((m) => m.id === messageId);
      if (found) {
        found.text = text;
        found.editedAt = new Date().toISOString();
      }
    }
    return;
  }

  const { error } = await supabase
    .from('messages')
    .update({ text, edited_at: new Date().toISOString() })
    .eq('id', messageId);
  if (error) throw error;
}

// Per-user hiding and sender-only global retraction are enforced by the
// delete_message RPC. This avoids direct client writes to deletion metadata.
export async function deleteMessage(messageId, mode = 'everyone') {
  if (!messageId) throw new Error('A message is required.');
  if (!['me', 'everyone'].includes(mode)) throw new Error('Invalid deletion mode.');
  if (!SUPABASE_ENABLED) {
    for (const list of Object.values(mockMessageStore)) {
      const found = list.find((m) => m.id === messageId);
      if (found) {
        if (mode === 'everyone') found.deletedAt = new Date().toISOString();
        else found.hiddenForMe = true;
      }
    }
    return;
  }
  const { error } = await supabase.rpc('delete_message', {
    p_message_id: messageId,
    p_mode: mode,
  });
  if (error) throw error;
}

function createMessageRequestId() {
  // UUID-shaped client identifier keeps a retry from creating a second copy
  // if the first insert reached Postgres but its response was lost.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

export async function sendMessage(conversationId, text, replyToId = null, requestId = null, expectedUserId = null) {
  const messageText = typeof text === 'string' ? text.trim() : '';

  if (!conversationId) {
    throw new Error('Cannot send this message: the conversation ID is missing.');
  }

  if (!messageText) {
    throw new Error('Enter a message before sending.');
  }

  if (!SUPABASE_ENABLED || !supabase) {
    const message = {
      id: `local-${Date.now()}`,
      senderId: 'me',
      text: messageText,
      replyToId,
      createdAt: 'Now',
      createdAtRaw: new Date().toISOString(),
    };

    mockMessageStore[conversationId] = [
      ...(mockMessageStore[conversationId] || []),
      message,
    ];

    return message;
  }

  const {
    data: authData,
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    const error = new Error('Could not verify your sign-in. Sign in again before sending.');
    error.code = 'AUTH_SESSION_ERROR';
    throw error;
  }

  const userId = authData?.user?.id;

  if (!userId) {
    const error = new Error('You are not signed in. Sign in again before sending.');
    error.code = 'AUTH_REQUIRED';
    throw error;
  }

  if (expectedUserId && userId !== expectedUserId) {
    const error = new Error('Your account changed. Reopen this conversation before retrying.');
    error.code = 'AUTH_USER_CHANGED';
    throw error;
  }

  const payload = {
    id: requestId || createMessageRequestId(),
    conversation_id: conversationId,
    sender_id: userId,
    text: messageText,
  };

  if (replyToId) {
    payload.reply_to_id = replyToId;
  }

  let data;
  try {
    const result = await retryTransient(async () => {
      const response = await supabase
        .from('messages')
        .insert(payload)
        .select('*')
        .single();
      if (response.error) throw response.error;
      return response.data;
    }, { attempts: 3, delay: 300 });
    data = result;
  } catch (error) {
    // A timeout can happen after Postgres committed the insert. Since retries
    // reuse the same primary key, recover that committed row instead of asking
    // the user to retry and risking a duplicate message.
    if (error?.code === '23505') {
      const recovered = await supabase.from('messages').select('*').eq('id', payload.id).maybeSingle();
      if (!recovered.error && recovered.data) data = recovered.data;
    }
    if (!data) {
      // Do not expose raw Postgres errors or row/schema details in production logs
      // or user-facing alerts. Map known cases to actionable, privacy-safe copy.
      const safeError = new Error(getSafeMessageSendError(error));
      if (typeof error?.code === 'string') safeError.code = error.code;
      if (Number.isFinite(Number(error?.status))) safeError.status = Number(error.status);
      throw safeError;
    }
  }

  if (!data) throw new Error('Supabase did not return the saved message. Please retry.');
  return normalizeMessage(data);
}

// Subscribes to new messages in a conversation. Returns an unsubscribe
// function. In mock mode this is a no-op (there's nothing to push
// realtime updates), which keeps ChatScreen's cleanup logic identical
// in both modes.
export function subscribeToConversationListChanges(onChange) {
  return subscribeToConversationListEvents({
    supabase,
    enabled: SUPABASE_ENABLED,
    onChange,
  });
}

export function subscribeToMessages(conversationId, onInsert) {
  if (!SUPABASE_ENABLED) {
    return () => {};
  }

  const channel = supabase
    .channel(`messages:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => { normalizeMessageWithMedia(payload.new).then(onInsert); }
    )
    .subscribe();

  return () => supabase.removeChannel(channel);
}

// --- Per-message delivery acknowledgements --------------------------------
// A receipt means the recipient's authenticated client fetched/received the
// message. It is not a read receipt; last_read_at remains the read source.
export async function markMessagesDelivered(conversationId, messages, userId) {
  if (!SUPABASE_ENABLED || !conversationId || !userId || !Array.isArray(messages)) return;
  const rows = messages
    .filter((message) => message?.id && !String(message.id).startsWith('temp-') && message.senderId && message.senderId !== userId)
    .map((message) => ({ message_id: message.id, conversation_id: conversationId, user_id: userId }));
  if (!rows.length) return;
  const { error } = await supabase.from('message_delivery_receipts')
    .upsert(rows, { onConflict: 'message_id,user_id', ignoreDuplicates: true });
  if (error) throw error;
}

// Returns { [messageId]: [recipientUserId, ...] } for this conversation.
export async function fetchMessageDeliveryState(conversationId, messageIds = []) {
  if (!SUPABASE_ENABLED || !conversationId || !Array.isArray(messageIds) || messageIds.length === 0) return {};
  const { data, error } = await supabase.from('message_delivery_receipts')
    .select('message_id, user_id').eq('conversation_id', conversationId).in('message_id', messageIds);
  if (error) throw error;
  return (data || []).reduce((state, row) => {
    (state[row.message_id] ||= []).push(row.user_id);
    return state;
  }, {});
}

export function subscribeToMessageDeliveryReceipts(conversationId, onReceipt) {
  if (!SUPABASE_ENABLED) return () => {};
  const channel = supabase.channel(`message-delivery:${conversationId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_delivery_receipts', filter: `conversation_id=eq.${conversationId}` },
      (payload) => onReceipt?.(payload.new))
    .subscribe();
  return () => supabase.removeChannel(channel);
}

// --- Reactions (persisted, synced) ---------------------------------------
// Backed by the message_reactions table from migration 0006 — the
// pre-upgrade handleReact only touched local state, so a reaction was
// invisible to the other person and gone on reopen. One reaction per
// user per message; re-reacting replaces it, re-tapping the same emoji
// removes it.

// Returns { [messageId]: [{ userId, emoji }] } for the given messages.
export async function fetchReactions(messageIds) {
  if (!SUPABASE_ENABLED || messageIds.length === 0) return {};

  const { data, error } = await supabase
    .from('message_reactions')
    .select('message_id, user_id, emoji')
    .in('message_id', messageIds);

  if (error) throw error;

  const byMessage = {};
  for (const row of data || []) {
    (byMessage[row.message_id] = byMessage[row.message_id] || []).push({
      userId: row.user_id,
      emoji: row.emoji,
    });
  }
  return byMessage;
}

// Toggles the current user's reaction on a message. `existing` is the
// emoji they currently have on it (if any) — same emoji removes the
// reaction, a different one replaces it.
export async function toggleReaction(messageId, emoji, existing = null) {
  if (!SUPABASE_ENABLED) return; // mock mode: reactions stay local to the screen

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return;

  if (existing === emoji) {
    const { error } = await supabase
      .from('message_reactions')
      .delete()
      .eq('message_id', messageId)
      .eq('user_id', userId);
    if (error) throw error;
    return;
  }

  const { error } = await supabase
    .from('message_reactions')
    .upsert(
      { message_id: messageId, user_id: userId, emoji },
      { onConflict: 'message_id,user_id' }
    );
  if (error) throw error;
}

// Live reaction sync — fires on any insert/update/delete of
// message_reactions. Not filtered server-side (the filter would need a
// join through messages); the callback gets the raw payload and the
// screen ignores rows for messages it isn't showing.
export function subscribeToReactions(onChange) {
  if (!SUPABASE_ENABLED) return () => {};

  const channel = supabase
    .channel('reactions:all')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'message_reactions' },
      (payload) => onChange(payload)
    )
    .subscribe();

  return () => supabase.removeChannel(channel);
}

// --- Typing indicators ----------------------------------------------------
// Supabase Realtime broadcast (not the DB) — typing is ephemeral by
// nature, persisting it would be pure overhead. One channel per open
// conversation; both sides subscribe and send on the same topic.

const typingChannels = {};

export function subscribeToTyping(conversationId, onTyping) {
  if (!SUPABASE_ENABLED) return () => {};

  const channel = supabase.channel(`typing:${conversationId}`);
  channel
    .on('broadcast', { event: 'typing' }, (payload) => onTyping(payload.payload))
    .subscribe();
  typingChannels[conversationId] = channel;

  return () => {
    delete typingChannels[conversationId];
    supabase.removeChannel(channel);
  };
}

export async function sendTyping(conversationId) {
  const channel = typingChannels[conversationId];
  if (!channel) return;

  const { data } = await supabase.auth.getUser();
  const userId = data?.user?.id;
  if (!userId) return;

  channel.send({
    type: 'broadcast',
    event: 'typing',
    payload: { userId },
  });
}

// --- Mute / archive ---------------------------------------------------------
// Same shape as toggleFavorite — per-participant flags on your own
// conversation_participants row (0006 columns, 0004's UPDATE policy).
// Mute also suppresses push notifications from this conversation,
// enforced server-side in the backend's webhook (see internal.js).
export async function setConversationFlags(conversationId, flags) {
  if (!SUPABASE_ENABLED) return;

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return;

  const update = {};
  if (flags.isMuted !== undefined) update.is_muted = flags.isMuted;
  if (flags.isArchived !== undefined) update.is_archived = flags.isArchived;
  if (Object.keys(update).length === 0) return;

  const { error } = await supabase
    .from('conversation_participants')
    .update(update)
    .eq('conversation_id', conversationId)
    .eq('user_id', userId);

  if (error) throw error;
}

// --- Trust & safety (block / report) --------------------------------------
// Thin wrappers over the backend's /safety routes (see
// zannychat-backend/src/routes/safety.js). The backend enforces the
// actual semantics (RLS blocks message inserts server-side too — these
// routes exist so blocking also works atomically and is listable).

const mockBlockedUsers = [];

export async function blockUser(userId) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) {
    if (!mockBlockedUsers.includes(userId)) mockBlockedUsers.push(userId);
    return;
  }
  await backendFetch('/safety/block', {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
}

export async function unblockUser(userId) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) {
    const i = mockBlockedUsers.indexOf(userId);
    if (i >= 0) mockBlockedUsers.splice(i, 1);
    return;
  }
  await backendFetch('/safety/unblock', {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
}

export async function fetchBlockedUsers() {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) {
    return mockBlockedUsers.map((id) => ({
      userId: id,
      profile: MOCK_CONTACTS.find((c) => c.id === id) || { id, name: 'Unknown' },
    }));
  }
  const result = await backendFetch('/safety/blocked');
  const blocked = Array.isArray(result?.blocked) ? result.blocked : [];
  const profiles = blocked.map((entry) => entry?.profile).filter((profile) => profile?.id);
  const resolved = await resolveProfileAvatarUrls(profiles);
  const byId = new Map(resolved.map((profile) => [profile.id, profile]));
  return blocked.map((entry) => ({
    ...entry,
    profile: entry?.profile?.id ? (byId.get(entry.profile.id) || entry.profile) : entry.profile,
  }));
}

export async function reportUser({ reportedUserId, messageId = null, statusId = null, reason = '' }) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) return; // mock mode: nowhere to file it
  await backendFetch('/safety/report', {
    method: 'POST',
    body: JSON.stringify({ reportedUserId, messageId, statusId, reason }),
  });
}

// --- Attachments: images, files, voice notes, and shared contacts -------
// All funnel through sendAttachment() below. Images, files, and voice
// notes upload to Storage first (skipped in mock mode — the local file
// URI displays/plays fine on-device without a real upload); contacts
// never upload anything, they just reference another profile's id.

const MAX_CHAT_MEDIA_UPLOAD_BYTES = 25 * 1024 * 1024;
const CHAT_MEDIA_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
  'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp',
  'audio/m4a', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/wav', 'audio/ogg', 'audio/webm',
  'application/pdf', 'application/octet-stream', 'application/zip', 'application/x-zip-compressed',
  'application/x-7z-compressed', 'application/x-rar-compressed', 'application/vnd.rar',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/rtf', 'application/json', 'application/epub+zip', 'application/gzip', 'application/x-tar',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation', 'text/plain', 'text/csv', 'text/markdown',
]);
const CHAT_IMAGE_EXTENSIONS = Object.freeze({
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif',
});
const BLOCKED_CHAT_MEDIA_EXTENSIONS = new Set([
  'html', 'htm', 'svg', 'js', 'mjs', 'cjs', 'jsx', 'tsx', 'exe', 'dll', 'msi',
  'bat', 'cmd', 'sh', 'ps1', 'vbs', 'scr', 'com', 'jar', 'apk', 'dex',
  'php', 'phtml', 'asp', 'aspx', 'jsp', 'hta', 'wasm',
]);

function createChatMediaError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function normalizeChatMediaMimeType(mimeType, fallback = 'application/octet-stream') {
  const normalized = String(mimeType || fallback).split(';')[0].trim().toLowerCase();
  if (!CHAT_MEDIA_MIME_TYPES.has(normalized)) {
    throw createChatMediaError(
      'UNSUPPORTED_MEDIA_TYPE',
      'This file type cannot be shared securely. Choose a photo, video, audio file, PDF, Office document, text file, or archive.'
    );
  }
  return normalized;
}

function assertSafeChatAttachmentName(fileName) {
  const name = String(fileName || 'attachment');
  const extension = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  if (BLOCKED_CHAT_MEDIA_EXTENSIONS.has(extension)) {
    throw createChatMediaError(
      'UNSUPPORTED_MEDIA_TYPE',
      'This file extension is not supported for chat attachments. Active web pages, scripts, and executable files cannot be shared.'
    );
  }
  return name;
}

function assertChatMediaSize(byteLength) {
  if (Number.isFinite(byteLength) && byteLength > MAX_CHAT_MEDIA_UPLOAD_BYTES) {
    throw createChatMediaError('FILE_TOO_LARGE', 'Chat attachments are limited to 25 MiB (26,214,400 bytes).');
  }
}

export async function uploadChatImage(conversationId, localUri, mimeType = 'image/jpeg') {
  const safeMimeType = normalizeChatMediaMimeType(mimeType, 'image/jpeg');
  if (!safeMimeType.startsWith('image/')) {
    throw createChatMediaError('UNSUPPORTED_MEDIA_TYPE', 'Choose a supported image format for this photo.');
  }
  if (!SUPABASE_ENABLED) return { url: localUri, name: 'photo' };

  const extension = CHAT_IMAGE_EXTENSIONS[safeMimeType];
  if (!extension) throw createChatMediaError('UNSUPPORTED_MEDIA_TYPE', 'This image format is not supported.');
  const path = `${conversationId}/${Date.now()}-${Math.round(Math.random() * 1e6)}.${extension}`;

  const arrayBuffer = await readUploadArrayBuffer(localUri);
  assertChatMediaSize(arrayBuffer?.byteLength);
  const { error } = await supabase.storage
    .from('chat-media')
    .upload(path, arrayBuffer, { contentType: safeMimeType });
  if (error) throw error;

  return { url: `storage://chat-media/${path}`, name: 'photo' };
}

export async function uploadChatFile(conversationId, localUri, fileName, mimeType, size) {
  const originalName = assertSafeChatAttachmentName(fileName);
  const safeMimeType = normalizeChatMediaMimeType(mimeType, 'application/octet-stream');
  assertChatMediaSize(size);
  if (!SUPABASE_ENABLED) return { url: localUri, name: originalName, size };

  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${conversationId}/${Date.now()}-${safeName}`;

  const arrayBuffer = await readUploadArrayBuffer(localUri);
  assertChatMediaSize(arrayBuffer?.byteLength);
  const { error } = await supabase.storage
    .from('chat-media')
    .upload(path, arrayBuffer, { contentType: safeMimeType });
  if (error) throw error;

  return { url: `storage://chat-media/${path}`, name: originalName, size: size || arrayBuffer.byteLength };
}

const SUPPORT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
const SUPPORT_ATTACHMENT_MIME_TYPES = new Set([
  'image/jpeg','image/png','image/webp','application/pdf',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain','text/csv',
]);
function supportAttachmentMimeType(asset) {
  const provided = String(asset?.mimeType || '').split(';')[0].trim().toLowerCase();
  if (provided) return provided;
  const extension = String(asset?.name || '').split('.').pop().toLowerCase();
  return ({
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
    pdf: 'application/pdf', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain', csv: 'text/csv',
  })[extension] || '';
}

export async function uploadSupportAttachment(caseId, asset) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Support attachments require a connected ZannyChat account.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(caseId || ''))) {
    throw new Error('The support request identifier is invalid.');
  }
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user?.id) throw new Error('Sign in again before sharing a support attachment.');
  const originalName = assertSafeChatAttachmentName(asset?.name);
  const mimeType = supportAttachmentMimeType(asset);
  if (!SUPPORT_ATTACHMENT_MIME_TYPES.has(mimeType)) {
    throw createChatMediaError('UNSUPPORTED_MEDIA_TYPE', 'Support accepts images, PDF, Word, Excel, PowerPoint, text and CSV files.');
  }
  const declaredSize = Number(asset?.size);
  if (Number.isFinite(declaredSize) && declaredSize > SUPPORT_ATTACHMENT_MAX_BYTES) {
    throw createChatMediaError('FILE_TOO_LARGE', 'Support attachments are limited to 10 MiB each.');
  }
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'attachment';
  const path = caseId + '/' + authData.user.id + '/' + createMessageRequestId() + '_' + safeName;
  const arrayBuffer = await readUploadArrayBuffer(asset?.uri || asset?.file);
  if (!arrayBuffer?.byteLength || arrayBuffer.byteLength > SUPPORT_ATTACHMENT_MAX_BYTES) {
    throw createChatMediaError('FILE_TOO_LARGE', 'Support attachments must be between 1 byte and 10 MiB.');
  }
  const { error } = await supabase.storage.from('support-attachments')
    .upload(path, arrayBuffer, { contentType: mimeType, upsert: false });
  if (error) throw error;
  return { path, name: originalName.slice(0, 120), mimeType, size: arrayBuffer.byteLength };
}

export async function removeSupportAttachment(path) {
  if (!SUPABASE_ENABLED || !supabase || typeof path !== 'string') return false;
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user?.id || !path.includes('/' + authData.user.id + '/')) return false;
  const { error } = await supabase.storage.from('support-attachments').remove([path]);
  return !error;
}

export async function uploadVoiceNote(conversationId, localUri, durationSeconds) {
  if (!SUPABASE_ENABLED) return { url: localUri, duration: durationSeconds };

  const path = `${conversationId}/${Date.now()}-voice.m4a`;

  const arrayBuffer = await readUploadArrayBuffer(localUri);
  assertChatMediaSize(arrayBuffer?.byteLength);
  const { error } = await supabase.storage
    .from('chat-media')
    .upload(path, arrayBuffer, { contentType: 'audio/m4a' });
  if (error) throw error;

  return { url: `storage://chat-media/${path}`, duration: durationSeconds };
}

// One insert path for every attachment type — image/file/voice
// (mediaUrl set) or a shared contact (sharedUserId set instead). text
// is optional in every case (a caption, or nothing).
export async function sendAttachment(conversationId, attachment) {
  const { mediaUrl, mediaType, mediaName, mediaSize, mediaDuration, sharedUserId, text = '' } = attachment;

  if (!SUPABASE_ENABLED) {
    const message = {
      id: `local-${Date.now()}`,
      senderId: 'me',
      text,
      mediaUrl,
      mediaType,
      mediaName,
      mediaSize,
      mediaDuration,
      sharedUserId,
      createdAt: 'Now',
    };
    mockMessageStore[conversationId] = [...(mockMessageStore[conversationId] || []), message];
    return message;
  }

  if (!conversationId) throw new Error('Cannot send this attachment: the conversation ID is missing.');
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(`Could not verify your sign-in: ${authError.message}`);
  const userId = authData?.user?.id;
  if (!userId) throw new Error('You are not signed in. Sign in again before sending.');

  const payload = {
    id: createMessageRequestId(),
    conversation_id: conversationId,
    sender_id: userId,
    text,
    media_url: mediaUrl,
    media_type: mediaType,
    media_name: mediaName,
    media_size: mediaSize,
    media_duration: mediaDuration,
    shared_user_id: sharedUserId,
  };
  let data;
  try {
    data = await retryTransient(async () => {
      const response = await supabase.from('messages').insert(payload).select().single();
      if (response.error) throw response.error;
      return response.data;
    }, { attempts: 3, delay: 300 });
  } catch (error) {
    if (error?.code === '23505') {
      const recovered = await supabase.from('messages').select('*').eq('id', payload.id).maybeSingle();
      if (!recovered.error && recovered.data) data = recovered.data;
    }
    if (!data) throw new Error(`Attachment could not be saved (${error?.code || 'network/database error'}): ${error?.message || 'Please check your connection and try again.'}`);
  }
  if (!data) throw new Error('Supabase did not return the saved attachment. Please retry.');
  return normalizeMessageWithMedia(data);
}

// --- Phase 3: AI features (smart replies, summaries) -------------------
// Both require the backend AND Supabase (same as createConversation —
// these routes check a real session token) AND the backend's own
// ANTHROPIC_API_KEY. There's no client-side flag for that last part —
// the backend just returns 501, which these treat as "feature not on
// yet" rather than an error worth alarming the user about.

export async function fetchSmartReplies(conversationId) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) return [];
  try {
    const result = await backendFetch('/ai/smart-replies', {
      method: 'POST',
      body: JSON.stringify({ conversationId }),
    });
    return result.suggestions || [];
  } catch (err) {
    return [];
  }
}

export async function summarizeConversation(conversationId) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) {
    throw new Error('Connect Supabase and the backend to use AI summaries.');
  }
  const result = await backendFetch('/ai/summarize', {
    method: 'POST',
    body: JSON.stringify({ conversationId }),
  });
  return result.summary;
}

// Returns null on any failure (no backend, blocked host, timeout,
// a page with no usable meta tags) rather than throwing — a message
// with a link that can't be previewed should just show as plain text,
// never a broken UI or a jarring error the sender didn't cause.
export async function fetchLinkPreview(url) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED) return null;
  try {
    return await backendFetch(`/link-preview?url=${encodeURIComponent(url)}`);
  } catch (err) {
    return null;
  }
}


// Load a group roster through the authenticated backend. The backend checks
// membership before returning any profile information.
export async function fetchGroupMembers(conversationId) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) {
    throw new Error('Group members require a connected account.');
  }
  if (!conversationId) throw new Error('A group is required.');
  return backendFetch(`/conversations/${encodeURIComponent(conversationId)}/members`);
}

// Group metadata is read only by members; server-side role checks protect edits.
export async function fetchGroupMetadata(conversationId) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) throw new Error('Group settings require a connected account.');
  if (!conversationId) throw new Error('A group is required.');
  return backendFetch(`/conversations/${encodeURIComponent(conversationId)}/metadata`);
}

export async function updateGroupMetadata(conversationId, { name, topic, description, adminOnlyMessages }) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) throw new Error('Group settings require a connected account.');
  if (!conversationId) throw new Error('A group is required.');
  const cleanName = typeof name === 'string' ? name.trim() : undefined;
  const cleanTopic = typeof topic === 'string' ? topic.trim() : '';
  const cleanDescription = typeof description === 'string' ? description.trim() : '';
  if (cleanName !== undefined && (!cleanName || cleanName.length > 80)) throw new Error('Group name must be between 1 and 80 characters.');
  if (cleanTopic.length > 80 || cleanDescription.length > 500) throw new Error('Topic must be at most 80 characters and description at most 500.');
  return backendFetch(`/conversations/${encodeURIComponent(conversationId)}/metadata`, {
    method: 'PATCH', body: JSON.stringify({ ...(cleanName === undefined ? {} : { name: cleanName }), topic: cleanTopic, description: cleanDescription, ...(typeof adminOnlyMessages === 'boolean' ? { adminOnlyMessages } : {}) }),
  });
}

// Group administration endpoints require a verified backend session. These
// helpers intentionally fail closed in mock/offline mode instead of pretending
// that a local-only role change has been saved to the server.
export async function setGroupMemberAdmin(conversationId, memberId, isAdmin) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) {
    throw new Error('Group administration requires a connected account.');
  }
  if (!conversationId || !memberId || typeof isAdmin !== 'boolean') {
    throw new Error('A group, member, and valid admin setting are required.');
  }
  return backendFetch(`/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(memberId)}/admin`, {
    method: 'PATCH',
    body: JSON.stringify({ isAdmin }),
  });
}

export async function removeGroupMember(conversationId, memberId) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) {
    throw new Error('Group membership changes require a connected account.');
  }
  if (!conversationId || !memberId) throw new Error('A group and member are required.');
  return backendFetch(`/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
  });
}


// Group invite links are generated and verified by the authenticated backend.
export async function createGroupInvite(conversationId, options = {}) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) throw new Error('Group invites require a connected account.');
  if (!conversationId) throw new Error('A group is required.');
  const expiresInHours = options.expiresInHours ?? 168;
  const maxUses = options.maxUses ?? 25;
  return backendFetch(`/conversations/${encodeURIComponent(conversationId)}/invites`, {
    method: 'POST', body: JSON.stringify({ expiresInHours, maxUses }),
  });
}

export async function acceptGroupInvite(token) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) throw new Error('Joining a group requires a connected account.');
  if (typeof token !== 'string' || !token.trim()) throw new Error('Enter a group invite token.');
  return backendFetch('/conversations/invites/accept', { method: 'POST', body: JSON.stringify({ token: token.trim() }) });
}

export async function fetchGroupInvites(conversationId) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) throw new Error('Group invites require a connected account.');
  if (!conversationId) throw new Error('A group is required.');
  const result = await backendFetch(`/conversations/${encodeURIComponent(conversationId)}/invites`);
  return Array.isArray(result?.invites) ? result.invites : [];
}

export async function revokeGroupInvite(conversationId, inviteId) {
  if (!(BACKEND_ENABLED && SUPABASE_ENABLED)) throw new Error('Group invites require a connected account.');
  if (!conversationId || !inviteId) throw new Error('A group and invite are required.');
  return backendFetch(`/conversations/${encodeURIComponent(conversationId)}/invites/${encodeURIComponent(inviteId)}`, { method: 'DELETE' });
}

// Channel directory and broadcast-post APIs are mediated by the authenticated
// backend so channel ownership and subscription state cannot be forged by clients.
export async function listChannels(search = '') {
  const query = typeof search === 'string' ? search.trim().slice(0, 80) : '';
  const path = query ? `/channels?q=${encodeURIComponent(query)}` : '/channels';
  const result = await backendFetch(path);
  return Array.isArray(result?.channels) ? result.channels : [];
}

export async function createChannel({ title, description = '', isPrivate = false }) {
  const result = await backendFetch('/channels', { method: 'POST', body: JSON.stringify({ title, description, isPrivate: Boolean(isPrivate) }) });
  return result.channel;
}

export async function updateChannel(channelId, { title, description = '', isPrivate }) {
  const payload = { title, description };
  if (typeof isPrivate === 'boolean') payload.isPrivate = isPrivate;
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}`, { method: 'PATCH', body: JSON.stringify(payload) });
  return result.channel;
}

export async function createChannelInvite(channelId, options = {}) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/invites`, { method: 'POST', body: JSON.stringify(options) });
  return result.invite;
}

export async function acceptChannelInvite(token) {
  const result = await backendFetch('/channels/invites/accept', { method: 'POST', body: JSON.stringify({ token }) });
  return result.channel;
}

export async function fetchChannelInvites(channelId) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/invites`);
  return Array.isArray(result?.invites) ? result.invites : [];
}

export async function revokeChannelInvite(channelId, inviteId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/invites/${encodeURIComponent(inviteId)}`, { method: 'DELETE' });
}

export async function subscribeToChannel(channelId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/subscribe`, { method: 'POST', body: '{}' });
}

export async function unsubscribeFromChannel(channelId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/subscribe`, { method: 'DELETE' });
}

export async function fetchChannelPosts(channelId, cursor = null) {
  const query = cursor?.created_at && cursor?.id
    ? `?beforeCreatedAt=${encodeURIComponent(cursor.created_at)}&beforeId=${encodeURIComponent(cursor.id)}`
    : '';
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/posts${query}`);
}

export async function fetchCommunityFeed(cursor = null) {
  const query = cursor?.created_at && cursor?.id
    ? `?beforeCreatedAt=${encodeURIComponent(cursor.created_at)}&beforeId=${encodeURIComponent(cursor.id)}`
    : '';
  return backendFetch(`/channels/discover/feed${query}`);
}

export async function publishChannelPost(channelId, body, clientRequestId = null) {
  const payload = { body };
  if (typeof clientRequestId === 'string' && clientRequestId) payload.clientRequestId = clientRequestId;
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts`, { method: 'POST', body: JSON.stringify(payload) });
  return result.post;
}

export async function shareStatusToChannel(channelId, statusId, caption = null) {
  if (!channelId || !statusId) throw new Error('Choose a channel and an active Status to share.');
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/status-shares`, {
    method: 'POST',
    body: JSON.stringify({ statusId, caption }),
  });
  return result.post;
}

export async function updateChannelPost(channelId, postId, body) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}`, { method: 'PATCH', body: JSON.stringify({ body }) });
  return result.post;
}

export async function setChannelPostPinned(channelId, postId, pinned) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/pin`, { method: 'PUT', body: JSON.stringify({ pinned: Boolean(pinned) }) });
  return result.post;
}

export async function deleteChannelPost(channelId, postId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
}

export async function setChannelPostReaction(channelId, postId, emoji) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/reaction`, { method: 'PUT', body: JSON.stringify({ emoji }) });
  return result;
}

export async function fetchChannelPostComments(channelId, postId, cursor = null) {
  const params = new URLSearchParams();
  if (cursor && typeof cursor.created_at === 'string' && typeof cursor.id === 'string') {
    params.set('beforeCreatedAt', cursor.created_at);
    params.set('beforeId', cursor.id);
  }
  const query = params.toString();
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/comments${query ? `?${query}` : ''}`);
  return { comments: Array.isArray(result?.comments) ? result.comments : [], nextCursor: result?.nextCursor || null, hasMore: Boolean(result?.hasMore) };
}

export async function publishChannelPostComment(channelId, postId, body) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
  return result.comment;
}

export async function updateChannelPostComment(channelId, postId, commentId, body) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, { method: 'PATCH', body: JSON.stringify({ body }) });
  return result.comment;
}

export async function setChannelPostCommentReaction(channelId, postId, commentId, emoji) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/reaction`, { method: 'PUT', body: JSON.stringify({ emoji }) });
}

export async function deleteChannelPostComment(channelId, postId, commentId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
}

export async function deleteChannel(channelId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}`, { method: 'DELETE' });
}

export async function fetchChannelModerators(channelId) {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/moderators`);
  return Array.isArray(result?.members) ? result.members : [];
}

export async function appointChannelModerator(channelId, userId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/moderators`, { method: 'POST', body: JSON.stringify({ userId }) });
}

export async function removeChannelModerator(channelId, userId) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/moderators/${encodeURIComponent(userId)}`, { method: 'DELETE' });
}


export async function reportChannelPost(channelId, postId, reason, details = '') {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/reports`, { method: 'POST', body: JSON.stringify({ reason, details }) });
  return result.report;
}

export async function reportChannelPostComment(channelId, postId, commentId, reason, details = '') {
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/reports`, { method: 'POST', body: JSON.stringify({ reason, details }) });
  return result.report;
}

export async function fetchChannelPostReports(channelId, cursor = null) {
  const query = new URLSearchParams();
  if (cursor?.createdAt && cursor?.id) {
    query.set('cursorCreatedAt', cursor.createdAt);
    query.set('cursorId', cursor.id);
  }
  const suffix = query.toString();
  const result = await backendFetch(`/channels/${encodeURIComponent(channelId)}/reports${suffix ? `?${suffix}` : ''}`);
  return { reports: Array.isArray(result?.reports) ? result.reports : [], hasMore: result?.hasMore === true, nextCursor: result?.nextCursor || null };
}

export async function updateChannelPostReport(channelId, reportId, status) {
  return backendFetch(`/channels/${encodeURIComponent(channelId)}/reports/${encodeURIComponent(reportId)}`, { method: 'PATCH', body: JSON.stringify({ status }) });
}
