import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as FileSystem from 'expo-file-system/legacy';
import { saveMediaToLibrary } from '../services/saveMediaToLibrary';
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, Image, Modal, Platform, ScrollView, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Header from '../components/Header';
import GlassCard from '../components/GlassCard';
import { useTheme } from '../theme/ThemeContext';
import { getCurrentUser, reportUser, listChannels, shareStatusToChannel } from '../services/api';
import { filterStatusContacts } from '../utils/filterStatusContacts';

const STATUS_COLLABORATION_ENABLED = process.env.EXPO_PUBLIC_STATUS_COLLABORATION_ENABLED === 'true';
const STATUS_VERIFIED_PUBLISHER_ENABLED = process.env.EXPO_PUBLIC_STATUS_VERIFIED_PUBLISHER_ENABLED === 'true';
const STATUS_PUBLIC_DISCOVERY_ENABLED = process.env.EXPO_PUBLIC_STATUS_PUBLIC_DISCOVERY_ENABLED === 'true'
  && process.env.EXPO_PUBLIC_STATUS_REPORTS_ENABLED === 'true';
import { updateSelectedAudienceIds } from '../utils/statusAudienceSelection';
import { resolveStatusPublishAudience } from '../utils/statusPublishAudience';
import { getPrivacyLoadFailureState } from '../utils/statusPrivacyLoad';
import { filterEligibleStatusAudienceContacts, removeExcludedStatusAudienceIds } from '../utils/statusAudienceEligibility';
import { planStatusExclusionChanges } from '../utils/statusExclusionBulk';
import { adjustStatusDuration, DEFAULT_STATUS_DURATIONS, getAdjacentStoryStatus, getStatusDurationMs, STATUS_DURATION_STEP_MS } from '../utils/statusNavigation';
import { getStatusProgressPercent } from '../utils/statusProgress';
import { isLatestRequest } from '../utils/latestRequestGuard';
import { isStatusActiveAt, removeExpiredStatuses } from '../utils/statusExpiry';
import { normalizeStatusMediaUrl } from '../utils/statusMediaRecovery';
import { clearStatusDraft, readStatusDraft, writeStatusDraft } from '../utils/statusDraftStorage';
import { deleteStatusDraftMedia, persistStatusDraftMedia } from '../utils/statusDraftMedia';
import { groupStatusUpdates } from '../utils/groupStatusUpdates';
import { firstUnseenStatus, markStatusSeen, markStatusesSeen, readSeenStatusIds, retainActiveSeenStatusIds, unreadStatusCount, writeSeenStatusIds } from '../utils/statusSeen';
import { readStatusDurationPreferences, writeStatusDurationPreferences } from '../utils/statusDurationStorage';
import { deleteStatus, listActiveStatuses, listStatusReactions, normalizeStatusText, publishPhotoStatus, publishVideoStatus, publishTextStatus, recordStatusView, reactToStatus, removeStatusReaction, listStatusReplies, sendStatusReply, listMutedStatusUsers, muteStatusUser, unmuteStatusUser, listStatusContacts, listStatusExclusions, setStatusExcludedUser, listStatusAudienceCircles, createStatusAudienceCircle, deleteStatusAudienceCircle, listStatusAudienceCircleMembers, replaceStatusAudienceCircleMembers, scheduleStatus, listScheduledStatuses, cancelScheduledStatus, archiveExpiredStatuses, listStatusArchives, deleteStatusArchive, listStatusHighlights, createStatusHighlight, deleteStatusHighlight, translateStatusText, suggestStatusCaptions, resolveStatusUserNames, subscribeToStatusChanges, refreshStatusMediaUrl, getStatusDiscoverySettings, setStatusDiscoveryEnabled, listPublicStatusFeed, listStatusCollaborationInvites, createStatusCollaborationInvite, respondStatusCollaborationInvite, revokeStatusCollaborationInvite, updateCollaborativeStatusText, STATUS_REACTIONS, STATUS_TEXT_LIMIT } from '../services/statusUpdates';

function StatusVideo({ uri, height = '65%', paused = false, onError }) {
  const player = useVideoPlayer(uri, (instance) => { instance.loop = true; if (!paused) instance.play(); });
  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);
  useEffect(() => {
    // expo-video reports asynchronous playback/source failures through statusChange.
    const subscription = player.addListener('statusChange', (event) => {
      if (event?.status === 'error') onError?.(event?.error || new Error('Video playback failed.'));
    });
    return () => subscription?.remove?.();
  }, [player, onError]);
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: '100%', height }} />;
}

function toLocalDateTimeInput(value) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function ageLabel(value) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return 'Recently';
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
  return minutes < 1 ? 'Just now' : minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`;
}

async function saveStatusMedia(uri, kind) {
  if (!uri) return;
  try {
    await saveMediaToLibrary({ uri, kind, FileSystem, MediaLibrary, prefix: 'zannychat-status' });
    Alert.alert('Saved to your library', `${kind === 'video' ? 'Video' : 'Image'} saved successfully.`);
  } catch (error) { Alert.alert('Could not save media', error?.message || 'Please try again.'); }
}

export default function StatusUpdatesScreen({ navigation, route }) {
  const { colors, spacing, radii, typography, layout } = useTheme();
  const statusCirclesEnabled = String(process.env.EXPO_PUBLIC_STATUS_CIRCLES_ENABLED || '').trim().toLowerCase() === 'true';
  const statusReportsEnabled = String(process.env.EXPO_PUBLIC_STATUS_REPORTS_ENABLED || '').trim().toLowerCase() === 'true';
  const statusCaptionAiEnabled = String(process.env.EXPO_PUBLIC_STATUS_CAPTION_AI_ENABLED || '').trim().toLowerCase() === 'true';
  const [text, setText] = useState('');
  const [captionTone, setCaptionTone] = useState('natural');
  const [captionSuggestions, setCaptionSuggestions] = useState([]);
  const [captionGenerating, setCaptionGenerating] = useState(false);
  const activeStatusDraftUserRef = useRef(null);
  const captionRequestRef = useRef(0);
  const statusTextInputRef = useRef(null);
  const [audience, setAudience] = useState('contacts');
  const [expiryHours, setExpiryHours] = useState(24);
  const [statusDraftReady, setStatusDraftReady] = useState(false);
  const [statusDraftSaved, setStatusDraftSaved] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [video, setVideo] = useState(null);
  const [statuses, setStatuses] = useState([]);
  const [publicDiscoveryEnabled, setPublicDiscoveryEnabled] = useState(false);
  const [publicStatuses, setPublicStatuses] = useState([]);
  const [publicFeedLoading, setPublicFeedLoading] = useState(false);
  const [publicFeedLoadingMore, setPublicFeedLoadingMore] = useState(false);
  const [publicFeedHasMore, setPublicFeedHasMore] = useState(false);
  const [publicFeedCursor, setPublicFeedCursor] = useState(null);
  const [publicFeedError, setPublicFeedError] = useState('');
  const [publicFeedMoreError, setPublicFeedMoreError] = useState('');
  const [publicDiscoveryBusy, setPublicDiscoveryBusy] = useState(false);
  const publicDiscoveryRequestRef = useRef(0);
  const publicDiscoveryAccountRef = useRef(0);
  const [statusSearch, setStatusSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [myProfile, setMyProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [publishSuccess, setPublishSuccess] = useState('');
  const [error, setError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [statusPaused, setStatusPaused] = useState(false);
  const [reduceMotionEnabled, setReduceMotionEnabled] = useState(false);
  const [translatedStatus, setTranslatedStatus] = useState(null);
  const [translationLanguage, setTranslationLanguage] = useState('English');
  const [translatingStatusId, setTranslatingStatusId] = useState(null);
  const statusPauseBeforeTouchRef = useRef(false);
  const statusHoldTriggeredRef = useRef(false);
  const [statusProgress, setStatusProgress] = useState(0);
  const [mediaLoadError, setMediaLoadError] = useState(false);
  const [retryingMedia, setRetryingMedia] = useState(false);
  const [statusDurations, setStatusDurations] = useState(DEFAULT_STATUS_DURATIONS);
  const [reactions, setReactions] = useState({});
  const [reactingStatusIds, setReactingStatusIds] = useState([]);
  const reactionLocksRef = useRef(new Set());
  const [replies, setReplies] = useState([]);
  const [repliesHasMore, setRepliesHasMore] = useState(false);
  const [loadingOlderReplies, setLoadingOlderReplies] = useState(false);
  const [replyCursor, setReplyCursor] = useState(null);
  const replyPageLockRef = useRef(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [mutedUsers, setMutedUsers] = useState([]);
  const [statusUserNames, setStatusUserNames] = useState({});
  const [collaborationInvites, setCollaborationInvites] = useState([]);
  const [collaborationContacts, setCollaborationContacts] = useState([]);
  const [collaborationModalOpen, setCollaborationModalOpen] = useState(false);
  const [collaborationTarget, setCollaborationTarget] = useState(null);
  const [collaborationContactId, setCollaborationContactId] = useState('');
  const [collaborationCanEditText, setCollaborationCanEditText] = useState(true);
  const [collaborationBusy, setCollaborationBusy] = useState(false);
  const [collaborationError, setCollaborationError] = useState('');
  const [collaborationEditOpen, setCollaborationEditOpen] = useState(false);
  const [collaborationEditText, setCollaborationEditText] = useState('');
  const [collaborationSavingText, setCollaborationSavingText] = useState(false);
  const [communityShareModalOpen, setCommunityShareModalOpen] = useState(false);
  const [communityShareChannels, setCommunityShareChannels] = useState([]);
  const [communityShareLoading, setCommunityShareLoading] = useState(false);
  const [communityShareBusyId, setCommunityShareBusyId] = useState('');
  const [communityShareCaption, setCommunityShareCaption] = useState('');
  const [communityShareError, setCommunityShareError] = useState('');
  const [privacyContacts, setPrivacyContacts] = useState([]);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [privacyCentreOpen, setPrivacyCentreOpen] = useState(false);
  const [privacyStatus, setPrivacyStatus] = useState(null);
  const [archiveManagerOpen, setArchiveManagerOpen] = useState(false);
  const [archiveView, setArchiveView] = useState('archive');
  const [archiveItems, setArchiveItems] = useState([]);
  const [statusHighlights, setStatusHighlights] = useState([]);
  const [archiveSelectedIds, setArchiveSelectedIds] = useState([]);
  const [highlightTitle, setHighlightTitle] = useState('');
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archivePreview, setArchivePreview] = useState(null);
  const [excludedUsers, setExcludedUsers] = useState([]);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyLoadError, setPrivacyLoadError] = useState('');
  const [privacySearch, setPrivacySearch] = useState('');
  const [privacyMode, setPrivacyMode] = useState('exclude');
  const [selectedAudienceIds, setSelectedAudienceIds] = useState([]);
  const [statusCircles, setStatusCircles] = useState([]);
  const [selectedCircleIds, setSelectedCircleIds] = useState([]);
  const [activeCircleId, setActiveCircleId] = useState(null);
  const [circleMemberIds, setCircleMemberIds] = useState([]);
  const [newCircleName, setNewCircleName] = useState('');
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledForInput, setScheduledForInput] = useState(() => toLocalDateTimeInput(Date.now() + 60 * 60 * 1000));
  const [scheduledStatuses, setScheduledStatuses] = useState([]);
  const [scheduleManagerOpen, setScheduleManagerOpen] = useState(false);
  const [scheduleManagerBusy, setScheduleManagerBusy] = useState(false);
  const [seenStatusIds, setSeenStatusIds] = useState([]);
  const seenStatusIdsRef = useRef([]);
  const requestedStoryOpenRef = useRef(null);
  const statusOpenRequestRef = useRef(0);
  const mediaRetryLockRef = useRef(false);
  const statusRefreshRequestRef = useRef(0);
  activeStatusDraftUserRef.current = myProfile?.id || null;
  const groupedStatuses = groupStatusUpdates(statuses);
  const ownStatusGroup = groupedStatuses.find((group) => group.latest?.is_own);
  const friendStatusGroups = groupedStatuses.filter((group) => !group.latest?.is_own);
  const matchesStatusGroup = (group) => {
    const query = statusSearch.trim().toLowerCase();
    if (!query) return true;
    const ownerId = group.latest?.user_id;
    const name = statusUserNames[ownerId] || 'Contact';
    const storyText = group.statuses.map((item) => item.text || '').join(' ');
    return (name + ' ' + storyText).toLowerCase().includes(query);
  };
  const matchesStatusFilter = (group) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'unseen') return unreadStatusCount(group.statuses, seenStatusIds, false) > 0;
    if (statusFilter === 'photos') return group.statuses.some((item) => item.media_kind === 'image');
    if (statusFilter === 'videos') return group.statuses.some((item) => item.media_kind === 'video');
    if (statusFilter === 'text') return group.statuses.some((item) => Boolean(String(item.text || '').trim()));
    return true;
  };
  const visibleFriendStatusGroups = friendStatusGroups.filter((group) => matchesStatusGroup(group) && matchesStatusFilter(group));
  const visibleGroupedStatuses = groupedStatuses.filter((group) => group.latest?.is_own || (matchesStatusGroup(group) && matchesStatusFilter(group)));
  const pendingCollaborationInvites = collaborationInvites.filter((invite) => invite.role === 'collaborator' && invite.state === 'pending');
  const managedCollaborationInvites = collaborationInvites.filter((invite) => invite.role === 'owner'
    && invite.statusId === collaborationTarget?.id
    && ['pending', 'accepted'].includes(invite.state));
  const discoverStatuses = statuses.filter((item) => !item.is_own && ['image', 'video'].includes(item.media_kind)).slice(0, 8);
  const statusComposerReady = Boolean(myProfile?.id) && statusDraftReady;

  useEffect(() => {
    // The server query excludes expired rows, but an already-open screen can outlive
    // a status. Prune on mount, periodically, and immediately on foreground because
    // mobile operating systems may throttle intervals while the app is backgrounded.
    const pruneExpired = () => {
      const now = Date.now();
      setStatuses((current) => removeExpiredStatuses(current, now));
      setViewing((current) => current && !isStatusActiveAt(current, now) ? null : current);
    };
    pruneExpired();
    const timer = setInterval(pruneExpired, 15000);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') pruneExpired();
    });
    return () => {
      clearInterval(timer);
      appStateSubscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotionEnabled(Boolean(enabled));
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotionEnabled(Boolean(enabled));
      if (enabled) setStatusPaused(true);
    });
    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const userId = myProfile?.id;
    setStatusDraftReady(false);
    setStatusDraftSaved(false);
    // Clear the previous account's in-memory draft before loading the new
    // account's record; the old global key is never migrated across users.
    setText('');
    setPhoto(null);
    setVideo(null);
    setAudience('contacts');
    setExpiryHours(24);
    setSelectedAudienceIds([]);
    setSelectedCircleIds([]);
    if (!userId) return () => { active = false; };
    readStatusDraft(AsyncStorage, userId).then(async (draft) => {
      if (!active) return;
      if (draft) {
        setText(draft.text);
        setAudience(draft.audience);
        setExpiryHours(draft.expiryHours);
        setSelectedAudienceIds(draft.selectedAudienceIds);
        let mediaRestored = false;
        if (draft.mediaUri && ['image', 'video'].includes(draft.mediaKind)) {
          try {
            const info = await FileSystem.getInfoAsync(draft.mediaUri);
            if (active && info?.exists) {
              const media = { uri: draft.mediaUri, fileName: draft.mediaFileName || 'Saved Status draft media', draftPersistent: true };
              if (draft.mediaKind === 'image') setPhoto(media);
              else setVideo(media);
              mediaRestored = true;
            }
          } catch { /* A missing local draft file is safely ignored; text and audience remain recoverable. */ }
        }
        setStatusDraftSaved(Boolean(draft.text.trim() || mediaRestored));
      }
      if (active) setStatusDraftReady(true);
    }).catch(() => { if (active) setStatusDraftReady(true); });
    return () => { active = false; };
  }, [myProfile?.id]);

  useEffect(() => {
    if (!myProfile?.id || !statusDraftReady) return;
    const userId = myProfile.id;
    const timer = setTimeout(() => {
      const draftMedia = photo?.draftPersistent
        ? { mediaKind: 'image', mediaUri: photo.uri, mediaFileName: photo.fileName }
        : video?.draftPersistent ? { mediaKind: 'video', mediaUri: video.uri, mediaFileName: video.fileName } : {};
      writeStatusDraft(AsyncStorage, userId, { text, audience, expiryHours, selectedAudienceIds, ...draftMedia })
        .then((saved) => {
          if (activeStatusDraftUserRef.current === userId) setStatusDraftSaved(Boolean(saved && (text.trim() || draftMedia.mediaUri)));
        });
    }, 450);
    return () => clearTimeout(timer);
  }, [myProfile?.id, statusDraftReady, text, audience, expiryHours, selectedAudienceIds, photo, video]);

  useEffect(() => {
    let active = true;
    const userId = myProfile?.id;
    statusOpenRequestRef.current += 1;
    statusRefreshRequestRef.current += 1;
    setLoading(true);
    setError('');
    setStatuses([]);
    setStatusSearch('');
    setStatusFilter('all');
    setReactions({});
    setReactingStatusIds([]);
    reactionLocksRef.current.clear();
    setViewing(null);
    setStatusPaused(false);
    setStatusProgress(0);
    setMediaLoadError(false);
    setRetryingMedia(false);
    mediaRetryLockRef.current = false;
    requestedStoryOpenRef.current = null;
    setReplies([]);
    setRepliesHasMore(false);
    setLoadingOlderReplies(false);
    setReplyCursor(null);
    setReplyText('');
    setSendingReply(false);
    replyPageLockRef.current = false;
    setMutedUsers([]);
    setExcludedUsers([]);
    setStatusUserNames({});
    publicDiscoveryRequestRef.current += 1;
    publicDiscoveryAccountRef.current += 1;
    setPublicDiscoveryEnabled(false);
    setPublicStatuses([]);
    setPublicFeedError('');
    setPublicFeedLoading(false);
    setPublicFeedLoadingMore(false);
    setPublicFeedHasMore(false);
    setPublicFeedCursor(null);
    setPublicFeedMoreError('');
    setPublicDiscoveryBusy(false);
    // Privacy controls can contain account-specific contacts and selected
    // recipients. Close and clear them before the next account is loaded.
    setPrivacyContacts([]);
    setCollaborationInvites([]);
    setCollaborationContacts([]);
    setCollaborationModalOpen(false);
    setCollaborationTarget(null);
    setCollaborationContactId('');
    setCollaborationCanEditText(true);
    setCollaborationBusy(false);
    setCollaborationError('');
    setCollaborationEditOpen(false);
    setCollaborationEditText('');
    setCollaborationSavingText(false);
    setPrivacyModalOpen(false);
    setPrivacyBusy(false);
    setPrivacyLoadError('');
    setPrivacySearch('');
    setPrivacyMode('exclude');
    setSelectedAudienceIds([]);
    setStatusCircles([]);
    setSelectedCircleIds([]);
    setActiveCircleId(null);
    setCircleMemberIds([]);
    setNewCircleName('');
    setScheduleEnabled(false);
    setScheduledStatuses([]);
    setScheduleManagerOpen(false);
    setScheduleManagerBusy(false);
    setPrivacyCentreOpen(false);
    setPrivacyStatus(null);
    setArchiveManagerOpen(false);
    setArchiveItems([]);
    setStatusHighlights([]);
    setArchiveSelectedIds([]);
    setHighlightTitle('');
    captionRequestRef.current += 1;
    setCaptionSuggestions([]);
    setCaptionGenerating(false);
    setArchiveBusy(false);
    setArchivePreview(null);
    setScheduledForInput(toLocalDateTimeInput(Date.now() + 60 * 60 * 1000));
    // Never display the previous account's local read markers or viewer
    // preferences while the next account's records are loading.
    seenStatusIdsRef.current = [];
    setSeenStatusIds([]);
    setStatusDurations(DEFAULT_STATUS_DURATIONS);
    if (!userId) {
      setLoading(false);
      return () => { active = false; };
    }

    readSeenStatusIds(AsyncStorage, userId).then((ids) => {
      if (active) { seenStatusIdsRef.current = ids; setSeenStatusIds(ids); }
    }).catch(() => {});
    readStatusDurationPreferences(AsyncStorage, userId).then((preferences) => {
      if (active) setStatusDurations(preferences);
    }).catch(() => {});
    return () => { active = false; };
  }, [myProfile?.id]);

  const changeStatusDuration = useCallback((kind, delta) => {
    const next = adjustStatusDuration(statusDurations, kind, delta);
    setStatusDurations(next);
    if (!myProfile?.id) return;
    writeStatusDurationPreferences(AsyncStorage, myProfile.id, next).then((saved) => {
      if (!saved) Alert.alert('Duration not saved', 'This duration will apply for this session, but local storage was unavailable.');
    });
  }, [statusDurations, myProfile?.id]);

  const refresh = useCallback(async () => {
    // Focus events, realtime updates and manual refreshes can overlap. Only the
    // newest request may publish results, otherwise a slow stale response can
    // resurrect expired statuses or overwrite newer privacy/reaction state.
    const requestId = ++statusRefreshRequestRef.current;
    const isCurrent = () => isLatestRequest(requestId, statusRefreshRequestRef.current);
    setLoading(true);
    setError('');
    try {
      const rows = await listActiveStatuses();
      if (!isCurrent()) return;
      setStatuses(rows);
      const activeSeenIds = retainActiveSeenStatusIds(seenStatusIdsRef.current, rows);
      if (activeSeenIds.length !== seenStatusIdsRef.current.length) {
        seenStatusIdsRef.current = activeSeenIds;
        setSeenStatusIds(activeSeenIds);
        if (myProfile?.id) writeSeenStatusIds(AsyncStorage, myProfile.id, activeSeenIds).catch(() => {});
      }
      try {
        const nextReactions = await listStatusReactions(rows.map((row) => row.id));
        if (isCurrent()) setReactions(nextReactions);
      } catch {
        if (isCurrent()) setReactions({});
      }
      try {
        const muted = await listMutedStatusUsers();
        if (!isCurrent()) return;
        setMutedUsers(muted);
        try {
          const excluded = await listStatusExclusions();
          if (isCurrent()) setExcludedUsers(excluded);
        } catch {
          if (isCurrent()) setExcludedUsers([]);
        }
        const names = await resolveStatusUserNames([
          ...muted.map((row) => row.muted_user_id),
          ...rows.filter((row) => !row.is_own).map((row) => row.user_id),
        ]);
        if (isCurrent()) setStatusUserNames((old) => ({ ...old, ...names }));
      } catch {
        if (isCurrent()) setMutedUsers([]);
      }
    } catch (e) {
      if (isCurrent()) setError(e?.message || 'Could not load status updates.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [myProfile?.id]);

  const loadPublicDiscovery = useCallback(async () => {
    if (!STATUS_PUBLIC_DISCOVERY_ENABLED) {
      publicDiscoveryRequestRef.current += 1;
      setPublicDiscoveryEnabled(false);
      setPublicStatuses([]);
      setPublicFeedCursor(null);
      setPublicFeedHasMore(false);
      setPublicFeedError('');
      setPublicFeedMoreError('');
      setPublicFeedLoading(false);
      return;
    }
    const requestId = ++publicDiscoveryRequestRef.current;
    setPublicFeedLoading(true);
    try {
      const [settings, feed] = await Promise.all([
        getStatusDiscoverySettings(),
        listPublicStatusFeed(20),
      ]);
      if (requestId !== publicDiscoveryRequestRef.current) return;
      setPublicDiscoveryEnabled(settings.discoverable);
      setPublicStatuses(feed.statuses);
      setPublicFeedCursor(feed.nextCursor);
      setPublicFeedHasMore(Boolean(feed.nextCursor));
      setPublicFeedError('');
      setPublicFeedMoreError('');
      setStatusUserNames((old) => ({
        ...old,
        ...Object.fromEntries(feed.statuses.map((item) => [item.user_id, item.creator_name])),
      }));
    } catch (loadError) {
      if (requestId === publicDiscoveryRequestRef.current) setPublicFeedError(loadError?.message || 'Public Status discovery is temporarily unavailable.');
    } finally {
      if (requestId === publicDiscoveryRequestRef.current) setPublicFeedLoading(false);
    }
  }, []);

  const loadMorePublicStatuses = async () => {
    if (!STATUS_PUBLIC_DISCOVERY_ENABLED || !publicFeedCursor || publicFeedLoadingMore) return;
    const requestId = publicDiscoveryRequestRef.current;
    setPublicFeedLoadingMore(true);
    setPublicFeedMoreError('');
    try {
      const page = await listPublicStatusFeed(20, publicFeedCursor);
      if (requestId !== publicDiscoveryRequestRef.current) return;
      setPublicStatuses((old) => {
        const existing = new Set(old.map((item) => item.id));
        return [...old, ...page.statuses.filter((item) => !existing.has(item.id))];
      });
      setPublicFeedCursor(page.nextCursor);
      setPublicFeedHasMore(Boolean(page.nextCursor));
      setStatusUserNames((old) => ({
        ...old,
        ...Object.fromEntries(page.statuses.map((item) => [item.user_id, item.creator_name])),
      }));
    } catch (loadError) {
      if (requestId === publicDiscoveryRequestRef.current) setPublicFeedMoreError(loadError?.message || 'Could not load more public updates.');
    } finally {
      if (requestId === publicDiscoveryRequestRef.current) setPublicFeedLoadingMore(false);
    }
  };

  const togglePublicDiscovery = async () => {
    if (!STATUS_PUBLIC_DISCOVERY_ENABLED || publicDiscoveryBusy) return;
    const accountGeneration = publicDiscoveryAccountRef.current;
    setPublicDiscoveryBusy(true);
    try {
      const next = await setStatusDiscoveryEnabled(!publicDiscoveryEnabled);
      if (accountGeneration !== publicDiscoveryAccountRef.current) return;
      setPublicDiscoveryEnabled(next.discoverable);
      if (!next.discoverable && audience === 'public') setAudience('contacts');
      Alert.alert(
        next.discoverable ? 'Public discovery enabled' : 'Public discovery disabled',
        next.discoverable
          ? 'Your account can now publish individual Status updates to public discovery. Nothing is published publicly until you choose Public for a specific update.'
          : 'Your public Status updates are no longer discoverable. You can still publish to contacts, selected contacts or Only me.',
      );
    } catch (toggleError) {
      if (accountGeneration === publicDiscoveryAccountRef.current) Alert.alert('Could not update public discovery', toggleError?.message || 'Try again when your connection is stable.');
    } finally {
      if (accountGeneration === publicDiscoveryAccountRef.current) setPublicDiscoveryBusy(false);
    }
  };

  useFocusEffect(useCallback(() => {
    let focused = true;
    getCurrentUser()
      .then((profile) => { if (focused) setMyProfile(profile); })
      .catch(() => { if (focused) setMyProfile(null); });
    refresh();
    loadPublicDiscovery();
    let refreshTimer = null;
    const unsubscribe = subscribeToStatusChanges(() => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { refreshTimer = null; refresh(); }, 350);
    });
    return () => {
      focused = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubscribe();
    };
  }, [refresh, loadPublicDiscovery]));

  const choosePhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 0.85 });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        const draftUserId = myProfile?.id;
        const saved = await persistStatusDraftMedia(FileSystem, draftUserId, asset, 'image');
        if (activeStatusDraftUserRef.current !== draftUserId) {
          if (saved) await deleteStatusDraftMedia(FileSystem, draftUserId, saved.mediaUri);
          return;
        }
        const previous = photo?.draftPersistent ? photo : video?.draftPersistent ? video : null;
        if (previous) await deleteStatusDraftMedia(FileSystem, draftUserId, previous.uri);
        if (activeStatusDraftUserRef.current !== draftUserId) {
          if (saved) await deleteStatusDraftMedia(FileSystem, draftUserId, saved.mediaUri);
          return;
        }
        setPhoto(saved ? { ...asset, ...saved, fileName: asset.fileName || saved.mediaFileName } : asset);
        setVideo(null);
        if (!saved) Alert.alert('Media draft not saved', 'You can still publish this photo now, but it will not be restored if the app closes.');
        setPublishError('');
        setPublishSuccess('');
      }
    } catch (pickerError) { setPublishError(pickerError?.message || 'The photo picker could not be opened.'); }
  };

  const chooseVideo = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: false, videoMaxDuration: 30, videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720 });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        const draftUserId = myProfile?.id;
        const saved = await persistStatusDraftMedia(FileSystem, draftUserId, asset, 'video');
        if (activeStatusDraftUserRef.current !== draftUserId) {
          if (saved) await deleteStatusDraftMedia(FileSystem, draftUserId, saved.mediaUri);
          return;
        }
        const previous = video?.draftPersistent ? video : photo?.draftPersistent ? photo : null;
        if (previous) await deleteStatusDraftMedia(FileSystem, draftUserId, previous.uri);
        if (activeStatusDraftUserRef.current !== draftUserId) {
          if (saved) await deleteStatusDraftMedia(FileSystem, draftUserId, saved.mediaUri);
          return;
        }
        setVideo(saved ? { ...asset, ...saved, fileName: asset.fileName || saved.mediaFileName } : asset);
        setPhoto(null);
        if (!saved) Alert.alert('Media draft not saved', 'You can still publish this video now, but it will not be restored if the app closes.');
        setPublishError('');
        setPublishSuccess('');
      }
    } catch (pickerError) { setPublishError(pickerError?.message || 'The video picker could not be opened.'); }
  };
  const chooseCamera = async () => {
    if (Platform.OS === 'web') {
      let stream;
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access requires a secure HTTPS browser with media-device support.');
        }
        // The user gesture on the Camera button triggers the browser permission prompt.
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user' } });
        const videoElement = document.createElement('video');
        videoElement.muted = true;
        videoElement.playsInline = true;
        videoElement.srcObject = stream;
        await videoElement.play();
        if (videoElement.readyState < 2) {
          await new Promise((resolve) => { videoElement.onloadeddata = resolve; });
        }
        const canvas = document.createElement('canvas');
        canvas.width = videoElement.videoWidth || 1280;
        canvas.height = videoElement.videoHeight || 720;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Your browser could not prepare the camera photo.');
        context.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
        if (!blob) throw new Error('The browser could not capture a photo.');
        const file = new File([blob], `zannychat-camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setPhoto({ uri: URL.createObjectURL(file), file, mimeType: 'image/jpeg', fileName: file.name });
        setVideo(null);
        setPublishError('');
        setPublishSuccess('');
      } catch (cameraError) {
        setPublishError(cameraError?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser site settings and try again.'
          : cameraError?.message || 'The browser camera could not be opened.');
      } finally {
        stream?.getTracks?.().forEach((track) => track.stop());
      }
      return;
    }
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setPublishError('Allow camera access to capture a status photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 0.85 });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        const draftUserId = myProfile?.id;
        const saved = await persistStatusDraftMedia(FileSystem, draftUserId, asset, 'image');
        if (activeStatusDraftUserRef.current !== draftUserId) {
          if (saved) await deleteStatusDraftMedia(FileSystem, draftUserId, saved.mediaUri);
          return;
        }
        const previous = photo?.draftPersistent ? photo : video?.draftPersistent ? video : null;
        if (previous) await deleteStatusDraftMedia(FileSystem, draftUserId, previous.uri);
        if (activeStatusDraftUserRef.current !== draftUserId) {
          if (saved) await deleteStatusDraftMedia(FileSystem, draftUserId, saved.mediaUri);
          return;
        }
        setPhoto(saved ? { ...asset, ...saved, fileName: asset.fileName || saved.mediaFileName } : asset);
        setVideo(null);
        if (!saved) Alert.alert('Media draft not saved', 'You can still publish this photo now, but it will not be restored if the app closes.');
        setPublishError('');
        setPublishSuccess('');
      }
    } catch (pickerError) {
      setPublishError(pickerError?.message || 'The camera could not be opened. Please try again.');
    }
  };


  const publish = async () => {
    const normalized = normalizeStatusText(text);
    if (!normalized && !photo && !video) { setPublishError('Write a status or choose a photo or video before publishing.'); return; }
    setSaving(true); setPublishError(''); setPublishSuccess('');
    try {
      const publishCircleIds = audience === 'selected_contacts' ? selectedCircleIds : [];
      let audienceRecipientIds = [];
      if (audience === 'selected_contacts') {
        const [latestContacts, latestExclusions] = await Promise.all([listStatusContacts(), listStatusExclusions()]);
        audienceRecipientIds = resolveStatusPublishAudience(audience, selectedAudienceIds, latestContacts, latestExclusions, publishCircleIds);
      }
      let item;
      if (scheduleEnabled) {
        const scheduleDate = new Date(scheduledForInput);
        if (!Number.isFinite(scheduleDate.getTime())) throw new Error('Enter a valid scheduled date and time.');
        item = await scheduleStatus({
          text: normalized,
          audience,
          selectedContactIds: audienceRecipientIds,
          selectedCircleIds: publishCircleIds,
          expiryHours,
          scheduledFor: scheduleDate.toISOString(),
          mediaKind: photo ? 'image' : video ? 'video' : null,
          asset: photo || video || null,
        });
        setScheduledStatuses((old) => [item, ...old].sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for)));
      } else {
        item = photo
          ? await publishPhotoStatus(photo, normalized, audience, audienceRecipientIds, expiryHours, publishCircleIds)
          : video
            ? await publishVideoStatus(video, normalized, audience, audienceRecipientIds, expiryHours, publishCircleIds)
            : await publishTextStatus(normalized, audience, audienceRecipientIds, expiryHours, publishCircleIds);
        setStatuses((old) => [item, ...old]);
      }
      const persistedDraftMedia = photo?.draftPersistent ? photo : video?.draftPersistent ? video : null;
      if (persistedDraftMedia) await deleteStatusDraftMedia(FileSystem, myProfile?.id, persistedDraftMedia.uri);
      setText(''); setPhoto(null); setVideo(null); setSelectedCircleIds([]);
      setScheduleEnabled(false);
      await clearStatusDraft(AsyncStorage, myProfile?.id); setStatusDraftSaved(false);
      setPublishSuccess(scheduleEnabled
        ? `Status scheduled for ${new Date(item.scheduled_for).toLocaleString()}. It will be shared when the scheduled time arrives.`
        : `Status published successfully. It expires in ${expiryHours} hours.`);
    } catch (e) {
      const message = e?.message || 'Please try again.';
      setPublishError(message);
      if (Platform.OS !== 'web') Alert.alert('Could not publish status', message);
    } finally { setSaving(false); }
  };

  const openStatus = useCallback(async (item) => {
    const openRequestId = ++statusOpenRequestRef.current;
    if (!isStatusActiveAt(item)) {
      setViewing(null);
      Alert.alert('Status expired', 'This status is no longer available. Refresh the status feed to see current updates.');
      return;
    }
    setViewing(item);
    setTranslatedStatus(null);
    setTranslatingStatusId(null);
    setMediaLoadError(false);
    setRetryingMedia(false);
    if (item?.id) {
      if (['image', 'video'].includes(item.media_kind) && item.media_path && item.media_path !== 'pending') {
        refreshStatusMediaUrl(item.id).then((media_url) => {
          setViewing((current) => current?.id === item.id ? { ...current, media_url } : current);
        }).catch(() => {
          // Keep the feed's existing URL as a fallback when a transient refresh fails.
          console.warn('Status media URL refresh failed; retaining the existing URL if still valid');
        });
      }
      const next = markStatusSeen(seenStatusIdsRef.current, item.id);
      seenStatusIdsRef.current = next;
      setSeenStatusIds(next);
      if (myProfile?.id) writeSeenStatusIds(AsyncStorage, myProfile.id, next).catch(() => {});
    } setStatusPaused(Boolean(reduceMotionEnabled)); setStatusProgress(0); setReplyText(''); setReplies([]); setRepliesHasMore(false); setReplyCursor(null); replyPageLockRef.current = false;
    if (!item.is_own) {
      try { await recordStatusView(item.id); }
      catch (e) { console.warn('Status view receipt could not be recorded'); }
    } else {
      try {
        const page = await listStatusReplies(item.id);
        if (openRequestId !== statusOpenRequestRef.current) return;
        setReplies(page.rows); setRepliesHasMore(page.hasMore); setReplyCursor(page.nextBefore);
        try {
          const names = await resolveStatusUserNames(page.rows.map((reply) => reply.sender_id));
          if (openRequestId === statusOpenRequestRef.current) setStatusUserNames((old) => ({ ...old, ...names }));
        } catch { /* Keep the ID fallback if profile lookup is unavailable. */ }
      }
      catch (e) { console.warn('Status replies could not be loaded'); }
    }
  }, [myProfile?.id, reduceMotionEnabled]);

  useEffect(() => {
    const requestedUserId = route?.params?.userId;
    if (!requestedUserId) {
      requestedStoryOpenRef.current = null;
      return;
    }
    if (loading || requestedStoryOpenRef.current === requestedUserId) return;
    const group = groupedStatuses.find((item) => String(item.ownerId) === String(requestedUserId));
    if (!group) {
      navigation.setParams({ userId: undefined });
      return;
    }
    requestedStoryOpenRef.current = requestedUserId;
    const target = group.latest?.is_own
      ? group.latest
      : firstUnseenStatus(group.statuses, seenStatusIds, group.latest);
    if (target) openStatus(target);
    navigation.setParams({ userId: undefined });
  }, [route?.params?.userId, loading, groupedStatuses, seenStatusIds, openStatus, navigation]);

  const handleStatusVideoError = useCallback(() => setMediaLoadError(true), []);

  const discardStatusDraft = () => {
    if (!myProfile?.id || saving) return;
    const userId = myProfile.id;
    Alert.alert('Discard saved Status draft?', 'This removes the saved text, audience selection and any locally copied draft media for this account. It does not affect published statuses.', [
      { text: 'Keep draft', style: 'cancel' },
      { text: 'Discard draft', style: 'destructive', onPress: async () => {
        const savedMedia = photo?.draftPersistent ? photo : video?.draftPersistent ? video : null;
        if (savedMedia) await deleteStatusDraftMedia(FileSystem, userId, savedMedia.uri);
        await clearStatusDraft(AsyncStorage, userId);
        if (activeStatusDraftUserRef.current !== userId) return;
        setText('');
        setPhoto(null);
        setVideo(null);
        setAudience('contacts');
        setExpiryHours(24);
        setSelectedAudienceIds([]);
        setSelectedCircleIds([]);
        setCaptionSuggestions([]);
        setStatusDraftSaved(false);
      } },
    ]);
  };

  const requestCaptionSuggestions = () => {
    if (!statusCaptionAiEnabled) return;
    const sourceText = text.trim();
    if (!sourceText || captionGenerating) return;
    Alert.alert(
      'Use AI Studio?',
      'Your caption text will be sent to ZannyChat’s AI provider to create three rewrite suggestions. It is not published automatically; you choose whether to use one.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: async () => {
          const requestId = ++captionRequestRef.current;
          setCaptionGenerating(true);
          setCaptionSuggestions([]);
          try {
            const suggestions = await suggestStatusCaptions(sourceText, captionTone);
            if (requestId === captionRequestRef.current) setCaptionSuggestions(suggestions);
          } catch (error) {
            if (requestId === captionRequestRef.current) Alert.alert('AI Studio unavailable', error?.message || 'Your original caption is unchanged. Please try again later.');
          } finally {
            if (requestId === captionRequestRef.current) setCaptionGenerating(false);
          }
        } },
      ]
    );
  };

  const requestStatusTranslation = () => {
    if (!viewing?.text || translatingStatusId === viewing.id) return;
    const statusId = viewing.id;
    const sourceText = viewing.text;
    const requestId = statusOpenRequestRef.current;
    Alert.alert(
      'Translate this Status?',
      `The Status text will be sent to ZannyChat’s AI translation provider and translated into ${translationLanguage}. Your original text will remain visible.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Translate', onPress: async () => {
          setTranslatingStatusId(statusId);
          try {
            const translated = await translateStatusText(sourceText, translationLanguage);
            if (requestId === statusOpenRequestRef.current) setTranslatedStatus({ statusId, text: translated, language: translationLanguage });
          } catch (error) {
            if (requestId === statusOpenRequestRef.current) Alert.alert('Translation unavailable', error?.message || 'Please try again later.');
          } finally {
            if (requestId === statusOpenRequestRef.current) setTranslatingStatusId(null);
          }
        } },
      ]
    );
  };

  const retryStatusMedia = useCallback(async () => {
    const requestedStatusId = viewing?.id;
    // State updates render asynchronously; a ref prevents rapid taps from issuing
    // duplicate signed-URL refresh requests before the disabled state appears.
    if (!requestedStatusId || mediaRetryLockRef.current) return;
    mediaRetryLockRef.current = true;
    setRetryingMedia(true);
    try {
      const refreshed = normalizeStatusMediaUrl(await refreshStatusMediaUrl(requestedStatusId));
      if (!refreshed) throw new Error('The media link could not be refreshed.');
      setViewing((current) => current?.id === requestedStatusId ? { ...current, media_url: refreshed } : current);
      setMediaLoadError((current) => viewing?.id === requestedStatusId ? false : current);
    } catch (e) {
      // Do not show an old request's failure over a different status the user opened.
      if (viewing?.id === requestedStatusId) Alert.alert('Media unavailable', e?.message || 'Please check your connection and try again.');
    } finally {
      mediaRetryLockRef.current = false;
      setRetryingMedia(false);
    }
  }, [viewing?.id]);

  useEffect(() => {
    // Keep a failed or refreshing media item open so users have time to recover it.
    const mediaNeedsRecovery = ['image', 'video'].includes(viewing?.media_kind) && (!viewing?.media_url || mediaLoadError || retryingMedia);
    if (!viewing?.id || statusPaused || mediaNeedsRecovery) return undefined;
    const timer = setTimeout(() => {
      const adjacent = getAdjacentStoryStatus(statuses, viewing.id, 1);
      if (adjacent) openStatus(adjacent);
      else { statusOpenRequestRef.current += 1; setViewing(null); }
    }, getStatusDurationMs(viewing, statusDurations));
    return () => clearTimeout(timer);
  }, [viewing?.id, viewing?.media_kind, viewing?.media_url, statuses, openStatus, statusPaused, statusDurations, mediaLoadError, retryingMedia]);

  useEffect(() => {
    if (!viewing?.id) { setStatusProgress(0); return undefined; }
    const mediaNeedsRecovery = ['image', 'video'].includes(viewing?.media_kind) && (!viewing?.media_url || mediaLoadError || retryingMedia);
    if (statusPaused || mediaNeedsRecovery) return undefined;
    const duration = getStatusDurationMs(viewing, statusDurations);
    const startedAt = Date.now();
    setStatusProgress(0);
    const interval = setInterval(() => {
      setStatusProgress(getStatusProgressPercent(Date.now() - startedAt, duration));
    }, 100);
    return () => clearInterval(interval);
  }, [viewing?.id, viewing?.media_kind, viewing?.media_url, statusPaused, statusDurations, mediaLoadError, retryingMedia]);

  const markAllContactStatusesSeen = useCallback(() => {
    const contactStatuses = statuses.filter((item) => !item?.is_own);
    const next = markStatusesSeen(seenStatusIdsRef.current, contactStatuses);
    seenStatusIdsRef.current = next;
    setSeenStatusIds(next);
    if (myProfile?.id) writeSeenStatusIds(AsyncStorage, myProfile.id, next).then((saved) => {
      if (!saved) Alert.alert('Read state not saved', 'Statuses are marked viewed for this session, but local storage was unavailable.');
    });
  }, [statuses, myProfile?.id]);

  const loadOlderReplies = async () => {
    if (!viewing?.id || !viewing.is_own || !repliesHasMore || !replyCursor || replyPageLockRef.current) return;
    replyPageLockRef.current = true;
    setLoadingOlderReplies(true);
    try {
      const page = await listStatusReplies(viewing.id, { before: replyCursor });
      setReplies((old) => [...page.rows, ...old]);
      setRepliesHasMore(page.hasMore);
      setReplyCursor(page.nextBefore);
      try { const names = await resolveStatusUserNames(page.rows.map((reply) => reply.sender_id)); setStatusUserNames((old) => ({ ...old, ...names })); } catch { /* Keep the ID fallback if profile lookup is unavailable. */ }
    } catch (e) { Alert.alert('Could not load older replies', e?.message || 'Please try again.'); }
    finally { replyPageLockRef.current = false; setLoadingOlderReplies(false); }
  };

  const submitReply = async () => {
    if (!viewing || viewing.is_own || !replyText.trim()) return;
    setSendingReply(true);
    try { await sendStatusReply(viewing.id, replyText); setReplyText(''); Alert.alert('Reply sent', 'Your reply was sent privately to the status owner.'); }
    catch (e) { Alert.alert('Could not send reply', e?.message || 'Please try again.'); }
    finally { setSendingReply(false); }
  };

  const toggleStatusReaction = async (statusId, emoji, currentReaction) => {
    if (!statusId || reactionLocksRef.current.has(statusId)) return;
    reactionLocksRef.current.add(statusId);
    setReactingStatusIds((old) => old.includes(statusId) ? old : [...old, statusId]);
    try {
      if (currentReaction) await removeStatusReaction(statusId);
      else await reactToStatus(statusId, emoji);
      const activeIds = statuses.filter((row) => isStatusActiveAt(row)).map((row) => row.id);
      setReactions(await listStatusReactions(activeIds));
    } catch (e) {
      Alert.alert('Could not react', e?.message || 'Please try again.');
    } finally {
      reactionLocksRef.current.delete(statusId);
      setReactingStatusIds((old) => old.filter((id) => id !== statusId));
    }
  };

  const muteOwner = (item) => Alert.alert('Mute this account’s statuses?', 'Their statuses will be hidden from your list until you unmute them. This does not block messages.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Mute statuses', onPress: async () => { try { await muteStatusUser(item.user_id); setMutedUsers((old) => old.some((row) => row.muted_user_id === item.user_id) ? old : [{ muted_user_id: item.user_id, created_at: new Date().toISOString() }, ...old]); setStatuses((old) => old.filter((row) => row.user_id !== item.user_id)); } catch (e) { Alert.alert('Could not mute statuses', e?.message || 'Please try again.'); } } },
  ]);

  const reportStatus = (item) => {
    if (!statusReportsEnabled && item?.audience !== 'public') return;
    return Alert.alert('Report this status?', 'Your report will be sent to ZannyChat for review. Reporting does not automatically remove the status.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Report status', style: 'destructive', onPress: async () => {
      try {
        await reportUser({ statusId: item.id });
        Alert.alert('Report received', 'Thank you. The report has been recorded for review.');
      } catch (e) {
        Alert.alert('Could not send report', e?.message || 'Please try again.');
      }
    } },
    ]);
  };

  const unmuteOwner = async (userId) => { try { await unmuteStatusUser(userId); setMutedUsers((old) => old.filter((row) => row.muted_user_id !== userId)); await refresh(); } catch (e) { Alert.alert('Could not unmute statuses', e?.message || 'Please try again.'); } };

  const closeArchiveManager = () => {
    setArchiveManagerOpen(false);
    setArchivePreview(null);
  };

  const refreshArchiveManager = async () => {
    const [archives, highlights] = await Promise.all([listStatusArchives(), listStatusHighlights()]);
    setArchiveItems(archives);
    setStatusHighlights(highlights);
    if (archivePreview?.archive_id) {
      const refreshed = archives.find((item) => item.archive_id === archivePreview.archive_id)
        || highlights.flatMap((highlight) => highlight.items || []).find((item) => item.archive_id === archivePreview.archive_id);
      if (refreshed) setArchivePreview(refreshed);
    }
    setArchiveSelectedIds((old) => old.filter((id) => archives.some((item) => item.archive_id === id)));
  };

  const openArchiveManager = async () => {
    if (String(process.env.EXPO_PUBLIC_STATUS_ARCHIVE_ENABLED || '').trim().toLowerCase() !== 'true') {
      Alert.alert('Archive is not enabled yet', 'Archive and Highlights will be enabled after the secure backend migration and rollout.');
      return;
    }
    setArchivePreview(null);
    setArchiveManagerOpen(true);
    setArchiveBusy(true);
    try {
      if (String(process.env.EXPO_PUBLIC_STATUS_ARCHIVE_ENABLED || '').trim().toLowerCase() === 'true') {
        const result = await archiveExpiredStatuses();
        if (Number(result?.failed || 0) > 0 || result?.more) {
          Alert.alert('Some statuses need another attempt', 'The original expired statuses have been kept safely. Refresh the archive to retry.');
        }
      }
      await refreshArchiveManager();
    } catch (e) {
      Alert.alert('Archive unavailable', e?.message || 'Status archive is not ready on this connection yet.');
    } finally { setArchiveBusy(false); }
  };

  const toggleArchiveSelection = (archiveId) => {
    setArchiveSelectedIds((old) => old.includes(archiveId)
      ? old.filter((id) => id !== archiveId)
      : old.length >= 20 ? old : [...old, archiveId]);
  };

  const createHighlightFromArchive = async () => {
    const title = highlightTitle.trim();
    if (!title || !archiveSelectedIds.length || archiveBusy) return;
    setArchiveBusy(true);
    try {
      await createStatusHighlight(title, archiveSelectedIds);
      setHighlightTitle('');
      setArchiveSelectedIds([]);
      await refreshArchiveManager();
      setArchiveView('highlights');
    } catch (e) {
      Alert.alert('Could not create Highlight', e?.message || 'Please try again.');
    } finally { setArchiveBusy(false); }
  };

  const deleteArchiveItem = (item) => {
    if (!item?.archive_id || archiveBusy) return;
    Alert.alert('Delete archived status?', 'This permanently removes the archived media and any Highlight references to it.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setArchiveBusy(true);
        try {
          await deleteStatusArchive(item.archive_id);
          setArchiveSelectedIds((old) => old.filter((id) => id !== item.archive_id));
          await refreshArchiveManager();
        } catch (e) {
          Alert.alert('Could not delete archive item', e?.message || 'Please try again.');
        } finally { setArchiveBusy(false); }
      } },
    ]);
  };

  const deleteHighlight = (highlight) => {
    if (!highlight?.highlight_id || archiveBusy) return;
    Alert.alert('Delete Highlight?', 'The Highlight will be removed. Archived statuses remain in your archive.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        setArchiveBusy(true);
        try {
          await deleteStatusHighlight(highlight.highlight_id);
          await refreshArchiveManager();
        } catch (e) {
          Alert.alert('Could not delete Highlight', e?.message || 'Please try again.');
        } finally { setArchiveBusy(false); }
      } },
    ]);
  };

  const openPrivacyCentre = async (status = null) => {
    setPrivacyStatus(status?.is_own ? status : null);
    setPrivacyCentreOpen(true);
    try {
      const [exclusions, circles, muted] = await Promise.all([
        listStatusExclusions().catch(() => excludedUsers),
        statusCirclesEnabled ? listStatusAudienceCircles().catch(() => statusCircles) : Promise.resolve([]),
        listMutedStatusUsers().catch(() => mutedUsers),
      ]);
      setExcludedUsers(exclusions || []);
      setStatusCircles(circles || []);
      setMutedUsers(muted || []);
    } catch (_) {
      // The centre remains useful with the last successfully loaded privacy state.
    }
  };

  const loadPrivacyContacts = async () => {
    setPrivacyMode('exclude');
    setPrivacyLoadError('');
    setPrivacySearch('');
    setPrivacyModalOpen(true);
    setPrivacyBusy(true);
    try { const [contacts, excluded] = await Promise.all([listStatusContacts(), listStatusExclusions()]); setPrivacyContacts(contacts); setExcludedUsers(excluded); setPrivacyLoadError(''); }
    catch (e) { const failed = getPrivacyLoadFailureState('exclude', e); setPrivacyContacts(failed.contacts); setExcludedUsers(failed.exclusions); setPrivacyLoadError(failed.error); Alert.alert('Could not load privacy contacts', failed.error); }
    finally { setPrivacyBusy(false); }
  };

  const loadSelectedAudienceContacts = async () => {
    setPrivacyMode('select');
    setPrivacyLoadError('');
    setPrivacySearch('');
    setPrivacyModalOpen(true);
    setPrivacyBusy(true);
    try {
      const [contacts, exclusions, circles] = await Promise.all([
        listStatusContacts(), listStatusExclusions(), listStatusAudienceCircles().catch(() => null),
      ]);
      setPrivacyContacts(contacts);
      setExcludedUsers(exclusions);
      if (Array.isArray(circles)) {
        setStatusCircles(circles);
        setSelectedCircleIds((old) => old.filter((id) => circles.some((circle) => circle.id === id)));
      }
      setPrivacyLoadError('');
      const allowedIds = new Set(filterEligibleStatusAudienceContacts(contacts, exclusions).map((contact) => contact.id));
      setSelectedAudienceIds((old) => old.filter((id) => allowedIds.has(id)));
    } catch (e) { const failed = getPrivacyLoadFailureState('select', e); setPrivacyContacts(failed.contacts); setExcludedUsers(failed.exclusions); setSelectedAudienceIds(failed.selectedAudienceIds); setPrivacyLoadError(failed.error); Alert.alert('Could not load contacts', failed.error); }
    finally { setPrivacyBusy(false); }
  };

  const openCircleManager = async () => {
    if (!statusCirclesEnabled) { Alert.alert('Private circles are not available yet', 'This feature will appear after the Status audience-circle service is enabled for this release.'); return; }
    setPrivacyMode('circles');
    setPrivacyLoadError('');
    setPrivacySearch('');
    setActiveCircleId(null);
    setPrivacyModalOpen(true);
    setPrivacyBusy(true);
    try {
      const [contacts, circles] = await Promise.all([listStatusContacts(), listStatusAudienceCircles()]);
      setPrivacyContacts(contacts);
      setStatusCircles(circles);
    } catch (e) {
      setPrivacyLoadError('Custom audience circles could not be loaded. Confirm the Status audience-circle update is available, then try again.');
    } finally { setPrivacyBusy(false); }
  };

  const createCircle = async () => {
    if (privacyBusy) return;
    const name = newCircleName.trim();
    if (!name) { Alert.alert('Name your circle', 'Enter a name between 1 and 40 characters.'); return; }
    setPrivacyBusy(true);
    try {
      const circle = await createStatusAudienceCircle(name);
      setStatusCircles((old) => [...old, circle].sort((a, b) => a.name.localeCompare(b.name)));
      setNewCircleName('');
    } catch (e) {
      Alert.alert('Could not create circle', e?.message || 'Please try again.');
    } finally { setPrivacyBusy(false); }
  };

  const editCircleMembers = async (circle) => {
    if (privacyBusy || !circle?.id) return;
    setPrivacyBusy(true);
    setPrivacyLoadError('');
    try {
      const members = await listStatusAudienceCircleMembers(circle.id);
      setCircleMemberIds(members.map((row) => row.member_id));
      setActiveCircleId(circle.id);
      setPrivacySearch('');
    } catch (e) {
      setPrivacyLoadError(e?.message || 'Could not load this circle.');
    } finally { setPrivacyBusy(false); }
  };

  const toggleCircleMember = (contact) => {
    if (!contact?.id) return;
    setCircleMemberIds((old) => old.includes(contact.id) ? old.filter((id) => id !== contact.id) : old.length >= 100 ? old : [...old, contact.id]);
  };

  const saveCircleMembers = async () => {
    if (privacyBusy || privacyLoadError || !activeCircleId) return;
    setPrivacyBusy(true);
    try {
      await replaceStatusAudienceCircleMembers(activeCircleId, circleMemberIds);
      setActiveCircleId(null);
      setCircleMemberIds([]);
      Alert.alert('Circle updated', 'Your custom audience circle has been saved.');
    } catch (e) {
      Alert.alert('Could not save circle members', e?.message || 'Please try again.');
    } finally { setPrivacyBusy(false); }
  };

  const removeCircle = (circle) => {
    if (!circle?.id || privacyBusy) return;
    Alert.alert('Delete audience circle?', 'This removes the reusable circle. It does not change the audience of statuses already published.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete circle', style: 'destructive', onPress: async () => {
        setPrivacyBusy(true);
        try {
          await deleteStatusAudienceCircle(circle.id);
          setStatusCircles((old) => old.filter((row) => row.id !== circle.id));
          setSelectedCircleIds((old) => old.filter((id) => id !== circle.id));
          if (activeCircleId === circle.id) { setActiveCircleId(null); setCircleMemberIds([]); }
        } catch (e) { Alert.alert('Could not delete circle', e?.message || 'Please try again.'); }
        finally { setPrivacyBusy(false); }
      } },
    ]);
  };

  const openScheduledStatusManager = async () => {
    if (String(process.env.EXPO_PUBLIC_STATUS_SCHEDULING_ENABLED || '').trim().toLowerCase() !== 'true') {
      Alert.alert('Scheduling is not enabled yet', 'Scheduled publishing will be enabled after the secure backend migration and rollout.');
      return;
    }
    setScheduleManagerOpen(true);
    setScheduleManagerBusy(true);
    try {
      const rows = await listScheduledStatuses();
      setScheduledStatuses(rows);
    } catch (e) {
      Alert.alert('Scheduled statuses unavailable', e?.message || 'Please try again.');
    } finally { setScheduleManagerBusy(false); }
  };

  const cancelScheduledStatusItem = (item) => {
    if (!item?.status_id || scheduleManagerBusy) return;
    Alert.alert('Cancel scheduled status?', 'This status will not be published. Its uploaded media will be removed.', [
      { text: 'Keep scheduled', style: 'cancel' },
      { text: 'Cancel status', style: 'destructive', onPress: async () => {
        setScheduleManagerBusy(true);
        try {
          await cancelScheduledStatus(item.status_id);
          setScheduledStatuses((old) => old.filter((row) => row.status_id !== item.status_id));
        } catch (e) {
          Alert.alert('Could not cancel scheduled status', e?.message || 'Please try again.');
        } finally { setScheduleManagerBusy(false); }
      } },
    ]);
  };

  const toggleSelectedCircle = (circle) => {
    if (!circle?.id) return;
    setSelectedCircleIds((old) => old.includes(circle.id) ? old.filter((id) => id !== circle.id) : [...old, circle.id]);
  };

  const toggleSelectedAudience = (contact) => {
    if (!contact?.id) return;
    setSelectedAudienceIds((old) => old.includes(contact.id) ? old.filter((id) => id !== contact.id) : [...old, contact.id]);
  };

  const toggleExcluded = async (contact) => {
    if (privacyBusy || privacyLoadError || !contact?.id) return;
    const currentlyExcluded = excludedUsers.some((row) => row.excluded_user_id === contact.id);
    setPrivacyBusy(true);
    try {
      await setStatusExcludedUser(contact.id, !currentlyExcluded);
      setExcludedUsers((old) => currentlyExcluded
        ? old.filter((row) => row.excluded_user_id !== contact.id)
        : [{ excluded_user_id: contact.id, created_at: new Date().toISOString() }, ...old]);
      if (!currentlyExcluded) setSelectedAudienceIds((old) => removeExcludedStatusAudienceIds(old, [contact.id]));
      await refresh();
    } catch (e) {
      Alert.alert('Could not update Story privacy', e?.message || 'Please try again.');
    } finally {
      setPrivacyBusy(false);
    }
  };

  const applyBulkExclusions = async (shouldExclude) => {
    if (privacyBusy || privacyLoadError) return;
    const visibleContacts = filterStatusContacts(privacyContacts, privacySearch);
    const changes = planStatusExclusionChanges(visibleContacts, excludedUsers, shouldExclude);
    if (!changes.length) { Alert.alert('Story privacy', shouldExclude ? 'All matching contacts are already excluded.' : 'No matching contacts are currently excluded.'); return; }
    setPrivacyBusy(true);
    let succeeded = 0;
    try {
      for (const contact of changes) {
        try { await setStatusExcludedUser(contact.id, shouldExclude); succeeded += 1; }
        catch (e) { console.warn('A bulk Story privacy update failed'); }
      }
      const latest = await listStatusExclusions();
      setExcludedUsers(latest);
      if (shouldExclude) setSelectedAudienceIds((old) => removeExcludedStatusAudienceIds(old, latest));
      await refresh();
      if (succeeded === changes.length) Alert.alert('Story privacy updated', `${succeeded} contact${succeeded === 1 ? '' : 's'} ${shouldExclude ? 'excluded' : 'allowed'}.`);
      else Alert.alert('Partially updated', `${succeeded} of ${changes.length} changes succeeded. Review the current list and try again for any remaining contacts.`);
    } catch (e) {
      Alert.alert('Could not finish bulk update', e?.message || 'Refresh the privacy list and try again.');
    } finally { setPrivacyBusy(false); }
  };

  const refreshStatusCollaborations = useCallback(async () => {
    if (!STATUS_COLLABORATION_ENABLED) {
      setCollaborationInvites([]);
      setCollaborationError('');
      return;
    }
    try {
      const invites = await listStatusCollaborationInvites();
      setCollaborationInvites(invites);
      const ids = [...new Set((invites || []).flatMap((invite) => [invite.ownerId, invite.collaboratorId]).filter(Boolean))];
      if (ids.length) {
        const names = await resolveStatusUserNames(ids).catch(() => ({}));
        setStatusUserNames((current) => ({ ...current, ...names }));
      }
      setCollaborationError('');
    } catch (e) {
      setCollaborationError(e?.message || 'Status collaborations are not available on this connection yet.');
      setCollaborationInvites([]);
    }
  }, []);

  useEffect(() => {
    if (STATUS_COLLABORATION_ENABLED && myProfile?.id) refreshStatusCollaborations();
    else setCollaborationInvites([]);
  }, [myProfile?.id, refreshStatusCollaborations]);

  const openCollaborationManager = async (status) => {
    if (!STATUS_COLLABORATION_ENABLED || !status?.id || !status.is_own) return;
    setCollaborationTarget(status);
    setCollaborationContactId('');
    setCollaborationCanEditText(true);
    setCollaborationError('');
    setCollaborationModalOpen(true);
    setCollaborationBusy(true);
    try {
      const [contacts, invites] = await Promise.all([
        listStatusContacts(),
        listStatusCollaborationInvites(),
      ]);
      setCollaborationContacts(contacts || []);
      setCollaborationInvites(invites || []);
      const ids = [...new Set((invites || []).flatMap((invite) => [invite.ownerId, invite.collaboratorId]).filter(Boolean))];
      if (ids.length) {
        const names = await resolveStatusUserNames(ids).catch(() => ({}));
        setStatusUserNames((current) => ({ ...current, ...names }));
      }
    } catch (e) {
      setCollaborationError(e?.message || 'Could not load Status collaborators.');
    } finally {
      setCollaborationBusy(false);
    }
  };

  const inviteSelectedCollaborator = async () => {
    if (!collaborationTarget?.id || !collaborationContactId || collaborationBusy) return;
    setCollaborationBusy(true);
    setCollaborationError('');
    try {
      await createStatusCollaborationInvite(collaborationTarget.id, collaborationContactId, collaborationCanEditText);
      setCollaborationContactId('');
      await refreshStatusCollaborations();
      Alert.alert('Invitation sent', 'Your contact can now accept or decline the Status collaboration invitation.');
    } catch (e) {
      setCollaborationError(e?.message || 'Could not send the collaboration invitation.');
    } finally {
      setCollaborationBusy(false);
    }
  };

  const respondToCollaborationInvite = async (invite, accept) => {
    if (!invite?.inviteId || collaborationBusy) return;
    setCollaborationBusy(true);
    setCollaborationError('');
    try {
      await respondStatusCollaborationInvite(invite.inviteId, accept);
      await refreshStatusCollaborations();
      await refresh();
      if (accept) Alert.alert('Collaboration accepted', 'This Status is now available in your stories while it remains active.');
    } catch (e) {
      setCollaborationError(e?.message || 'Could not update the collaboration invitation.');
      Alert.alert('Collaboration unavailable', e?.message || 'Refresh and try again.');
    } finally {
      setCollaborationBusy(false);
    }
  };

  const revokeCollaborationInvite = (invite) => {
    if (!invite?.inviteId || collaborationBusy) return;
    Alert.alert('Revoke collaborator access?', 'This immediately removes the collaborator’s access to this Status.', [
      { text: 'Keep access', style: 'cancel' },
      { text: 'Revoke access', style: 'destructive', onPress: async () => {
        setCollaborationBusy(true);
        setCollaborationError('');
        try {
          await revokeStatusCollaborationInvite(invite.inviteId);
          await refreshStatusCollaborations();
        } catch (e) {
          setCollaborationError(e?.message || 'Could not revoke collaborator access.');
        } finally {
          setCollaborationBusy(false);
        }
      } },
    ]);
  };

  const openCommunityShare = async () => {
    if (!viewing?.is_own || viewing?.audience !== 'public' || !viewing?.id || !myProfile?.id) return;
    setCommunityShareModalOpen(true);
    setCommunityShareLoading(true);
    setCommunityShareError('');
    setCommunityShareCaption('');
    try {
      const rows = await listChannels('');
      const owned = (Array.isArray(rows) ? rows : []).filter((channel) => channel.owner_id === myProfile.id);
      setCommunityShareChannels(owned);
      if (!owned.length) setCommunityShareError('Create a channel first. Only channels you own can publish Status shares.');
    } catch (error) {
      setCommunityShareChannels([]);
      setCommunityShareError(error?.message || 'Could not load your channels.');
    } finally {
      setCommunityShareLoading(false);
    }
  };

  const confirmCommunityShare = async (channel) => {
    if (!viewing?.id || !channel?.id || communityShareBusyId) return;
    setCommunityShareBusyId(channel.id);
    setCommunityShareError('');
    try {
      await shareStatusToChannel(channel.id, viewing.id, communityShareCaption.trim() || null);
      setCommunityShareModalOpen(false);
      Alert.alert('Status shared', 'Your public Status is now linked in the channel. Its media remains governed by Status visibility and expiry.');
    } catch (error) {
      setCommunityShareError(error?.message || 'Could not share this Status to the channel.');
    } finally {
      setCommunityShareBusyId('');
    }
  };

  const openCollaborativeTextEditor = () => {
    if (!viewing?.can_collaborate_edit_text || !viewing?.id) return;
    setCollaborationEditText(String(viewing.text || ''));
    setCollaborationEditOpen(true);
  };

  const saveCollaborativeText = async () => {
    if (!viewing?.id || collaborationSavingText) return;
    setCollaborationSavingText(true);
    try {
      const nextText = await updateCollaborativeStatusText(viewing.id, collaborationEditText);
      setViewing((current) => current?.id === viewing.id ? { ...current, text: nextText } : current);
      setStatuses((current) => current.map((item) => item.id === viewing.id ? { ...item, text: nextText } : item));
      setCollaborationEditOpen(false);
      Alert.alert('Caption updated', 'Your collaborative Status edit has been saved.');
    } catch (e) {
      Alert.alert('Could not update caption', e?.message || 'Please try again.');
    } finally {
      setCollaborationSavingText(false);
    }
  };

  const remove = (item) => Alert.alert('Delete status?', 'This removes your status immediately.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { try { await deleteStatus(item.id); setStatuses((old) => old.filter((s) => s.id !== item.id)); } catch (e) { Alert.alert('Could not delete status', e?.message || 'Please try again.'); } } },
  ]);

  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
    <Header eyebrow="YOUR CIRCLE" title="Stories" subtitle="Share a moment with your people" onBack={() => navigation.goBack()} />
    <FlatList
      style={{ flex: 1 }}
      data={visibleGroupedStatuses}
      keyExtractor={(group) => String(group.ownerId)}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl || spacing.xl, flexGrow: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }}
      ListHeaderComponent={
        <View>
          {error ? <View style={{ padding: spacing.md, marginBottom: spacing.sm }}><Text style={[typography.body, { color: colors.textSecondary }]}>{error}</Text><TouchableOpacity onPress={refresh} accessibilityRole="button" accessibilityLabel="Refresh statuses" style={{ minHeight: 48, justifyContent: 'center', paddingVertical: spacing.md }}><Text style={[typography.bodyStrong, { color: colors.primary }]}>Try again</Text></TouchableOpacity></View> : null}
          {STATUS_COLLABORATION_ENABLED && pendingCollaborationInvites.length ? <View style={{ marginBottom: spacing.md, padding: spacing.md, borderRadius: radii.lg || 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm }}>
              <Ionicons name="people-outline" size={20} color={colors.primary} />
              <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1 }]}>Co-author invitations</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{pendingCollaborationInvites.length}</Text>
            </View>
            {pendingCollaborationInvites.map((invite) => <View key={invite.inviteId} style={{ paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs }}>
              <Text style={[typography.body, { color: colors.textPrimary }]}>{statusUserNames[invite.ownerId] || 'A contact'} invited you to collaborate on a Status.</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{invite.canEditText ? 'Caption editing permission included' : 'View access only'}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                <TouchableOpacity onPress={() => respondToCollaborationInvite(invite, true)} disabled={collaborationBusy} accessibilityRole="button" accessibilityLabel="Accept Status collaboration invitation" style={{ minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radii.md || 12, backgroundColor: colors.primary, opacity: collaborationBusy ? 0.5 : 1 }}>
                  <Text style={[typography.bodyStrong, { color: colors.onPrimary || '#FFFFFF' }]}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => respondToCollaborationInvite(invite, false)} disabled={collaborationBusy} accessibilityRole="button" accessibilityLabel="Decline Status collaboration invitation" style={{ minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radii.md || 12, borderWidth: 1, borderColor: colors.border, opacity: collaborationBusy ? 0.5 : 1 }}>
                  <Text style={[typography.bodyStrong, { color: colors.textSecondary }]}>Decline</Text>
                </TouchableOpacity>
              </View>
            </View>)}
          </View> : null}
          <View style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.md, marginBottom: spacing.md }}>
            <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
            <TextInput value={statusSearch} onChangeText={setStatusSearch} placeholder="Search stories by person or text" placeholderTextColor={colors.textSecondary} accessibilityLabel="Search stories by person or text" returnKeyType="search" style={[typography.body, { color: colors.textPrimary, flex: 1, minWidth: 0, paddingVertical: spacing.sm, paddingLeft: spacing.sm }]} />
            {statusSearch ? <TouchableOpacity onPress={() => setStatusSearch('')} accessibilityRole="button" accessibilityLabel="Clear story search" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close-circle" size={18} color={colors.textSecondary} /></TouchableOpacity> : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md }}>
            {[['all', 'All'], ['unseen', 'Unseen'], ['photos', 'Photos'], ['videos', 'Videos'], ['text', 'Text']].map(([value, label]) => {
              const selected = statusFilter === value;
              return <TouchableOpacity key={value} onPress={() => setStatusFilter(value)} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={'Show ' + label.toLowerCase() + ' stories'} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: 999, borderWidth: 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.surfaceAlt : colors.surface }}>
                <Text style={[typography.caption, { color: selected ? colors.primary : colors.textSecondary, fontWeight: selected ? '800' : '600' }]}>{label}</Text>
              </TouchableOpacity>;
            })}
          </View>
      <View style={{ marginBottom: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm }}>
          <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Friends</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>{visibleFriendStatusGroups.length}{visibleFriendStatusGroups.length !== friendStatusGroups.length ? ' of ' + friendStatusGroups.length : ''} active</Text>
        </View>
        <FlatList
            horizontal
            data={visibleFriendStatusGroups}
            keyExtractor={(group) => String(group.ownerId)}
            showsHorizontalScrollIndicator={false}
            nestedScrollEnabled
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={5}
            contentContainerStyle={{ gap: spacing.md, paddingVertical: spacing.xs }}
            ListHeaderComponent={<TouchableOpacity onPress={() => ownStatusGroup ? openStatus(ownStatusGroup.latest) : statusTextInputRef.current?.focus?.()} accessibilityRole="button" accessibilityLabel="Open or create your status" style={{ width: 72, alignItems: 'center', gap: 6 }}>
            <View style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 2, borderColor: colors.primary, padding: 3, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: '100%', height: '100%', borderRadius: 30, backgroundColor: colors.surfaceElevated || colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                {myProfile?.avatarUrl
                  ? <Image source={{ uri: myProfile.avatarUrl }} style={{ width: '100%', height: '100%' }} />
                  : ownStatusGroup?.latest?.media_url && ownStatusGroup.latest.media_kind === 'image'
                    ? <Image source={{ uri: ownStatusGroup.latest.media_url }} style={{ width: '100%', height: '100%' }} />
                    : <Ionicons name="person-outline" size={25} color={colors.textSecondary} />}
              </View>
              <View style={{ position: 'absolute', right: -1, bottom: -1, width: 23, height: 23, borderRadius: 12, backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="add" size={16} color={colors.background} />
              </View>
            </View>
            <Text numberOfLines={1} style={[typography.caption, { color: colors.textPrimary, fontWeight: '700' }]}>My status</Text>
          </TouchableOpacity>}
            renderItem={({ item: group }) => {
              const item = group.latest;
            const name = statusUserNames[item.user_id] || 'Contact';
            const unread = unreadStatusCount(group.statuses, seenStatusIds, false) > 0;
            return (
              <TouchableOpacity key={group.ownerId} onPress={() => openStatus(firstUnseenStatus(group.statuses, seenStatusIds, item))} accessibilityRole="button" accessibilityLabel={'View ' + name + ' story'} style={{ width: 72, alignItems: 'center', gap: 6 }}>
                <View style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 2.5, borderColor: unread ? colors.primary : colors.border, padding: 3 }}>
                  <View style={{ width: '100%', height: '100%', borderRadius: 30, backgroundColor: colors.surfaceElevated || colors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    {item.media_kind === 'image' && item.media_url
                      ? <Image source={{ uri: item.media_url }} style={{ width: '100%', height: '100%' }} />
                      : item.media_kind === 'video'
                        ? <Ionicons name="play" size={24} color={colors.primary} />
                        : <Text style={[typography.bodyStrong, { color: colors.primary }]}>{name.trim().charAt(0).toUpperCase() || '•'}</Text>}
                  </View>
                </View>
                <Text numberOfLines={1} style={[typography.caption, { color: colors.textPrimary, fontWeight: unread ? '800' : '500' }]}>{name.split(' ')[0]}</Text>
              </TouchableOpacity>
            );
            }}
            ListEmptyComponent={<View style={{ justifyContent: 'center', paddingHorizontal: spacing.sm }}><Text style={[typography.caption, { color: colors.textSecondary }]}>{statusSearch.trim() || statusFilter !== 'all' ? 'No stories match these filters.' : 'Your contacts’ stories will appear here.'}</Text></View>}
          />
      </View>
      <GlassCard style={{ marginBottom: spacing.md }} contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
        <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Create a story</Text>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>{!myProfile?.id ? 'Sign in to create a status' : !statusDraftReady ? 'Loading your saved draft…' : statusDraftSaved ? 'Draft saved on this device' : 'Text drafts save automatically on this device'} · selected media is saved in a private, account-scoped device draft when supported</Text>
        {statusDraftSaved ? <TouchableOpacity onPress={discardStatusDraft} disabled={!statusComposerReady || saving} accessibilityRole="button" accessibilityLabel="Discard saved Status draft" accessibilityState={{ disabled: !statusComposerReady || saving }} style={{ minHeight: 42, alignSelf: 'flex-end', justifyContent: 'center', paddingHorizontal: spacing.sm }}>
          <Text style={[typography.caption, { color: colors.danger }]}>Discard saved draft</Text>
        </TouchableOpacity> : null}
        <TextInput ref={statusTextInputRef} editable={statusComposerReady && !saving} value={text} onChangeText={(v) => { captionRequestRef.current += 1; setText(v.slice(0, STATUS_TEXT_LIMIT)); setCaptionSuggestions([]); setCaptionGenerating(false); }} placeholder="What would you like to share?" placeholderTextColor={colors.textSecondary} multiline maxLength={STATUS_TEXT_LIMIT} accessibilityLabel="Status text" style={[typography.body, { color: colors.textPrimary, minHeight: 92, width: '100%', textAlignVertical: 'top', borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md }]} />
        <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'right' }]}>{text.length}/{STATUS_TEXT_LIMIT}</Text>
        {statusCaptionAiEnabled ? <View style={{ gap: spacing.xs }}>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>AI Studio is optional. Your caption is sent to the AI provider only after you choose Continue.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
            {['natural', 'warm', 'playful', 'professional', 'concise'].map((tone) => <TouchableOpacity key={tone} onPress={() => setCaptionTone(tone)} accessibilityRole="radio" accessibilityLabel={`AI caption tone: ${tone}`} accessibilityState={{ selected: captionTone === tone }} style={{ minHeight: 38, paddingHorizontal: spacing.sm, borderRadius: 16, borderWidth: 1, borderColor: captionTone === tone ? colors.primary : colors.border, backgroundColor: captionTone === tone ? `${colors.primary}18` : colors.surface, justifyContent: 'center' }}>
              <Text style={[typography.caption, { color: captionTone === tone ? colors.primary : colors.textSecondary }]}>{tone[0].toUpperCase() + tone.slice(1)}</Text>
            </TouchableOpacity>)}
          </ScrollView>
          <TouchableOpacity onPress={requestCaptionSuggestions} disabled={!text.trim() || captionGenerating || !statusComposerReady} accessibilityRole="button" accessibilityLabel="Improve Status caption with AI Studio" accessibilityState={{ disabled: !text.trim() || captionGenerating || !statusComposerReady, busy: captionGenerating }} style={{ minHeight: 46, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs }}>
            {captionGenerating ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="sparkles-outline" size={17} color={colors.primary} />}
            <Text style={[typography.small, { color: colors.primary }]}>{captionGenerating ? 'Creating suggestions…' : 'Polish caption with AI Studio'}</Text>
          </TouchableOpacity>
          {captionSuggestions.map((suggestion, index) => <View key={`caption-${index}`} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.sm, gap: spacing.xs }}>
            <Text style={[typography.body, { color: colors.textPrimary }]}>{suggestion}</Text>
            <TouchableOpacity onPress={() => { setText(suggestion.slice(0, STATUS_TEXT_LIMIT)); setCaptionSuggestions([]); }} accessibilityRole="button" accessibilityLabel={`Use AI caption suggestion ${index + 1}`} style={{ minHeight: 42, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: spacing.sm }}>
              <Text style={[typography.small, { color: colors.primary }]}>Use this caption</Text>
            </TouchableOpacity>
          </View>)}
        </View> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
          <TouchableOpacity onPress={chooseCamera} disabled={!statusComposerReady} accessibilityRole="button" accessibilityLabel="Take a status photo" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.sm, minHeight: 48 }}>
            <Ionicons name="camera-outline" size={18} color={colors.primary} />
            <Text style={[typography.small, { color: colors.textPrimary }]}>Camera</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={choosePhoto} disabled={!statusComposerReady} accessibilityRole="button" accessibilityLabel="Add or change status photo" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.sm, minHeight: 48 }}><Ionicons name="image-outline" size={18} color={colors.primary} /><Text style={[typography.small, { color: colors.textPrimary }]}>{photo ? 'Change photo' : 'Add photo'}</Text></TouchableOpacity>
          {photo || video ? <TouchableOpacity onPress={async () => { const previous = photo?.draftPersistent ? photo : video?.draftPersistent ? video : null; if (previous) await deleteStatusDraftMedia(FileSystem, myProfile?.id, previous.uri); setPhoto(null); setVideo(null); }} disabled={!statusComposerReady} accessibilityRole="button" accessibilityLabel="Remove selected status media" accessibilityState={{ disabled: !statusComposerReady }} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.sm }}><Text style={[typography.small, { color: colors.textSecondary }]}>Remove media</Text></TouchableOpacity> : null}
          <TouchableOpacity onPress={chooseVideo} disabled={!statusComposerReady} accessibilityRole="button" accessibilityLabel="Add or change status video" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.sm, minHeight: 48 }}><Ionicons name="videocam-outline" size={18} color={colors.primary} /><Text style={[typography.small, { color: colors.textPrimary }]}>{video ? 'Change video' : 'Add video'}</Text></TouchableOpacity>
        </View>
        {photo ? <Image source={{ uri: photo.uri }} accessibilityLabel="Selected status photo preview" style={{ width: '100%', height: 190, borderRadius: radii.md }} resizeMode="cover" /> : null}
        {video ? <View style={{ padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border }}><Ionicons name="videocam" size={24} color={colors.primary} /><Text style={[typography.small, { color: colors.textPrimary, marginTop: 5 }]}>{video.fileName || 'Video selected'} · maximum 30 seconds / 50 MB</Text></View> : null}
        {publishError ? <Text accessibilityRole="alert" style={[typography.caption, { color: colors.danger }]}>{publishError}</Text> : null}
        {publishSuccess ? <Text accessibilityRole="status" style={[typography.caption, { color: colors.primary }]}>{publishSuccess}</Text> : null}
        <Text style={[typography.small, { color: colors.textSecondary }]}>Story lifetime</Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: spacing.xs }}>
          {[6, 12, 24, 48].map((hours) => <TouchableOpacity key={hours} onPress={() => setExpiryHours(hours)} disabled={!statusComposerReady} accessibilityRole="radio" accessibilityLabel={`Story expires after ${hours} hours`} accessibilityState={{ checked: expiryHours === hours, disabled: !statusComposerReady }} style={{ flex: 1, minHeight: 48, borderRadius: radii.md, borderWidth: 1, borderColor: expiryHours === hours ? colors.primary : colors.border, backgroundColor: expiryHours === hours ? `${colors.primary}18` : colors.surface, alignItems: 'center', justifyContent: 'center' }}><Text style={[typography.small, { color: expiryHours === hours ? colors.primary : colors.textPrimary, fontWeight: expiryHours === hours ? '700' : '400' }]}>{hours}h</Text></TouchableOpacity>)}
        </View>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>Your status will disappear from active feeds after {expiryHours} hours. Expiry is stored with the status and enforced by active-status queries.</Text>
        <Text style={[typography.small, { color: colors.textSecondary }]}>Who can see it?</Text>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {[{ value: 'contacts', label: 'My contacts', icon: 'people-outline' }, { value: 'selected_contacts', label: 'Selected', icon: 'people-circle-outline' }, { value: 'only_me', label: 'Only me', icon: 'lock-closed-outline' }, ...(STATUS_PUBLIC_DISCOVERY_ENABLED && publicDiscoveryEnabled && !scheduleEnabled ? [{ value: 'public', label: 'Public', icon: 'globe-outline' }] : [])].map((option) => <TouchableOpacity key={option.value} onPress={() => setAudience(option.value)} disabled={!statusComposerReady} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: audience === option.value, disabled: !statusComposerReady }} style={{ flex: 1, minHeight: 48, borderRadius: radii.md, borderWidth: 1, borderColor: audience === option.value ? colors.primary : colors.border, backgroundColor: audience === option.value ? `${colors.primary}18` : colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs }}><Ionicons name={option.icon} size={16} color={audience === option.value ? colors.primary : colors.textSecondary} /><Text style={[typography.small, { color: colors.textPrimary, marginLeft: 6 }]}>{option.label}</Text></TouchableOpacity>)}
        </View>
        {audience === 'selected_contacts' ? <View style={{ gap: spacing.xs }}><Text style={[typography.caption, { color: colors.textSecondary }]}>{selectedAudienceIds.length} selected contact{selectedAudienceIds.length === 1 ? '' : 's'} can see this status. Other contacts will not be able to view it.</Text><TouchableOpacity onPress={loadSelectedAudienceContacts} disabled={privacyBusy || !statusComposerReady} accessibilityRole="button" accessibilityLabel="Choose status audience contacts" accessibilityState={{ disabled: privacyBusy || !statusComposerReady, busy: privacyBusy }} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[typography.small, { color: colors.primary }]}>{privacyBusy ? 'Loading contacts…' : 'Choose contacts or group members'}</Text></TouchableOpacity></View> : null}
        {audience === 'public' ? <Text style={[typography.caption, { color: colors.textSecondary }]}>Anyone signed in to ZannyChat can discover this update. Your block list and Status exclusions still apply. You can turn off public discovery at any time.</Text> : null}
        <TouchableOpacity onPress={openPrivacyCentre} accessibilityRole="button" accessibilityLabel="Open Status privacy transparency centre" style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, marginTop: spacing.xs }}>
          <Ionicons name="shield-checkmark-outline" size={17} color={colors.primary} />
          <Text style={[typography.small, { color: colors.primary }]}>Privacy transparency centre</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={openArchiveManager} accessibilityRole="button" accessibilityLabel="Open Status archive and Highlights" style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, marginTop: spacing.xs }}>
          <Ionicons name="albums-outline" size={17} color={colors.primary} />
          <Text style={[typography.small, { color: colors.primary }]}>Archive &amp; Highlights</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm }}>
          <TouchableOpacity onPress={() => {
            if (String(process.env.EXPO_PUBLIC_STATUS_SCHEDULING_ENABLED || '').trim().toLowerCase() !== 'true') {
              Alert.alert('Scheduling is not enabled yet', 'Scheduled publishing will be enabled after the secure backend migration and rollout.');
              return;
            }
            setScheduleEnabled((old) => !old);
          }} accessibilityRole="switch" accessibilityLabel="Schedule this status" accessibilityState={{ checked: scheduleEnabled }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
            <Ionicons name={scheduleEnabled ? 'time' : 'time-outline'} size={19} color={scheduleEnabled ? colors.primary : colors.textSecondary} />
            <Text style={[typography.bodyStrong, { color: scheduleEnabled ? colors.primary : colors.textSecondary }]}>{scheduleEnabled ? 'Scheduling enabled' : 'Schedule for later'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={openScheduledStatusManager} accessibilityRole="button" accessibilityLabel="Open scheduled statuses" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.sm }}>
            <Text style={[typography.small, { color: colors.primary }]}>Scheduled ({scheduledStatuses.length})</Text>
          </TouchableOpacity>
        </View>
        {scheduleEnabled ? <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.sm, gap: spacing.xs }}>
          <Text style={[typography.small, { color: colors.textSecondary }]}>Choose your device-local date and time. Scheduling requires 5 minutes to 30 days notice.</Text>
          <TextInput value={scheduledForInput} onChangeText={setScheduledForInput} placeholder="YYYY-MM-DDTHH:mm" placeholderTextColor={colors.textSecondary} accessibilityLabel="Scheduled status date and time" autoCapitalize="none" autoCorrect={false} style={[typography.body, { color: colors.textPrimary, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, minWidth: 0, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }]} />
          <Text style={[typography.caption, { color: colors.textSecondary }]}>Format: YYYY-MM-DDTHH:mm (24-hour local time)</Text>
        </View> : null}
        <TouchableOpacity onPress={publish} disabled={!statusComposerReady || saving || (!text.trim() && !photo && !video) || (audience === 'selected_contacts' && selectedAudienceIds.length === 0 && selectedCircleIds.length === 0)} accessibilityRole="button" accessibilityLabel={scheduleEnabled ? 'Schedule status' : 'Publish status'} accessibilityState={{ disabled: !statusComposerReady || saving || (!text.trim() && !photo && !video) || (audience === 'selected_contacts' && selectedAudienceIds.length === 0 && selectedCircleIds.length === 0), busy: saving }} style={{ minHeight: 48, borderRadius: radii.md, backgroundColor: !statusComposerReady || saving || (!text.trim() && !photo && !video) || (audience === 'selected_contacts' && selectedAudienceIds.length === 0 && selectedCircleIds.length === 0) ? colors.border : colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
          {saving ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name={scheduleEnabled ? 'time-outline' : 'paper-plane-outline'} size={17} color={colors.onPrimary} />}
          <Text style={[typography.bodyStrong, { color: colors.onPrimary }]}>{saving ? (scheduleEnabled ? 'Scheduling…' : 'Publishing…') : (scheduleEnabled ? 'Schedule status' : 'Publish status')}</Text>
        </TouchableOpacity>
      </GlassCard>
      {discoverStatuses.length > 0 ? (
        <View style={{ marginBottom: spacing.lg }}>
          <View style={{ marginBottom: spacing.sm }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Discover</Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>Fresh moments shared by your contacts</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {discoverStatuses.map((item) => {
              const name = statusUserNames[item.user_id] || 'Contact';
              return (
                <TouchableOpacity key={item.id} onPress={() => openStatus(item)} accessibilityRole="button" accessibilityLabel={'Open story from ' + name} style={{ width: 148, height: 196, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.surfaceElevated || colors.surface, borderWidth: 1, borderColor: colors.border }}>
                  {item.media_kind === 'image' && item.media_url
                    ? <Image source={{ uri: item.media_url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#171526' }}><Ionicons name="play-circle" size={42} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', marginTop: 6 }}>Video story</Text></View>}
                  <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.sm, backgroundColor: '#00000088' }}>
                    <Text numberOfLines={1} style={[typography.small, { color: '#FFFFFF', fontWeight: '800' }]}>{name}</Text>
                    <Text style={[typography.caption, { color: '#FFFFFF' }]}>{ageLabel(item.created_at)}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      {mutedUsers.length ? <GlassCard style={{ marginBottom: spacing.md }} contentStyle={{ padding: spacing.md, gap: spacing.sm }}><Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Muted status accounts ({mutedUsers.length})</Text>{mutedUsers.map((entry) => <View key={entry.muted_user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}><Text style={[typography.caption, { color: colors.textSecondary, flex: 1, minWidth: 0 }]}>{statusUserNames[entry.muted_user_id] || `${String(entry.muted_user_id).slice(0, 8)}…`}</Text><TouchableOpacity onPress={() => unmuteOwner(entry.muted_user_id)} accessibilityRole="button" accessibilityLabel={`Unmute statuses from ${statusUserNames[entry.muted_user_id] || 'this account'}`} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.sm }}><Text style={[typography.small, { color: colors.primary }]}>Unmute</Text></TouchableOpacity></View>)}</GlassCard> : null}<GlassCard style={{ marginBottom: spacing.md }} contentStyle={{ padding: spacing.md, gap: spacing.sm }}><Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Story privacy</Text><Text style={[typography.caption, { color: colors.textSecondary }]}>Exclude specific conversation contacts from all your contact-visible statuses. This does not block messages.</Text><TouchableOpacity onPress={loadPrivacyContacts} disabled={privacyBusy} accessibilityRole="button" accessibilityLabel="Manage excluded status contacts" accessibilityState={{ disabled: privacyBusy, busy: privacyBusy }} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[typography.small, { color: colors.primary }]}>{privacyBusy ? 'Loading contacts…' : 'Manage excluded contacts'}</Text></TouchableOpacity>{excludedUsers.map((entry) => <View key={entry.excluded_user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}><Text style={[typography.caption, { color: colors.textSecondary, flex: 1, minWidth: 0 }]}>{statusUserNames[entry.excluded_user_id] || `${String(entry.excluded_user_id).slice(0, 8)}…`}</Text><TouchableOpacity onPress={async () => { const contact = privacyContacts.find((item) => item.id === entry.excluded_user_id) || { id: entry.excluded_user_id }; await toggleExcluded(contact); }} accessibilityRole="button" accessibilityLabel={`Allow ${statusUserNames[entry.excluded_user_id] || 'this contact'} to view your status`} style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.sm }}><Text style={[typography.small, { color: colors.primary }]}>Allow</Text></TouchableOpacity></View>)}</GlassCard>
{STATUS_PUBLIC_DISCOVERY_ENABLED ? (
      <GlassCard style={{ marginBottom: spacing.md }} contentStyle={{ padding: spacing.md, gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Public discovery</Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>Browse public Status updates. Enabling this setting only makes Public an available audience for your own individual posts.</Text>
          </View>
          <TouchableOpacity onPress={openPrivacyCentre} accessibilityRole="button" accessibilityLabel="Manage public Status discovery privacy" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border }}>
            <Text style={[typography.small, { color: colors.primary }]}>Privacy settings</Text>
          </TouchableOpacity>
        </View>
        {publicFeedLoading ? <Text style={[typography.caption, { color: colors.textSecondary }]}>Loading public updates…</Text> : null}
        {publicFeedError ? <View style={{ gap: spacing.xs }}><Text style={[typography.caption, { color: colors.textSecondary }]}>{publicFeedError}</Text><TouchableOpacity onPress={loadPublicDiscovery} accessibilityRole="button" accessibilityLabel="Retry public Status discovery" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[typography.small, { color: colors.primary }]}>Retry public discovery</Text></TouchableOpacity></View> : null}
        {!publicFeedLoading && !publicFeedError && !publicStatuses.length ? <Text style={[typography.caption, { color: colors.textSecondary }]}>No public Status updates yet.</Text> : null}
        {publicStatuses.map((item) => <TouchableOpacity key={item.id} onPress={() => { setStatusUserNames((old) => ({ ...old, [item.user_id]: item.creator_name })); openStatus(item); }} accessibilityRole="button" accessibilityLabel={"Open public Status from " + item.creator_name} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm, gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            {item.creator_avatar_url ? <Image source={{ uri: item.creator_avatar_url }} accessibilityLabel={item.creator_name + " profile photo"} style={{ width: 34, height: 34, borderRadius: 17 }} /> : <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="person-outline" size={17} color={colors.textSecondary} /></View>}
            <View style={{ flex: 1, minWidth: 0 }}><Text style={[typography.small, { color: colors.textPrimary }]}>{item.creator_name}</Text><Text style={[typography.caption, { color: colors.textSecondary }]}>{ageLabel(item.created_at)} · Public</Text></View>
            <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
          </View>
          {item.text ? <Text style={[typography.body, { color: colors.textPrimary }]} numberOfLines={3}>{item.text}</Text> : null}
          {item.media_kind === 'image' && item.media_url ? <Image source={{ uri: item.media_url }} accessibilityLabel="Public Status photo" style={{ width: '100%', height: 190, borderRadius: radii.md }} resizeMode="cover" /> : null}
          {item.media_kind === 'video' ? <View style={{ minHeight: 64, borderRadius: radii.md, backgroundColor: '#111111', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.xs }}><Ionicons name="play-circle" size={28} color="#FFFFFF" /><Text style={{ color: '#FFFFFF' }}>Public video Status</Text></View> : null}
        </TouchableOpacity>)}
      
        {publicFeedMoreError ? <Text style={[typography.caption, { color: colors.textSecondary }]}>{publicFeedMoreError}</Text> : null}
        {publicFeedHasMore ? <TouchableOpacity onPress={loadMorePublicStatuses} disabled={publicFeedLoadingMore} accessibilityRole="button" accessibilityLabel="Load more public Status updates" accessibilityState={{ disabled: publicFeedLoadingMore, busy: publicFeedLoadingMore }} style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={[typography.small, { color: colors.primary }]}>{publicFeedLoadingMore ? 'Loading more…' : 'Load more public updates'}</Text>
        </TouchableOpacity> : null}
      </GlassCard>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.sm }}><Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1 }]}>Recent statuses</Text>{unreadStatusCount(statuses.filter((item) => !item?.is_own), seenStatusIds) > 0 ? <TouchableOpacity onPress={markAllContactStatusesSeen} accessibilityRole="button" accessibilityLabel="Mark all contact statuses as viewed" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.sm }}><Text style={[typography.small, { color: colors.primary }]}>Mark all viewed</Text></TouchableOpacity> : null}</View>
      <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.md }]}>Contact visibility is restricted by database policy to people who share a conversation with you; selected audiences are enforced by server-side recipient policies. Photo statuses are private and visible only to you or eligible conversation contacts. A view is recorded when you open a status; repeat views by the same account count once.</Text>

        </View>
      }
      renderItem={({ item: group }) => {
        const item = group.latest; const openGroupStatus = () => openStatus(item.is_own ? item : firstUnseenStatus(group.statuses, seenStatusIds, item)); return <GlassCard key={group.ownerId} style={{ marginBottom: spacing.sm }} contentStyle={{ padding: spacing.md, gap: spacing.sm }}><View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1, minWidth: 0 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}><Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{item.is_own ? 'My status' : (statusUserNames[item.user_id] || `Contact ${String(item.user_id || '').slice(0, 8)}`)}</Text>{!item.is_own && unreadStatusCount(group.statuses, seenStatusIds, false) > 0 ? <View accessibilityLabel={`${unreadStatusCount(group.statuses, seenStatusIds, false)} new status updates`} style={{ backgroundColor: colors.primary, borderRadius: 10, minWidth: 20, height: 20, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.background, fontSize: 11, fontWeight: '700' }}>{unreadStatusCount(group.statuses, seenStatusIds, false)}</Text></View> : null}</View><Text style={[typography.caption, { color: colors.textSecondary }]}>{ageLabel(item.created_at)} · {group.statuses.length} update{group.statuses.length === 1 ? '' : 's'} · {item.audience === 'public' ? 'Public' : item.audience === 'only_me' ? 'Only me' : item.audience === 'selected_contacts' ? 'Selected contacts' : 'My contacts'} · {unreadStatusCount(group.statuses, seenStatusIds, item.is_own) ? `${unreadStatusCount(group.statuses, seenStatusIds, item.is_own)} new` : 'Viewed'}</Text></View>{item.is_own ? <TouchableOpacity onPress={() => remove(item)} accessibilityRole="button" accessibilityLabel="Delete status" hitSlop={10} style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={18} color={colors.textSecondary} /></TouchableOpacity> : null}{!item.is_own ? <TouchableOpacity onPress={() => muteOwner(item)} accessibilityRole="button" accessibilityLabel="Mute this account’s statuses" hitSlop={10} style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="volume-mute-outline" size={18} color={colors.textSecondary} /></TouchableOpacity> : null}</View>{item.media_kind === 'video' && item.media_url ? <TouchableOpacity onPress={openGroupStatus} accessibilityRole="button" accessibilityLabel={`Open ${item.is_own ? 'your' : (statusUserNames[item.user_id] || 'contact')} status video`} style={{ minHeight: 70, borderRadius: radii.md, backgroundColor: '#111111', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="play-circle" size={42} color="#FFFFFF" /><Text style={{ color: '#FFFFFF' }}>Video status</Text></TouchableOpacity> : null}{item.media_kind === 'image' && item.media_url ? <Image source={{ uri: item.media_url }} accessibilityLabel="Status photo" style={{ width: '100%', height: 220, borderRadius: radii.md }} resizeMode="cover" /> : null}{item.text ? <Text style={[typography.body, { color: colors.textPrimary }]}>{item.text}</Text> : null}{item.media_kind === 'image' && !item.media_url ? <Text style={[typography.caption, { color: colors.textSecondary }]}>Photo unavailable or access expired. Refresh to try again.</Text> : null}{item.is_own ? <Text style={[typography.caption, { color: colors.textSecondary }]}><Ionicons name="eye-outline" size={13} color={colors.textSecondary} /> {item.view_count || 0} {item.view_count === 1 ? 'view' : 'views'}</Text> : null}<TouchableOpacity onPress={openGroupStatus} accessibilityRole="button" accessibilityLabel={`Open ${item.is_own ? 'your' : (statusUserNames[item.user_id] || 'contact')} status`} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[typography.small, { color: colors.primary }]}>{item.is_own ? 'View status' : 'Open status'}</Text></TouchableOpacity><Text style={[typography.caption, { color: colors.textSecondary }]}>Latest update expires {new Date(item.expires_at).toLocaleString()}</Text></GlassCard>;
      }}
      ListEmptyComponent={
        loading ? <View style={{ padding: spacing.xl, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /></View>
          : error ? null
          : <View style={{ paddingVertical: spacing.xl, alignItems: 'center' }}><Ionicons name="aperture-outline" size={34} color={colors.textSecondary} /><Text style={[typography.body, { color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' }]}>{statusSearch.trim() || statusFilter !== 'all' ? 'No matching stories yet. Try another filter or clear your search.' : 'No active statuses yet. Publish a short update above.'}</Text></View>
      }
      ListFooterComponent={loading && groupedStatuses.length ? <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.md }} /> : null}
    />
    <Modal visible={privacyModalOpen} transparent animationType="slide" onRequestClose={() => setPrivacyModalOpen(false)}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
        <View style={{ maxHeight: '82%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1, minWidth: 0 }]}>
              {privacyMode === 'circles' ? (activeCircleId ? 'Edit circle members' : 'Manage audience circles') : privacyMode === 'select' ? 'Choose status audience' : 'Exclude contacts from statuses'}
            </Text>
            {privacyMode === 'circles' && activeCircleId ? <TouchableOpacity onPress={() => { setActiveCircleId(null); setCircleMemberIds([]); setPrivacySearch(''); }} accessibilityRole="button" accessibilityLabel="Back to audience circles" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={21} color={colors.textPrimary} /></TouchableOpacity> : null}
            <TouchableOpacity onPress={() => setPrivacyModalOpen(false)} accessibilityRole="button" accessibilityLabel="Close status privacy settings" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={24} color={colors.textPrimary} /></TouchableOpacity>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
            {privacyMode === 'circles'
              ? activeCircleId ? 'Choose up to 100 eligible conversation contacts. Membership is private to you; excluded and blocked contacts still cannot view your statuses.' : 'Create reusable private groups of conversation contacts. Selecting a circle adds its members to the next selected-contact status only; it does not change existing statuses.'
              : privacyMode === 'select' ? 'Only selected contacts or selected circle members can view this status. Contacts excluded by Story privacy cannot view it; exclusions take precedence.' : 'Excluded people cannot read your contact-visible status media or text. Changes apply to existing active statuses too.'}
          </Text>
          {privacyMode !== 'circles' || activeCircleId ? <TextInput value={privacySearch} onChangeText={setPrivacySearch} placeholder="Search contacts by name or ID" placeholderTextColor={colors.textSecondary} accessibilityLabel="Search status privacy contacts" returnKeyType="search" autoCapitalize="none" style={[typography.body, { color: colors.textPrimary, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, minWidth: 0, width: '100%', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginBottom: spacing.sm }]} /> : null}
          <Text accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
            {privacyMode === 'circles'
              ? activeCircleId ? `${filterStatusContacts(privacyContacts, privacySearch).length} contacts · ${circleMemberIds.length}/100 selected` : `${statusCircles.length} circles · ${selectedCircleIds.length} selected for the next status`
              : privacyMode === 'select' ? `${filterStatusContacts(privacyContacts, privacySearch).length} matching contact(s) · ${removeExcludedStatusAudienceIds(selectedAudienceIds, excludedUsers).length} eligible selected · ${selectedCircleIds.length} circle(s) selected · ${excludedUsers.length} excluded` : `${excludedUsers.length} excluded in total`}
          </Text>
          {privacyLoadError ? <View accessibilityRole="alert" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.sm, gap: spacing.sm }}>
            <Text style={[typography.body, { color: colors.textPrimary }]}>{privacyLoadError}</Text>
            <TouchableOpacity onPress={privacyMode === 'circles' ? openCircleManager : privacyMode === 'select' ? loadSelectedAudienceContacts : loadPrivacyContacts} disabled={privacyBusy} accessibilityRole="button" accessibilityLabel="Retry loading status privacy settings" style={{ minHeight: 48, justifyContent: 'center' }}>
              <Text style={[typography.bodyStrong, { color: colors.primary }]}>{privacyBusy ? 'Retrying…' : 'Try again'}</Text>
            </TouchableOpacity>
          </View> : null}
          {privacyMode === 'exclude' ? <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
            <TouchableOpacity disabled={privacyBusy || !!privacyLoadError || filterStatusContacts(privacyContacts, privacySearch).length === 0} onPress={() => applyBulkExclusions(true)} accessibilityRole="button" accessibilityLabel="Exclude all matching contacts" style={{ flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, opacity: privacyBusy ? 0.5 : 1 }}><Text style={[typography.small, { color: colors.primary }]}>{privacyBusy ? 'Updating…' : 'Exclude matching'}</Text></TouchableOpacity>
            <TouchableOpacity disabled={privacyBusy || !!privacyLoadError || !filterStatusContacts(privacyContacts, privacySearch).some((contact) => excludedUsers.some((row) => row.excluded_user_id === contact.id))} onPress={() => applyBulkExclusions(false)} accessibilityRole="button" accessibilityLabel="Allow all matching contacts" style={{ flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, opacity: privacyBusy ? 0.5 : 1 }}><Text style={[typography.small, { color: colors.primary }]}>Allow matching</Text></TouchableOpacity>
          </View> : privacyMode === 'select' ? <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <TouchableOpacity disabled={privacyBusy || !!privacyLoadError || filterEligibleStatusAudienceContacts(filterStatusContacts(privacyContacts, privacySearch), excludedUsers).length === 0} onPress={() => setSelectedAudienceIds((old) => updateSelectedAudienceIds(old, filterEligibleStatusAudienceContacts(filterStatusContacts(privacyContacts, privacySearch), excludedUsers).map((contact) => contact.id), true))} accessibilityRole="button" accessibilityLabel="Select all matching status contacts" style={{ flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, opacity: privacyBusy ? 0.5 : 1 }}><Text style={[typography.small, { color: colors.primary }]}>Select matching</Text></TouchableOpacity>
              <TouchableOpacity disabled={privacyBusy || !!privacyLoadError || !filterStatusContacts(privacyContacts, privacySearch).some((contact) => selectedAudienceIds.includes(contact.id))} onPress={() => setSelectedAudienceIds((old) => updateSelectedAudienceIds(old, filterStatusContacts(privacyContacts, privacySearch).map((contact) => contact.id), false))} accessibilityRole="button" accessibilityLabel="Clear matching status contacts" style={{ flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, opacity: privacyBusy ? 0.5 : 1 }}><Text style={[typography.small, { color: colors.primary }]}>Clear matching</Text></TouchableOpacity>
            </View>
            <TouchableOpacity onPress={openCircleManager} disabled={privacyBusy || !!privacyLoadError} accessibilityRole="button" accessibilityLabel="Manage custom audience circles" style={{ minHeight: 48, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', alignItems: 'center' }}><Text style={[typography.bodyStrong, { color: colors.primary }]}>Manage custom circles</Text></TouchableOpacity>
          </View> : privacyMode === 'circles' && activeCircleId ? <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
            <TouchableOpacity disabled={privacyBusy || !!privacyLoadError || filterStatusContacts(privacyContacts, privacySearch).length === 0 || circleMemberIds.length >= 100} onPress={() => setCircleMemberIds((old) => [...new Set([...old, ...filterStatusContacts(privacyContacts, privacySearch).map((contact) => contact.id)])].slice(0, 100))} accessibilityRole="button" accessibilityLabel="Add matching contacts to circle" style={{ flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border }}><Text style={[typography.small, { color: colors.primary }]}>Add matching</Text></TouchableOpacity>
            <TouchableOpacity disabled={privacyBusy || !!privacyLoadError || !filterStatusContacts(privacyContacts, privacySearch).some((contact) => circleMemberIds.includes(contact.id))} onPress={() => setCircleMemberIds((old) => old.filter((id) => !filterStatusContacts(privacyContacts, privacySearch).some((contact) => contact.id === id)))} accessibilityRole="button" accessibilityLabel="Remove matching contacts from circle" style={{ flex: 1, minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radii.md, borderWidth: 1, borderColor: colors.border }}><Text style={[typography.small, { color: colors.primary }]}>Remove matching</Text></TouchableOpacity>
          </View> : null}
          {privacyMode === 'circles' && !activeCircleId ? <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
            <TextInput value={newCircleName} onChangeText={setNewCircleName} placeholder="New circle name" placeholderTextColor={colors.textSecondary} accessibilityLabel="New audience circle name" maxLength={40} style={[typography.body, { flex: 1, color: colors.textPrimary, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, minWidth: 0, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }]} />
            <TouchableOpacity onPress={createCircle} disabled={privacyBusy || !newCircleName.trim()} accessibilityRole="button" accessibilityLabel="Create audience circle" style={{ minWidth: 104, minHeight: 48, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: privacyBusy || !newCircleName.trim() ? 0.5 : 1 }}><Text style={[typography.small, { color: colors.background }]}>Create</Text></TouchableOpacity>
          </View> : null}
          <ScrollView keyboardShouldPersistTaps="handled">
            {privacyMode === 'circles' && !activeCircleId ? statusCircles.map((circle) => {
              const checked = selectedCircleIds.includes(circle.id);
              return <View key={circle.id} style={{ minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <TouchableOpacity onPress={() => toggleSelectedCircle(circle)} accessibilityRole="checkbox" accessibilityLabel={`${circle.name}, selected for status audience`} accessibilityState={{ checked }} style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? colors.primary : colors.textSecondary} />
                  <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>{circle.name}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => editCircleMembers(circle)} disabled={privacyBusy} accessibilityRole="button" accessibilityLabel={`Edit members in ${circle.name}`} style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="people-outline" size={19} color={colors.primary} /></TouchableOpacity>
                <TouchableOpacity onPress={() => removeCircle(circle)} disabled={privacyBusy} accessibilityRole="button" accessibilityLabel={`Delete ${circle.name}`} style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={18} color={colors.textSecondary} /></TouchableOpacity>
              </View>;
            }) : privacyMode === 'circles' && activeCircleId ? filterStatusContacts(privacyContacts, privacySearch).map((contact) => {
              const checked = circleMemberIds.includes(contact.id);
              const disabled = privacyBusy || !!privacyLoadError || (!checked && circleMemberIds.length >= 100);
              return <TouchableOpacity key={contact.id} disabled={disabled} onPress={() => toggleCircleMember(contact)} accessibilityRole="checkbox" accessibilityLabel={`${contact.name}, custom circle member`} accessibilityState={{ checked, disabled }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: disabled ? 0.55 : 1 }}>
                <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>{contact.name}</Text>
                <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? colors.primary : colors.textSecondary} />
              </TouchableOpacity>;
            }) : filterStatusContacts(privacyContacts, privacySearch).map((contact) => {
              const isExcluded = excludedUsers.some((row) => row.excluded_user_id === contact.id);
              const checked = privacyMode === 'select' ? selectedAudienceIds.includes(contact.id) : isExcluded;
              const disabled = privacyBusy || !!privacyLoadError || (privacyMode === 'select' && isExcluded);
              return <TouchableOpacity key={contact.id} disabled={disabled} onPress={() => privacyMode === 'select' ? toggleSelectedAudience(contact) : toggleExcluded(contact)} accessibilityRole="checkbox" accessibilityLabel={`${contact.name}${isExcluded ? ', excluded from your statuses' : ', status audience selection'}`} accessibilityState={{ checked, disabled }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: disabled ? 0.55 : 1 }}>
                <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>{contact.name}{privacyMode === 'select' && isExcluded ? ' · excluded by Story privacy' : ''}</Text>
                <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? colors.primary : colors.textSecondary} />
              </TouchableOpacity>;
            })}
            {privacyMode === 'circles' && !activeCircleId && statusCircles.length === 0 && !privacyLoadError ? <Text style={[typography.body, { color: colors.textSecondary, paddingVertical: spacing.md }]}>No custom circles yet. Create one above, then add conversation contacts.</Text> : null}
            {privacyMode !== 'circles' && privacyLoadError ? null : privacyContacts.length === 0 && (privacyMode !== 'circles' || !!activeCircleId) ? <Text style={[typography.body, { color: colors.textSecondary }]}>No conversation contacts found.</Text> : null}
            {privacyMode !== 'circles' && filterStatusContacts(privacyContacts, privacySearch).length === 0 && privacyContacts.length > 0 ? <Text style={[typography.body, { color: colors.textSecondary, paddingVertical: spacing.md }]}>No contacts match “{privacySearch.trim()}”.</Text> : null}
          </ScrollView>
          {privacyMode === 'select' ? <TouchableOpacity onPress={() => setPrivacyModalOpen(false)} accessibilityRole="button" accessibilityLabel="Done selecting status audience" style={{ minHeight: 48, marginTop: spacing.sm, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={[typography.bodyStrong, { color: colors.background }]}>Done selecting</Text></TouchableOpacity> : null}
          {privacyMode === 'circles' && activeCircleId ? <TouchableOpacity onPress={saveCircleMembers} disabled={privacyBusy || !!privacyLoadError} accessibilityRole="button" accessibilityLabel="Save custom audience circle members" style={{ minHeight: 48, marginTop: spacing.sm, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: privacyBusy ? 0.5 : 1 }}><Text style={[typography.bodyStrong, { color: colors.background }] }>{privacyBusy ? 'Saving…' : 'Save circle members'}</Text></TouchableOpacity> : null}
          {privacyMode === 'circles' && !activeCircleId ? <TouchableOpacity onPress={() => { setPrivacyMode('select'); setPrivacySearch(''); }} accessibilityRole="button" accessibilityLabel="Done managing custom circles" style={{ minHeight: 48, marginTop: spacing.sm, borderRadius: radii.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={[typography.bodyStrong, { color: colors.background }]}>Done managing circles</Text></TouchableOpacity> : null}
        </View>
      </View>
    </Modal>
    <Modal visible={archiveManagerOpen} transparent animationType="slide" onRequestClose={closeArchiveManager}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
        <View style={{ maxHeight: '88%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Archive &amp; Highlights</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Expired stories are preserved privately. Highlights stay private in this release.</Text>
            </View>
            <TouchableOpacity onPress={closeArchiveManager} accessibilityRole="button" accessibilityLabel="Close archive and Highlights" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={23} color={colors.textPrimary} /></TouchableOpacity>
          </View>
          {archivePreview ? <View style={{ flex: 1, gap: spacing.md, paddingVertical: spacing.md }}>
            <TouchableOpacity onPress={() => setArchivePreview(null)} accessibilityRole="button" accessibilityLabel="Back to archive and Highlights" style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Ionicons name="arrow-back" size={19} color={colors.primary} />
              <Text style={[typography.small, { color: colors.primary }]}>Back to Archive &amp; Highlights</Text>
            </TouchableOpacity>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{archivePreview.status_text || (archivePreview.media_kind === 'video' ? 'Video status' : archivePreview.media_kind === 'image' ? 'Photo status' : 'Text status')}</Text>
            {archivePreview.media_url && archivePreview.media_kind === 'image'
              ? <Image source={{ uri: archivePreview.media_url }} resizeMode="contain" style={{ width: '100%', height: 420, borderRadius: radii.md, backgroundColor: colors.background }} />
              : archivePreview.media_url && archivePreview.media_kind === 'video'
                ? <StatusVideo uri={archivePreview.media_url} height={420} paused={false} onError={() => Alert.alert('Video unavailable', 'This archived video could not be played. Refresh the archive to renew its private media link.')} />
                : <View style={{ minHeight: 180, borderRadius: radii.md, padding: spacing.lg, backgroundColor: colors.background, justifyContent: 'center' }}>
                    <Text style={[typography.body, { color: colors.textPrimary, textAlign: 'center' }]}>{archivePreview.status_text || (archivePreview.media_unavailable ? 'The original media is no longer available.' : 'No media attached to this Status.')}</Text>
                  </View>}
            <Text style={[typography.caption, { color: colors.textSecondary }]}>{archivePreview.original_created_at ? new Date(archivePreview.original_created_at).toLocaleString() : ''}</Text>
            {archivePreview.media_unavailable ? <Text style={[typography.caption, { color: colors.error }]}>Original media unavailable</Text> : null}
            {archivePreview.media_url ? <TouchableOpacity onPress={() => saveStatusMedia(archivePreview.media_url, archivePreview.media_kind === 'video' ? 'video' : 'image')} accessibilityRole="button" accessibilityLabel="Save archived Status media to device" style={{ minHeight: 48, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', alignItems: 'center' }}>
              <Text style={[typography.small, { color: colors.primary }]}>Save to device</Text>
            </TouchableOpacity> : null}
          </View> : null}
          {archivePreview ? null : <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
            {['archive', 'highlights'].map((view) => <TouchableOpacity key={view} onPress={() => setArchiveView(view)} accessibilityRole="tab" accessibilityLabel={view === 'archive' ? 'Archive tab' : 'Highlights tab'} accessibilityState={{ selected: archiveView === view }} style={{ flex: 1, minHeight: 44, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: archiveView === view ? colors.primary : colors.background }}>
              <Text style={[typography.small, { color: archiveView === view ? colors.onPrimary : colors.textSecondary }]}>{view === 'archive' ? `Archive (${archiveItems.length})` : `Highlights (${statusHighlights.length})`}</Text>
            </TouchableOpacity>)}
          </View>}
          {archivePreview ? null : archiveView === 'archive' ? <ScrollView contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>Archive retains expired Statuses for up to 365 days. Select up to 20 items to create a private Highlight.</Text>
            <TouchableOpacity onPress={async () => { setArchiveBusy(true); try { const result = await archiveExpiredStatuses(); await refreshArchiveManager(); if (result?.failed || result?.more) Alert.alert('Archive partially complete', 'Some source statuses were kept for a safe retry.'); } catch (e) { Alert.alert('Archive unavailable', e?.message || 'Please try again.'); } finally { setArchiveBusy(false); } }} disabled={archiveBusy} accessibilityRole="button" accessibilityLabel="Archive expired statuses now" style={{ minHeight: 48, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', alignItems: 'center' }}>
              <Text style={[typography.small, { color: colors.primary }]}>{archiveBusy ? 'Working…' : 'Archive expired statuses now'}</Text>
            </TouchableOpacity>
            {archiveBusy ? <ActivityIndicator color={colors.primary} /> : null}
            {!archiveBusy && archiveItems.length === 0 ? <Text style={[typography.body, { color: colors.textSecondary, paddingVertical: spacing.lg }]}>Your archive is empty. Expired statuses will appear here after they are safely archived.</Text> : null}
            {archiveItems.map((item) => <View key={item.archive_id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.sm }}>
              <TouchableOpacity onPress={() => setArchivePreview(item)} accessibilityRole="button" accessibilityLabel={`Preview archived ${item.media_kind || 'text'} status`} style={{ width: 72, height: 72, borderRadius: radii.sm, overflow: 'hidden' }}>
                {item.media_url && item.media_kind === 'image' ? <Image source={{ uri: item.media_url }} style={{ width: 72, height: 72, borderRadius: radii.sm }} /> : <View style={{ width: 72, height: 72, borderRadius: radii.sm, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={item.media_kind === 'video' ? 'play-circle-outline' : 'document-text-outline'} size={28} color={colors.textSecondary} /></View>}
              </TouchableOpacity>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={[typography.small, { color: colors.textPrimary }]} numberOfLines={2}>{item.status_text || (item.media_kind === 'video' ? 'Video status' : item.media_kind === 'image' ? 'Photo status' : 'Text status')}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>{new Date(item.original_created_at).toLocaleDateString()}</Text>
                {item.media_unavailable ? <Text style={[typography.caption, { color: colors.error }]}>Original media unavailable</Text> : null}
                <TouchableOpacity onPress={() => toggleArchiveSelection(item.archive_id)} accessibilityRole="checkbox" accessibilityLabel={archiveSelectedIds.includes(item.archive_id) ? 'Remove archived status from Highlight selection' : 'Select archived status for Highlight'} accessibilityState={{ checked: archiveSelectedIds.includes(item.archive_id) }} style={{ minHeight: 40, justifyContent: 'center' }}>
                  <Text style={[typography.caption, { color: archiveSelectedIds.includes(item.archive_id) ? colors.primary : colors.textSecondary }]}>{archiveSelectedIds.includes(item.archive_id) ? '✓ Selected for Highlight' : 'Select for Highlight'}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity onPress={() => deleteArchiveItem(item)} accessibilityRole="button" accessibilityLabel="Delete archived status" style={{ minWidth: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={18} color={colors.error} /></TouchableOpacity>
            </View>)}
            <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Create a private Highlight ({archiveSelectedIds.length}/20)</Text>
              <TextInput value={highlightTitle} onChangeText={setHighlightTitle} maxLength={32} placeholder="Highlight title" placeholderTextColor={colors.textSecondary} accessibilityLabel="Private Highlight title" style={[typography.body, { color: colors.textPrimary, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: spacing.md, minHeight: 48 }]} />
              <TouchableOpacity onPress={createHighlightFromArchive} disabled={archiveBusy || !highlightTitle.trim() || archiveSelectedIds.length === 0} accessibilityRole="button" accessibilityLabel="Create private Highlight" accessibilityState={{ disabled: archiveBusy || !highlightTitle.trim() || archiveSelectedIds.length === 0, busy: archiveBusy }} style={{ minHeight: 48, borderRadius: radii.md, backgroundColor: archiveBusy || !highlightTitle.trim() || archiveSelectedIds.length === 0 ? colors.border : colors.primary, justifyContent: 'center', alignItems: 'center' }}>
                <Text style={[typography.small, { color: colors.onPrimary }]}>{archiveBusy ? 'Saving…' : 'Create private Highlight'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView> : <ScrollView contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }}>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>Highlights are private to your account. Public profile sharing is not enabled by this release.</Text>
            {archiveBusy ? <ActivityIndicator color={colors.primary} /> : null}
            {!archiveBusy && statusHighlights.length === 0 ? <Text style={[typography.body, { color: colors.textSecondary, paddingVertical: spacing.lg }]}>No Highlights yet. Select archived statuses to create one.</Text> : null}
            {statusHighlights.map((highlight) => <View key={highlight.highlight_id} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{highlight.title}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>{highlight.item_count} archived status(es)</Text>
                </View>
                <TouchableOpacity onPress={() => deleteHighlight(highlight)} accessibilityRole="button" accessibilityLabel="Delete private Highlight" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={18} color={colors.error} /></TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {(highlight.items || []).map((item) => <TouchableOpacity key={item.archive_id} onPress={() => setArchivePreview(item)} accessibilityRole="button" accessibilityLabel={`Preview Highlight ${item.media_kind || 'text'} status`} style={{ width: 64, height: 64, borderRadius: radii.sm, overflow: 'hidden' }}>
                  {item.media_url && item.media_kind === 'image' ? <Image source={{ uri: item.media_url }} style={{ width: 64, height: 64, borderRadius: radii.sm }} /> : <View style={{ width: 64, height: 64, borderRadius: radii.sm, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={item.media_kind === 'video' ? 'play-circle-outline' : 'document-text-outline'} size={22} color={colors.textSecondary} /></View>}
                </TouchableOpacity>)}
              </View>
            </View>)}
          </ScrollView>}
          <TouchableOpacity onPress={refreshArchiveManager} disabled={archiveBusy} accessibilityRole="button" accessibilityLabel="Refresh archive and Highlights" style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm }}>
            <Text style={[typography.small, { color: colors.primary }]}>Refresh</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
    <Modal visible={privacyCentreOpen} transparent animationType="slide" onRequestClose={() => setPrivacyCentreOpen(false)}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
        <View style={{ maxHeight: '86%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Status privacy centre</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Understand and manage who can see your stories.</Text>
            </View>
            <TouchableOpacity onPress={() => { setPrivacyCentreOpen(false); setPrivacyStatus(null); }} accessibilityRole="button" accessibilityLabel="Close Status privacy centre" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={23} color={colors.textPrimary} /></TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ gap: spacing.md }}>
            <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, gap: spacing.xs }}>
              <Text style={[typography.small, { color: colors.primary }]}>{privacyStatus ? 'THIS PUBLISHED STATUS' : 'NEXT STATUS'}</Text>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>
                {privacyStatus
                  ? privacyStatus.audience === 'public' ? 'Public discovery' : privacyStatus.audience === 'only_me' ? 'Only you' : privacyStatus.audience === 'selected_contacts' ? 'The saved selected-contact recipient list' : 'Eligible conversation contacts'
                  : audience === 'public' ? 'Public discovery' : audience === 'only_me' ? 'Only you' : audience === 'selected_contacts' ? 'Selected contacts and chosen circles' : 'Eligible conversation contacts'}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                {privacyStatus ? `Expires ${new Date(privacyStatus.expires_at).toLocaleString()}. The saved audience is checked by the server when someone opens it.` : `Expires after ${expiryHours} hours. Active Status visibility is checked on the server when someone opens it.`}
              </Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{selectedAudienceIds.length} directly selected for the next status · {selectedCircleIds.length} selected circle(s) · {excludedUsers.length} excluded · {mutedUsers.length} muted.</Text>
              {privacyStatus?.audience === 'selected_contacts' ? <Text style={[typography.caption, { color: colors.textSecondary }]}>This status uses the recipient snapshot saved when it was published. Editing a reusable circle now does not change this status.</Text> : null}
            </View>
            <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Who can view a status?</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>• My contacts: people with an eligible conversation connection, unless blocked or excluded.</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>• Selected contacts: only the recipients saved with that status; selected circles are expanded into the same private recipient list.</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>• Only me: visible only to your account.</Text>
              {STATUS_PUBLIC_DISCOVERY_ENABLED ? <Text style={[typography.caption, { color: colors.textSecondary }]}>• Public: discoverable by signed-in ZannyChat accounts only when you explicitly enable public discovery and choose Public for that individual status. Blocks and exclusions still apply; turning discovery off hides your public statuses.</Text> : null}
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Blocks and exclusions take precedence over contacts and circles. Changing a reusable circle does not rewrite audiences of statuses already published.</Text>
            </View>
            <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Private by design</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Status media is stored in a private bucket. Access is checked against the status owner, audience, blocks, exclusions and expiry. Scheduled statuses remain hidden until the delivery worker publishes them.</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Your own viewer list and counts are private to you. Replies are private conversations, not public comments.</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>People who can view a status may still capture or share what they see. The app cannot guarantee screenshot prevention.</Text>
            </View>
            <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, gap: spacing.xs }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Privacy controls</Text>
              {STATUS_PUBLIC_DISCOVERY_ENABLED ? <TouchableOpacity onPress={togglePublicDiscovery} disabled={publicDiscoveryBusy} accessibilityRole="switch" accessibilityLabel="Allow my Status updates in public discovery" accessibilityState={{ checked: publicDiscoveryEnabled, disabled: publicDiscoveryBusy }} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[typography.small, { color: colors.primary }]}>{publicDiscoveryBusy ? 'Saving public discovery…' : publicDiscoveryEnabled ? 'Disable public discovery' : 'Enable public discovery'}</Text></TouchableOpacity> : null}
              <TouchableOpacity onPress={() => { setPrivacyCentreOpen(false); loadPrivacyContacts(); }} accessibilityRole="button" accessibilityLabel="Manage excluded Status contacts" style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[typography.small, { color: colors.primary }]}>Manage excluded contacts ({excludedUsers.length})</Text></TouchableOpacity>
              {statusCirclesEnabled ? <TouchableOpacity onPress={() => { setPrivacyCentreOpen(false); openCircleManager(); }} accessibilityRole="button" accessibilityLabel="Manage private Status audience circles" style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[typography.small, { color: colors.primary }]}>Manage private circles ({statusCircles.length})</Text></TouchableOpacity> : null}
            </View>
            {mutedUsers.length ? <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.md, gap: spacing.xs }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Muted accounts</Text>
              {mutedUsers.map((row) => <View key={row.muted_user_id} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
                <Text style={[typography.caption, { color: colors.textSecondary, flex: 1 }]} numberOfLines={1}>{statusUserNames[row.muted_user_id] || `Account ${String(row.muted_user_id || '').slice(0, 8)}`}</Text>
                <TouchableOpacity onPress={() => unmuteOwner(row.muted_user_id)} accessibilityRole="button" accessibilityLabel="Unmute Status account" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.sm }}><Text style={[typography.small, { color: colors.primary }]}>Unmute</Text></TouchableOpacity>
              </View>)}
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Muting changes what appears in your feed; it does not block an account from seeing your statuses.</Text>
            </View> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
    <Modal visible={scheduleManagerOpen} transparent animationType="slide" onRequestClose={() => setScheduleManagerOpen(false)}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
        <View style={{ maxHeight: '78%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Scheduled statuses</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Private until the scheduled time. Unready media is never published.</Text>
            </View>
            <TouchableOpacity onPress={() => setScheduleManagerOpen(false)} accessibilityRole="button" accessibilityLabel="Close scheduled statuses" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={23} color={colors.textPrimary} /></TouchableOpacity>
          </View>
          <ScrollView>
            {scheduleManagerBusy ? <ActivityIndicator color={colors.primary} /> : null}
            {!scheduleManagerBusy && scheduledStatuses.length === 0 ? <Text style={[typography.body, { color: colors.textSecondary, paddingVertical: spacing.lg }]}>No scheduled statuses. Your scheduled posts will appear here.</Text> : null}
            {scheduledStatuses.map((item) => <View key={item.status_id} style={{ paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, gap: spacing.xs }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]} numberOfLines={2}>{item.status_text || (item.media_kind === 'video' ? 'Video status' : item.media_kind === 'image' ? 'Photo status' : 'Text status')}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Scheduled for {new Date(item.scheduled_for).toLocaleString()}</Text>
              <Text style={[typography.caption, { color: item.state === 'expired' ? colors.error : colors.textSecondary }]}>{item.state === 'expired' ? 'Expired before publication' : item.ready ? 'Ready to publish at the scheduled time' : 'Waiting for media upload'}</Text>
              <TouchableOpacity onPress={() => cancelScheduledStatusItem(item)} disabled={scheduleManagerBusy} accessibilityRole="button" accessibilityLabel="Cancel scheduled status" style={{ minHeight: 48, alignItems: 'flex-start', justifyContent: 'center' }}><Text style={[typography.small, { color: colors.error }]}>Cancel scheduled status</Text></TouchableOpacity>
            </View>)}
          </ScrollView>
          <TouchableOpacity onPress={openScheduledStatusManager} disabled={scheduleManagerBusy} accessibilityRole="button" accessibilityLabel="Refresh scheduled statuses" style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center', marginTop: spacing.sm }}><Text style={[typography.bodyStrong, { color: colors.primary }]}>Refresh</Text></TouchableOpacity>
        </View>
      </View>
    </Modal>
    <Modal visible={!!viewing} transparent animationType="fade" statusBarTranslucent onRequestClose={() => { statusOpenRequestRef.current += 1; setViewing(null); setStatusPaused(false); }}>
      <View style={{ flex: 1, backgroundColor: '#070711', justifyContent: 'space-between', paddingTop: Platform.OS === 'android' ? 28 : spacing.md, paddingBottom: spacing.md }}>
        {viewing ? <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          <View accessibilityRole="progressbar" accessibilityLabel="Status display progress" accessibilityValue={{ min: 0, max: 100, now: Math.round(statusProgress) }} style={{ flexDirection: 'row', gap: 4, height: 3, marginBottom: spacing.md }}>
            {(statuses.filter((item) => item.user_id === viewing.user_id && isStatusActiveAt(item)).sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())).map((item) => <View key={item.id} style={{ flex: 1, overflow: 'hidden', borderRadius: 4, backgroundColor: '#FFFFFF55' }}>
              <View style={{ width: item.id === viewing.id ? `${statusProgress}%` : (seenStatusIds.includes(item.id) ? '100%' : '0%'), height: '100%', backgroundColor: '#BCA6FF' }} />
            </View>)}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: '#9B7BFF', backgroundColor: '#29203F', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={viewing.is_own ? 'person' : 'person-circle'} size={25} color="#E7DCFF" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>{viewing.is_own ? 'Your status' : (statusUserNames[viewing.user_id] || 'Contact')}</Text>
              <Text style={{ color: '#C5BDD7', fontSize: 11, marginTop: 2 }}>{ageLabel(viewing.created_at)} · expires {new Date(viewing.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
            </View>
            {(viewing.media_kind === 'image' || viewing.media_kind === 'video') && viewing.media_url ? <TouchableOpacity onPress={() => saveStatusMedia(viewing.media_url, viewing.media_kind)} accessibilityRole="button" accessibilityLabel="Save status media to device" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="download-outline" size={21} color="#FFFFFF" /></TouchableOpacity> : null}
            {!viewing.is_own && (statusReportsEnabled || viewing.audience === 'public') ? <TouchableOpacity onPress={() => reportStatus(viewing)} accessibilityRole="button" accessibilityLabel="Report this status" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="flag-outline" size={19} color="#FFFFFF" /></TouchableOpacity> : null}
            {!viewing.is_own ? <TouchableOpacity onPress={() => muteOwner(viewing)} accessibilityRole="button" accessibilityLabel="Mute this account’s statuses" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="volume-mute-outline" size={20} color="#FFFFFF" /></TouchableOpacity> : null}
            {viewing.is_own ? <TouchableOpacity onPress={() => openPrivacyCentre(viewing)} accessibilityRole="button" accessibilityLabel="Explain who can see this Status" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="shield-checkmark-outline" size={19} color="#FFFFFF" /></TouchableOpacity> : null}
            <TouchableOpacity onPress={() => setStatusPaused((paused) => !paused)} accessibilityRole="button" accessibilityLabel={statusPaused ? 'Resume status playback' : 'Pause status playback'} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={statusPaused ? 'play' : 'pause'} size={21} color="#FFFFFF" /></TouchableOpacity>
            <TouchableOpacity onPress={() => { statusOpenRequestRef.current += 1; setViewing(null); setStatusPaused(false); }} accessibilityRole="button" accessibilityLabel="Close status viewer" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={26} color="#FFFFFF" /></TouchableOpacity>
          </View>
        </View> : null}
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.sm, paddingVertical: spacing.md }}>
          {viewing?.media_kind === 'video' && viewing?.media_url && !mediaLoadError ? <StatusVideo uri={viewing.media_url} paused={statusPaused} onError={handleStatusVideoError} /> : null}
          {viewing?.media_kind === 'image' && viewing?.media_url && !mediaLoadError ? <Image key={`${viewing.id}:${viewing.media_url}`} source={{ uri: viewing.media_url }} accessibilityLabel="Opened status photo" onError={handleStatusVideoError} resizeMode="contain" style={{ width: '100%', height: '100%' }} /> : null}
          {viewing?.media_kind === 'text' || (viewing && !viewing.media_url && !['image', 'video'].includes(viewing.media_kind)) ? <View style={{ width: '100%', minHeight: '52%', borderRadius: 28, padding: spacing.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: '#211A36', borderWidth: 1, borderColor: '#8B70C955' }}>
            <Text style={{ color: '#FFFFFF', textAlign: 'center', fontSize: 27, lineHeight: 37, fontWeight: '700' }}>{viewing.text}</Text>
            {translatedStatus?.statusId === viewing.id ? <View style={{ marginTop: spacing.lg, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: '#FFFFFF30', width: '100%' }}>
              <Text style={{ color: '#CDBBFF', textAlign: 'center', fontSize: 11, fontWeight: '700', marginBottom: spacing.xs }}>{String(translationLanguage).toUpperCase()} TRANSLATION</Text>
              <Text style={{ color: '#FFFFFF', textAlign: 'center', fontSize: 19, lineHeight: 28 }}>{translatedStatus.text}</Text>
            </View> : null}
          </View> : null}
          {viewing && (mediaLoadError || ((viewing.media_kind === 'image' || viewing.media_kind === 'video') && !viewing.media_url)) ? <View accessibilityRole="alert" style={{ alignItems: 'center', gap: spacing.sm, padding: spacing.lg }}><Ionicons name="cloud-offline-outline" size={34} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', textAlign: 'center' }}>This media could not be loaded.</Text><TouchableOpacity onPress={retryStatusMedia} disabled={retryingMedia} accessibilityRole="button" accessibilityLabel="Retry loading status media" style={{ minHeight: 48, minWidth: 120, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#BCA6FF', borderRadius: 18, paddingHorizontal: spacing.md }}><Text style={{ color: '#FFFFFF' }}>{retryingMedia ? 'Retrying…' : 'Retry media'}</Text></TouchableOpacity></View> : null}
          {statusPaused && viewing ? <View pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', backgroundColor: '#090711AA', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 22 }}><Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Automatic progression paused</Text></View> : null}
          {viewing ? <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, flexDirection: 'row' }}>
            <TouchableOpacity onPress={() => { if (statusHoldTriggeredRef.current) { statusHoldTriggeredRef.current = false; return; } const adjacent = getAdjacentStoryStatus(statuses, viewing.id, -1); if (adjacent) openStatus(adjacent); }} onLongPress={() => { statusHoldTriggeredRef.current = true; setStatusPaused(true); }} delayLongPress={350} onPressIn={() => { statusHoldTriggeredRef.current = false; statusPauseBeforeTouchRef.current = statusPaused; setStatusPaused(true); }} onPressOut={() => setStatusPaused(statusHoldTriggeredRef.current ? true : statusPauseBeforeTouchRef.current)} accessibilityRole="button" accessibilityLabel="Previous status" style={{ flex: 1 }} />
            <TouchableOpacity onPress={() => { if (statusHoldTriggeredRef.current) { statusHoldTriggeredRef.current = false; return; } const adjacent = getAdjacentStoryStatus(statuses, viewing.id, 1); if (adjacent) openStatus(adjacent); }} onLongPress={() => { statusHoldTriggeredRef.current = true; setStatusPaused(true); }} delayLongPress={350} onPressIn={() => { statusHoldTriggeredRef.current = false; statusPauseBeforeTouchRef.current = statusPaused; setStatusPaused(true); }} onPressOut={() => setStatusPaused(statusHoldTriggeredRef.current ? true : statusPauseBeforeTouchRef.current)} accessibilityRole="button" accessibilityLabel="Next status" style={{ flex: 1 }} />
          </View> : null}
        </View>
        {viewing ? <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
          {viewing?.text ? <View style={{ marginBottom: spacing.sm, gap: spacing.xs }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
              {['English', 'Hausa', 'Yoruba', 'Igbo', 'French', 'Arabic', 'Spanish', 'Portuguese', 'Swahili', 'Chinese'].map((language) => <TouchableOpacity key={language} onPress={() => { setTranslationLanguage(language); setTranslatedStatus(null); }} accessibilityRole="radio" accessibilityLabel={`Translate Status into ${language}`} accessibilityState={{ selected: translationLanguage === language }} style={{ minHeight: 38, paddingHorizontal: spacing.sm, borderRadius: 16, borderWidth: 1, borderColor: translationLanguage === language ? '#BCA6FF' : '#FFFFFF35', backgroundColor: translationLanguage === language ? '#8C69D633' : '#FFFFFF0D', justifyContent: 'center' }}>
                <Text style={{ color: translationLanguage === language ? '#FFFFFF' : '#C4BDD0', fontSize: 11, fontWeight: '600' }}>{language}</Text>
              </TouchableOpacity>)}
            </ScrollView>
            <TouchableOpacity onPress={requestStatusTranslation} disabled={translatingStatusId === viewing.id} accessibilityRole="button" accessibilityLabel={translatingStatusId === viewing.id ? 'Translating Status text' : `Translate Status text into ${translationLanguage}`} accessibilityState={{ disabled: translatingStatusId === viewing.id, busy: translatingStatusId === viewing.id }} style={{ minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderColor: '#FFFFFF35', borderRadius: 18, paddingHorizontal: spacing.md }}>
              <Ionicons name="language-outline" size={17} color="#D7C8FF" />
              <Text style={{ color: '#D7C8FF', fontSize: 12, fontWeight: '600' }}>{translatingStatusId === viewing.id ? 'Translating…' : translatedStatus?.statusId === viewing.id ? 'Translate again' : `Translate to ${translationLanguage}`}</Text>
            </TouchableOpacity>
          </View> : null}
          {viewing && !viewing.is_own ? <View accessibilityLabel="Status reactions" style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 7, marginBottom: spacing.sm }}>{STATUS_REACTIONS.map((emoji) => { const mine = reactions[viewing.id]?.mine === emoji; const count = reactions[viewing.id]?.counts?.[emoji] || 0; const busy = reactingStatusIds.includes(viewing.id); return <TouchableOpacity key={emoji} disabled={busy} accessibilityRole="button" accessibilityState={{ selected: mine, disabled: busy }} accessibilityLabel={`React ${emoji}${count ? `, ${count} reactions` : ''}${mine ? ', selected' : ''}`} onPress={() => toggleStatusReaction(viewing.id, emoji, mine)} style={{ minWidth: 42, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: 18, borderWidth: 1, borderColor: mine ? '#BCA6FF' : '#FFFFFF35', backgroundColor: mine ? '#8C69D633' : '#FFFFFF0D', opacity: busy ? 0.5 : 1 }}><Text style={{ color: '#FFFFFF', fontSize: 16 }}>{emoji}{count ? ` ${count}` : ''}</Text></TouchableOpacity>; })}</View> : null}
          {viewing && !viewing.is_own ? <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, backgroundColor: '#FFFFFF12', borderWidth: 1, borderColor: '#FFFFFF30', borderRadius: 24, paddingLeft: 15, paddingRight: 6, paddingVertical: 5 }}>
            <TextInput value={replyText} onChangeText={(v) => setReplyText(v.slice(0, 1000))} placeholder="Reply privately…" placeholderTextColor="#C4BDD0" accessibilityLabel="Private status reply" multiline style={{ flex: 1, color: '#FFFFFF', minHeight: 42, maxHeight: 88, paddingTop: 10, minWidth: 0 }} />
            <TouchableOpacity onPress={submitReply} disabled={sendingReply || !replyText.trim()} accessibilityRole="button" accessibilityLabel="Send status reply" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: '#9B7BFF', borderRadius: 24, opacity: sendingReply || !replyText.trim() ? 0.45 : 1 }}><Ionicons name="send" size={18} color="#FFFFFF" /></TouchableOpacity>
          </View> : null}
          {viewing?.is_own ? <View style={{ alignItems: 'center', paddingVertical: spacing.sm }}><Text style={{ color: '#E8E0F7', fontSize: 12 }}>Your status · {viewing.view_count || 0} views</Text></View> : null}
          {STATUS_VERIFIED_PUBLISHER_ENABLED && viewing?.is_own && viewing?.audience === 'public' ? <TouchableOpacity onPress={openCommunityShare} accessibilityRole="button" accessibilityLabel="Share public Status to a channel" style={{ minHeight: 44, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF35', backgroundColor: '#FFFFFF0D', marginBottom: spacing.xs }}>
            <Ionicons name="megaphone-outline" size={17} color="#D7C8FF" />
            <Text style={{ color: '#D7C8FF', fontSize: 12, fontWeight: '700' }}>Share to channel</Text>
          </TouchableOpacity> : null}
          {STATUS_COLLABORATION_ENABLED && viewing?.is_own ? <TouchableOpacity onPress={() => openCollaborationManager(viewing)} accessibilityRole="button" accessibilityLabel="Manage Status co-authors" style={{ minHeight: 44, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF35', backgroundColor: '#FFFFFF0D', marginBottom: spacing.xs }}>
            <Ionicons name="people-outline" size={17} color="#D7C8FF" />
            <Text style={{ color: '#D7C8FF', fontSize: 12, fontWeight: '700' }}>Manage co-authors</Text>
          </TouchableOpacity> : null}
          {STATUS_COLLABORATION_ENABLED && viewing?.can_collaborate_edit_text ? <TouchableOpacity onPress={openCollaborativeTextEditor} accessibilityRole="button" accessibilityLabel="Edit collaborative Status caption" style={{ minHeight: 44, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF35', backgroundColor: '#FFFFFF0D', marginBottom: spacing.xs }}>
            <Ionicons name="create-outline" size={17} color="#D7C8FF" />
            <Text style={{ color: '#D7C8FF', fontSize: 12, fontWeight: '700' }}>Edit caption</Text>
          </TouchableOpacity> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm }}>
            <Text style={{ color: '#BDB5CC', fontSize: 11 }}>{reduceMotionEnabled && statusPaused ? 'Reduced motion is enabled · playback is paused' : 'Tap sides to navigate · Hold to pause'}</Text>
            <TouchableOpacity onPress={() => setStatusPaused((paused) => !paused)} accessibilityRole="button" accessibilityLabel={statusPaused ? 'Resume automatic status progression' : 'Pause automatic status progression'} style={{ minHeight: 40, paddingHorizontal: 12, justifyContent: 'center' }}><Text style={{ color: '#D7C8FF', fontSize: 12, fontWeight: '600' }}>{statusPaused ? 'Resume' : 'Pause'}</Text></TouchableOpacity>
          </View>
          {viewing?.is_own && (replies.length || repliesHasMore) ? <ScrollView style={{ maxHeight: 150, marginTop: spacing.sm }}><Text style={{ color: '#FFFFFF', fontWeight: '600', marginBottom: 6 }}>Private replies · {replies.length}{repliesHasMore ? '+' : ''}</Text>{repliesHasMore ? <TouchableOpacity onPress={loadOlderReplies} disabled={loadingOlderReplies} accessibilityRole="button" accessibilityLabel="Load older private status replies" style={{ minHeight: 48, justifyContent: 'center' }}><Text style={{ color: '#D7C8FF' }}>{loadingOlderReplies ? 'Loading older replies…' : 'Load older replies'}</Text></TouchableOpacity> : null}{replies.map((reply) => <View key={reply.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#FFFFFF22' }}><Text style={{ color: '#FFFFFF' }}>{reply.body}</Text><Text style={{ color: '#BDB5CC', fontSize: 11, marginTop: 3 }}>{statusUserNames[reply.sender_id] || String(reply.sender_id).slice(0, 8)} · {new Date(reply.created_at).toLocaleString()}</Text></View>)}</ScrollView> : null}
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs }}>
            <TouchableOpacity onPress={() => changeStatusDuration(viewing.media_kind === 'image' ? 'image' : viewing.media_kind === 'video' ? 'video' : 'text', -STATUS_DURATION_STEP_MS)} disabled={getStatusDurationMs(viewing, statusDurations) <= 5000} accessibilityRole="button" accessibilityLabel="Decrease this Status display duration by five seconds" style={{ minWidth: 38, minHeight: 38, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="remove-circle-outline" size={19} color="#D7C8FF" /></TouchableOpacity>
            <Text style={{ color: '#BDB5CC', fontSize: 11 }}>{Math.round(getStatusDurationMs(viewing, statusDurations) / 1000)}s display</Text>
            <TouchableOpacity onPress={() => changeStatusDuration(viewing.media_kind === 'image' ? 'image' : viewing.media_kind === 'video' ? 'video' : 'text', STATUS_DURATION_STEP_MS)} disabled={getStatusDurationMs(viewing, statusDurations) >= 60000} accessibilityRole="button" accessibilityLabel="Increase this Status display duration by five seconds" style={{ minWidth: 38, minHeight: 38, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add-circle-outline" size={19} color="#D7C8FF" /></TouchableOpacity>
          </View>
        </View> : null}
      </View>
    </Modal>
    <Modal visible={STATUS_VERIFIED_PUBLISHER_ENABLED && communityShareModalOpen} transparent animationType="slide" onRequestClose={() => setCommunityShareModalOpen(false)}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
        <View style={{ maxHeight: '78%', backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Share to your channel</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Only active public Status updates can be shared. Channel members still respect Status privacy and expiry.</Text>
            </View>
            <TouchableOpacity onPress={() => setCommunityShareModalOpen(false)} accessibilityRole="button" accessibilityLabel="Close channel sharing" style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={22} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <TextInput value={communityShareCaption} onChangeText={setCommunityShareCaption} maxLength={1000} placeholder="Add a channel caption (optional)" placeholderTextColor={colors.textSecondary} accessibilityLabel="Channel share caption" style={{ minHeight: 48, color: colors.textPrimary, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md || 12, paddingHorizontal: spacing.md, marginBottom: spacing.sm }} />
          {communityShareLoading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.md }} /> : null}
          {communityShareError ? <Text style={[typography.caption, { color: colors.danger || '#D44B5B', marginBottom: spacing.sm }]}>{communityShareError}</Text> : null}
          <ScrollView style={{ maxHeight: 300 }}>
            {communityShareChannels.map((channel) => <TouchableOpacity key={channel.id} onPress={() => confirmCommunityShare(channel)} disabled={Boolean(communityShareBusyId)} accessibilityRole="button" accessibilityLabel={`Share Status to ${channel.title}`} style={{ minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: communityShareBusyId && communityShareBusyId !== channel.id ? 0.5 : 1 }}>
              <Ionicons name="people-circle-outline" size={24} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>{channel.title}</Text>
                <Text style={[typography.caption, { color: colors.textSecondary }]}>{channel.is_private ? 'Private channel' : 'Public channel'}</Text>
              </View>
              {communityShareBusyId === channel.id ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="arrow-forward-circle" size={22} color={colors.primary} />}
            </TouchableOpacity>)}
          </ScrollView>
        </View>
      </View>
    </Modal>
    <Modal visible={STATUS_COLLABORATION_ENABLED && collaborationModalOpen} transparent animationType="slide" onRequestClose={() => setCollaborationModalOpen(false)}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
        <View style={{ maxHeight: '88%', backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Status co-authors</Text>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 2 }]}>You keep control of the audience and publishing.</Text>
            </View>
            <TouchableOpacity onPress={() => setCollaborationModalOpen(false)} accessibilityRole="button" accessibilityLabel="Close Status co-authors" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={23} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          {collaborationError ? <Text accessibilityRole="alert" style={[typography.caption, { color: colors.danger || '#D94A5A', marginBottom: spacing.sm }]}>{collaborationError}</Text> : null}
          <Text style={[typography.bodyStrong, { color: colors.textPrimary, marginBottom: spacing.xs }]}>Invite a contact</Text>
          {collaborationBusy && !collaborationContacts.length ? <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.md }} /> : null}
          <ScrollView style={{ maxHeight: 190 }} keyboardShouldPersistTaps="handled">
            {collaborationContacts.map((contact) => <TouchableOpacity key={contact.id} onPress={() => setCollaborationContactId(contact.id)} accessibilityLabel={contact.name || 'ZannyChat user'} accessibilityRole="radio" accessibilityState={{ selected: collaborationContactId === contact.id }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: spacing.xs }}>
              <Ionicons name={collaborationContactId === contact.id ? 'radio-button-on' : 'radio-button-off'} size={19} color={collaborationContactId === contact.id ? colors.primary : colors.textSecondary} />
              <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>{contact.name || 'ZannyChat user'}</Text>
            </TouchableOpacity>)}
            {!collaborationBusy && !collaborationContacts.length ? <Text style={[typography.caption, { color: colors.textSecondary, paddingVertical: spacing.md }]}>No contacts are available to invite yet.</Text> : null}
          </ScrollView>
          <TouchableOpacity onPress={() => setCollaborationCanEditText((value) => !value)} accessibilityLabel="Allow caption editing" accessibilityRole="switch" accessibilityState={{ checked: collaborationCanEditText }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Ionicons name={collaborationCanEditText ? 'checkbox' : 'square-outline'} size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Allow caption editing</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Collaborators cannot change the audience or publish on your behalf.</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity onPress={inviteSelectedCollaborator} disabled={collaborationBusy || !collaborationContactId} accessibilityLabel="Send collaboration invitation" accessibilityRole="button" accessibilityState={{ disabled: collaborationBusy || !collaborationContactId, busy: collaborationBusy }} style={{ minHeight: 48, borderRadius: radii.md || 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, opacity: collaborationBusy || !collaborationContactId ? 0.45 : 1, marginBottom: spacing.md }}>
            {collaborationBusy ? <ActivityIndicator color={colors.onPrimary || '#FFFFFF'} /> : <Text style={[typography.bodyStrong, { color: colors.onPrimary || '#FFFFFF' }]}>Send invitation</Text>}
          </TouchableOpacity>
          <Text style={[typography.bodyStrong, { color: colors.textPrimary, marginBottom: spacing.xs }]}>Current collaborators</Text>
          <ScrollView style={{ maxHeight: 190 }}>
            {managedCollaborationInvites.map((invite) => {
              const contact = collaborationContacts.find((item) => item.id === invite.collaboratorId);
              const name = contact?.name || statusUserNames[invite.collaboratorId] || 'ZannyChat user';
              return <View key={invite.inviteId} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: spacing.xs }}>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.body, { color: colors.textPrimary }]}>{name}</Text>
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>{invite.state === 'accepted' ? 'Accepted' : 'Invitation pending'} · {invite.canEditText ? 'Can edit caption' : 'View only'}</Text>
                </View>
                <TouchableOpacity onPress={() => revokeCollaborationInvite(invite)} disabled={collaborationBusy} accessibilityRole="button" accessibilityLabel={'Revoke access for ' + name} style={{ minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.sm, opacity: collaborationBusy ? 0.5 : 1 }}>
                  <Text style={[typography.caption, { color: colors.danger || '#D94A5A', fontWeight: '700' }]}>Revoke</Text>
                </TouchableOpacity>
              </View>;
            })}
            {!managedCollaborationInvites.length ? <Text style={[typography.caption, { color: colors.textSecondary, paddingVertical: spacing.md }]}>No collaborators have been invited to this Status.</Text> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
    <Modal visible={STATUS_COLLABORATION_ENABLED && collaborationEditOpen} transparent animationType="slide" onRequestClose={() => setCollaborationEditOpen(false)}>
      <View style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1 }]}>Edit Status caption</Text>
            <TouchableOpacity onPress={() => setCollaborationEditOpen(false)} accessibilityRole="button" accessibilityLabel="Close caption editor" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={23} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <TextInput value={collaborationEditText} onChangeText={(value) => setCollaborationEditText(value.slice(0, STATUS_TEXT_LIMIT))} multiline maxLength={STATUS_TEXT_LIMIT} accessibilityLabel="Collaborative Status caption" placeholder="Edit the Status caption" placeholderTextColor={colors.textSecondary} style={[typography.body, { color: colors.textPrimary, minHeight: 120, maxHeight: 220, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md || 12, padding: spacing.md, textAlignVertical: 'top' }]} />
          <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'right', marginTop: spacing.xs }]}>{collaborationEditText.length}/{STATUS_TEXT_LIMIT}</Text>
          <TouchableOpacity onPress={saveCollaborativeText} disabled={collaborationSavingText || !collaborationEditText.trim()} accessibilityLabel="Save collaborative caption" accessibilityRole="button" accessibilityState={{ disabled: collaborationSavingText || !collaborationEditText.trim(), busy: collaborationSavingText }} style={{ minHeight: 48, marginTop: spacing.md, borderRadius: radii.md || 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: collaborationSavingText || !collaborationEditText.trim() ? 0.45 : 1 }}>
            {collaborationSavingText ? <ActivityIndicator color={colors.onPrimary || '#FFFFFF'} /> : <Text style={[typography.bodyStrong, { color: colors.onPrimary || '#FFFFFF' }]}>Save caption</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}
