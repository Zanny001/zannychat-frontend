import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./StatusUpdatesScreen.js', import.meta.url), 'utf8');
const service = fs.readFileSync(new URL('../services/statusUpdates.js', import.meta.url), 'utf8');
const appConfig = fs.readFileSync(new URL('../../app.json', import.meta.url), 'utf8');
const api = fs.readFileSync(new URL('../services/api.js', import.meta.url), 'utf8');

test('Stories screen presents contact story rings and a privacy-safe contact discovery shelf', () => {
  assert.ok(screen.includes('friendStatusGroups'));
  assert.ok(screen.includes('firstUnseenStatus(group.statuses, seenStatusIds, item)'));
  assert.ok(screen.includes('discoverStatuses'));
  assert.ok(screen.includes('Fresh moments shared by your contacts'));
});

test('Stories camera action requests native or browser camera permission', () => {
  assert.ok(screen.includes('ImagePicker.requestCameraPermissionsAsync()'));
  assert.ok(screen.includes('ImagePicker.launchCameraAsync'));
  assert.ok(screen.includes('navigator.mediaDevices?.getUserMedia'));
  assert.ok(screen.includes('canvas.toBlob'));
  assert.equal(screen.includes('Camera capture is available in the ZannyChat mobile app.'), false);
});

test('Status publishing keeps the server-timed RPC and existing media publishing paths', () => {
  assert.ok(service.includes("supabase.rpc('create_status_update'"));
  assert.ok(screen.includes('publishTextStatus'));
  assert.ok(screen.includes('publishPhotoStatus'));
  assert.ok(screen.includes('publishVideoStatus'));
});


test('Status video picker exports H.264 720p and upload supports MP4 plus QuickTime MOV', () => {
  assert.ok(screen.includes('videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720'));
  assert.ok(service.includes("'video/quicktime'"));
  assert.ok(service.includes("'video/mp4'"));
  assert.ok(service.includes('video.${extension}'));
  assert.ok(service.includes('Choose an MP4 or MOV video.'));
});

test('Status photo publishing supports native HEIC/HEIF and GIF picker formats', () => {
  for (const mime of ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']) {
    assert.ok(service.includes(`'${mime}'`));
  }
  assert.ok(service.includes('Choose a JPG, PNG, WebP, GIF, HEIC, or HEIF photo.'));
  assert.ok(service.includes("'image/heic': 'heic'"));
  assert.ok(service.includes("'image/heif': 'heif'"));
});

test('Expo metadata points at the current production backend hostname', () => {
  assert.ok(appConfig.includes('https://zannychat-backend-1.onrender.com'));
  assert.equal(appConfig.includes('https://zannychat-backend.onrender.com'), false);
});

test('Status view receipts use conflict-ignore upsert so repeated opens stay idempotent without duplicate-key errors', () => {
  assert.ok(service.includes(".from('status_views').upsert("));
  assert.ok(service.includes("{ onConflict: 'status_id,viewer_id', ignoreDuplicates: true }"));
  assert.equal(service.includes(".from('status_views').insert("), false);
});

test('My status ring prioritizes the signed-in profile photo over the latest story media', () => {
  assert.ok(screen.includes("import { getCurrentUser, reportUser, listChannels, shareStatusToChannel } from '../services/api';"));
  assert.ok(screen.includes('getCurrentUser()'));
  assert.ok(screen.includes('setMyProfile(profile)'));
  const start = screen.indexOf('accessibilityLabel="Open or create your status"');
  const end = screen.indexOf('</TouchableOpacity>', start);
  const ownStatus = screen.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(ownStatus.indexOf('myProfile?.avatarUrl') >= 0);
  assert.ok(ownStatus.indexOf('myProfile?.avatarUrl') < ownStatus.indexOf('ownStatusGroup?.latest?.media_url'));
});


test('account changes clear Status reactions, replies, privacy selections and active overlays', () => {
  assert.ok(screen.includes('setReactingStatusIds([])'));
  assert.ok(screen.includes('reactionLocksRef.current.clear()'));
  assert.ok(screen.includes('setRepliesHasMore(false)'));
  assert.ok(screen.includes('setReplyCursor(null)'));
  assert.ok(screen.includes('setReplyText(\'\')'));
  assert.ok(screen.includes('setSendingReply(false)'));
  assert.ok(screen.includes('replyPageLockRef.current = false'));
  assert.ok(screen.includes('setPrivacyContacts([])'));
  assert.ok(screen.includes('setPrivacyModalOpen(false)'));
  assert.ok(screen.includes('setPrivacyBusy(false)'));
  assert.ok(screen.includes('setPrivacyLoadError(\'\')'));
  assert.ok(screen.includes('setPrivacySearch(\'\')'));
  assert.ok(screen.includes("setPrivacyMode('exclude')"));
  assert.ok(screen.includes('setSelectedAudienceIds([])'));
  assert.ok(screen.includes('setStatusPaused(false)'));
  assert.ok(screen.includes('setPublicDiscoveryEnabled(false)'));
  assert.ok(screen.includes('setPublicStatuses([])'));
  assert.ok(screen.includes('setPublicFeedCursor(null)'));
  assert.ok(screen.includes('setPublicFeedHasMore(false)'));
  assert.ok(screen.includes('publicDiscoveryRequestRef.current += 1'));
  assert.ok(screen.includes('publicDiscoveryAccountRef.current += 1'));
  assert.ok(screen.includes('requestId !== publicDiscoveryRequestRef.current'));
  assert.ok(screen.includes('if (accountGeneration === publicDiscoveryAccountRef.current) setPublicDiscoveryBusy(false)'));
  assert.ok(screen.includes("setPublicFeedError('')"));
  assert.ok(screen.includes('setMediaLoadError(false)'));
  assert.ok(screen.includes('requestedStoryOpenRef.current = null'));
  assert.ok(screen.includes("if (!userId) {\n      setLoading(false);"));
});


test('status media removal and privacy row actions meet the 48-point mobile target', () => {
  assert.ok(screen.includes('accessibilityLabel="Remove selected status media" accessibilityState={{ disabled: !statusComposerReady }} style={{ minHeight: 48'));
  assert.ok(screen.includes('Unmute statuses from ${statusUserNames[entry.muted_user_id] || \'this account\'}`} style={{ minHeight: 48'));
  assert.ok(screen.includes('Allow ${statusUserNames[entry.excluded_user_id] || \'this contact\'} to view your status`} style={{ minHeight: 48'));
});

test('stories can be searched locally by contact name or story text', () => {
  assert.ok(screen.includes("const [statusSearch, setStatusSearch] = useState('')"));
  assert.ok(screen.includes('const matchesStatusGroup = (group) =>'));
  assert.ok(screen.includes('statusUserNames[ownerId]'));
  assert.ok(screen.includes("group.statuses.map((item) => item.text || '')"));
  assert.ok(screen.includes('Search stories by person or text'));
  assert.ok(screen.includes('Clear story search'));
  assert.ok(screen.includes('No matching stories yet.'));
});

test('story search resets when the authenticated account changes', () => {
  assert.ok(screen.includes("setStatusSearch('')"));
  assert.ok(screen.includes('setStatuses([])'));
});

test('Stories discovery filters contacts by unseen, photo, video and text updates', () => {
  assert.ok(screen.includes("const [statusFilter, setStatusFilter] = useState('all')"));
  assert.ok(screen.includes('const matchesStatusFilter = (group) =>'));
  assert.ok(screen.includes("statusFilter === 'unseen'"));
  assert.ok(screen.includes("statusFilter === 'photos'"));
  assert.ok(screen.includes("statusFilter === 'videos'"));
  assert.ok(screen.includes("statusFilter === 'text'"));
  assert.ok(screen.includes("['all', 'All'], ['unseen', 'Unseen'], ['photos', 'Photos'], ['videos', 'Videos'], ['text', 'Text']"));
  assert.ok(screen.includes('data={visibleFriendStatusGroups}'));
  assert.ok(screen.includes('data={visibleGroupedStatuses}'));
});

test('Stories discovery filters expose selected semantics and comfortable touch targets', () => {
  assert.ok(screen.includes('accessibilityState={{ selected }}'));
  assert.ok(screen.includes("accessibilityLabel={'Show ' + label.toLowerCase() + ' stories'}"));
  assert.ok(screen.includes('minHeight: 48, justifyContent: \'center\''));
  assert.ok(screen.includes('No stories match these filters.'));
});

test('Stories discovery resets its content filter when the authenticated account changes', () => {
  assert.ok(screen.includes("setStatusFilter('all')"));
});


test('Crown Aurora story viewer exposes segmented sequence progress and accessible navigation controls', () => {
  assert.ok(screen.includes('accessibilityRole="progressbar" accessibilityLabel="Status display progress"'));
  assert.ok(screen.includes('getAdjacentStoryStatus(statuses, viewing.id, -1)'));
  assert.ok(screen.includes('getAdjacentStoryStatus(statuses, viewing.id, 1)'));
  assert.ok(screen.includes('accessibilityLabel="Previous status"'));
  assert.ok(screen.includes('accessibilityLabel="Next status"'));
  assert.ok(screen.includes('Tap sides to navigate · Hold to pause'));
  assert.ok(screen.includes('const statusHoldTriggeredRef = useRef(false)'));
  assert.ok(screen.includes('delayLongPress={350}'));
  assert.ok(screen.includes('statusHoldTriggeredRef.current = true'));
  assert.ok(screen.includes('if (statusHoldTriggeredRef.current)'));
  assert.equal((screen.match(/onPressOut=\{\(\) => setStatusPaused\(statusHoldTriggeredRef\.current \? true : statusPauseBeforeTouchRef\.current\)\}/g) || []).length, 2);

});

test('Crown Aurora story viewer preserves media recovery, private reply and pause alternatives', () => {
  assert.ok(screen.includes('accessibilityLabel="Retry loading status media"'));
  assert.ok(screen.includes('accessibilityLabel="Save status media to device"'));
  assert.ok(screen.includes('accessibilityLabel="Send status reply"'));
  assert.ok(screen.includes('accessibilityLabel={statusPaused ? \'Resume automatic status progression\' : \'Pause automatic status progression\'}'));
  assert.ok(screen.includes('accessibilityLabel="Load older private status replies"'));
  assert.ok(screen.includes('accessibilityLabel="Decrease this Status display duration by five seconds"'));
  assert.ok(screen.includes('accessibilityLabel="Increase this Status display duration by five seconds"'));
});


test('Immersive viewer exposes the existing confirmed mute flow for another account', () => {
  assert.ok(screen.includes('onPress={() => muteOwner(viewing)}'));
  assert.ok(screen.includes('accessibilityLabel="Mute this account’s statuses"'));
  assert.ok(screen.includes('function muteOwner') || screen.includes('const muteOwner'));
  assert.ok(screen.includes("muteStatusUser(item.user_id)"));
});

test('Immersive viewer can file a confirmed status report through the authenticated safety API', () => {
  assert.ok(screen.includes('import { getCurrentUser, reportUser, listChannels, shareStatusToChannel } from \'../services/api\';'));
  assert.ok(screen.includes('onPress={() => reportStatus(viewing)}'));
  assert.ok(screen.includes('accessibilityLabel="Report this status"'));
  assert.ok(screen.includes('Your report will be sent to ZannyChat for review.'));
  assert.ok(screen.includes('await reportUser({ statusId: item.id })'));
  assert.ok(api.includes('statusId = null'));
  assert.ok(api.includes('JSON.stringify({ reportedUserId, messageId, statusId, reason })'));
});

test('Viewer touch navigation restores prior pause state for taps and keeps long-hold playback paused', () => {
  assert.ok(screen.includes('const statusPauseBeforeTouchRef = useRef(false)'));
  assert.ok(screen.includes('const statusHoldTriggeredRef = useRef(false)'));
  assert.ok(screen.includes('statusPauseBeforeTouchRef.current = statusPaused; setStatusPaused(true)'));
  assert.ok(screen.includes('onLongPress={() => { statusHoldTriggeredRef.current = true; setStatusPaused(true); }}'));
  assert.ok(screen.includes('onPressOut={() => setStatusPaused(statusHoldTriggeredRef.current ? true : statusPauseBeforeTouchRef.current)}'));
  assert.equal((screen.match(/onPressOut={() => setStatusPaused\\(false\\)}/g) || []).length, 0);
});
test('Late own-status reply requests cannot overwrite the currently opened story', () => {
  assert.ok(screen.includes('const statusOpenRequestRef = useRef(0)'));
  assert.ok(screen.includes('const openRequestId = ++statusOpenRequestRef.current'));
  assert.ok(screen.includes('if (openRequestId !== statusOpenRequestRef.current) return;'));
  assert.ok(screen.includes('if (openRequestId === statusOpenRequestRef.current) setStatusUserNames'));
  assert.ok(screen.includes('statusOpenRequestRef.current += 1; setViewing(null)'));
  assert.ok(screen.includes('statusOpenRequestRef.current += 1;\n    statusRefreshRequestRef.current += 1;'));
});

test('custom audience circles are owner-scoped, editable and expanded into selected-contact publishing', () => {
  assert.ok(screen.includes('Manage custom circles'));
  assert.ok(screen.includes('Create audience circle'));
  assert.ok(screen.includes('Edit members in'));
  assert.ok(screen.includes('Save custom audience circle members'));
  assert.ok(screen.includes('Delete audience circle?'));
  assert.ok(screen.includes('selectedCircleIds'));
  assert.ok(screen.includes('resolveStatusPublishAudience(audience, selectedAudienceIds, latestContacts, latestExclusions, publishCircleIds)'));
  assert.ok(service.includes("supabase.from('status_audience_circles')"));
  assert.ok(service.includes("supabase.from('status_audience_circle_members')"));
  assert.ok(service.includes("supabase.rpc('replace_status_audience_circle_members'"));
  assert.ok(service.includes("audience === 'selected_contacts' && selectedIds.length === 0"));
  assert.ok(screen.includes('setStatusCircles([])'));
  assert.ok(screen.includes('setSelectedCircleIds([])'));
});

test('Status composer supports scheduled publishing and private queue management', () => {
  assert.ok(screen.includes('Schedule for later'));
  assert.ok(screen.includes('Scheduled status date and time'));
  assert.ok(screen.includes('Schedule status'));
  assert.ok(screen.includes('openScheduledStatusManager'));
  assert.ok(screen.includes('Cancel scheduled status?'));
  assert.ok(screen.includes('Private until the scheduled time.'));
  assert.ok(screen.includes('await scheduleStatus({'));
  assert.ok(screen.includes('scheduledFor: scheduleDate.toISOString()'));
});

test('Status privacy transparency centre explains visibility, privacy precedence and screenshot limits', () => {
  assert.ok(screen.includes('Status privacy centre'));
  assert.ok(screen.includes('Who can view a status?'));
  assert.ok(screen.includes('Blocks and exclusions take precedence'));
  assert.ok(screen.includes('private bucket'));
  assert.ok(screen.includes('cannot guarantee screenshot prevention'));
  assert.ok(screen.includes('Manage excluded Status contacts'));
  assert.ok(screen.includes('Manage private Status audience circles'));
  assert.ok(screen.includes('Muting changes what appears in your feed'));
  assert.ok(screen.includes('openPrivacyCentre'));
  assert.ok(screen.includes('setPrivacyCentreOpen(false)'));
});

test('Status Archive and private Highlights manager exposes safe preservation and curation controls', () => {
  assert.ok(screen.includes('Archive &amp; Highlights'));
  assert.ok(screen.includes('Archive expired statuses now'));
  assert.ok(screen.includes('Create private Highlight'));
  assert.ok(screen.includes('Highlights are private to your account'));
  assert.ok(screen.includes('EXPO_PUBLIC_STATUS_ARCHIVE_ENABLED'));
  assert.ok(screen.includes('EXPO_PUBLIC_STATUS_SCHEDULING_ENABLED'));
  assert.ok(screen.includes('deleteStatusArchive(item.archive_id)'));
  assert.ok(screen.includes('createStatusHighlight(title, archiveSelectedIds)'));
});

test('archived Statuses and Highlight items open accessible media previews with renewed signed links', () => {
  assert.ok(screen.includes('Preview archived'));
  assert.ok(screen.includes('Preview Highlight'));
  assert.ok(screen.includes('Back to archive and Highlights'));
  assert.ok(screen.includes('<StatusVideo uri={archivePreview.media_url}'));
  assert.ok(screen.includes('Save archived Status media to device'));
  assert.ok(screen.includes('if (refreshed) setArchivePreview(refreshed)'));
});

test('Status translation is opt-in, provider-disclosed and keeps the original text visible', () => {
  assert.ok(screen.includes('Translate this Status?'));
  assert.ok(screen.includes('ZannyChat’s AI translation provider'));
  assert.ok(screen.includes('Your original text will remain visible'));
  assert.ok(screen.includes('{String(translationLanguage).toUpperCase()} TRANSLATION'));
  assert.ok(!screen.includes('>ENGLISH TRANSLATION</Text>'));
  assert.ok(screen.includes('Translate Status text into ${translationLanguage}'));
  for (const language of ['English', 'Hausa', 'Yoruba', 'Igbo', 'French', 'Arabic', 'Spanish', 'Portuguese', 'Swahili', 'Chinese']) assert.ok(screen.includes(language));
  assert.ok(screen.includes('requestId === statusOpenRequestRef.current'));
});

test('AI Studio caption suggestions are optional, provider-disclosed and never auto-published', () => {
  assert.ok(screen.includes('Use AI Studio?'));
  assert.ok(screen.includes('Your caption text will be sent to ZannyChat’s AI provider'));
  assert.ok(screen.includes('It is not published automatically'));
  assert.ok(screen.includes('Polish caption with AI Studio'));
  assert.ok(screen.includes('Use this caption'));
  assert.ok(screen.includes("backendFetch('/ai/status-caption'") === false);
  assert.ok(screen.includes('suggestStatusCaptions(sourceText, captionTone)'));
});

test('privacy transparency centre explains the saved audience and expiry for the viewed own Status', () => {
  assert.ok(screen.includes('Explain who can see this Status'));
  assert.ok(screen.includes('THIS PUBLISHED STATUS'));
  assert.ok(screen.includes('The saved selected-contact recipient list'));
  assert.ok(screen.includes('The saved audience is checked by the server'));
  assert.ok(screen.includes('Editing a reusable circle now does not change this status'));
  assert.ok(screen.includes('setPrivacyStatus(null)'));
});

test('AI caption results cannot overwrite edits or a different signed-in account', () => {
  assert.ok(screen.includes('captionRequestRef.current += 1'));
  assert.ok(screen.includes('requestId === captionRequestRef.current'));
  assert.ok(screen.includes('setCaptionGenerating(false)'));
});

test('Status composer persists selected media locally per account and restores it safely', () => {
  assert.ok(screen.includes('persistStatusDraftMedia(FileSystem, draftUserId, asset, \'image\')'));
  assert.ok(screen.includes('persistStatusDraftMedia(FileSystem, draftUserId, asset, \'video\')'));
  assert.ok(screen.includes('FileSystem.getInfoAsync(draft.mediaUri)'));
  assert.ok(screen.includes('mediaRestored'));
  assert.ok(screen.includes('draftPersistent'));
  assert.ok(screen.includes('deleteStatusDraftMedia(FileSystem, myProfile?.id, persistedDraftMedia.uri)'));
  assert.ok(screen.includes('media is saved in a private, account-scoped device draft when supported'));
});

test('asynchronous media draft copies are discarded when the active account changes', () => {
  assert.ok(screen.includes('activeStatusDraftUserRef.current = myProfile?.id || null'));
  assert.ok(screen.includes('activeStatusDraftUserRef.current !== draftUserId'));
  assert.equal((screen.match(/if \(activeStatusDraftUserRef\.current !== draftUserId\)/g) || []).length, 6);
  assert.ok(screen.includes('if (previous) await deleteStatusDraftMedia(FileSystem, draftUserId, previous.uri);'));
  assert.ok(screen.includes('deleteStatusDraftMedia(FileSystem, draftUserId, saved.mediaUri)'));
});

test('saved Status drafts can be discarded with confirmation and local media cleanup', () => {
  assert.ok(screen.includes('Discard saved Status draft?'));
  assert.ok(screen.includes('Discard draft'));
  assert.ok(screen.includes('deleteStatusDraftMedia(FileSystem, userId, savedMedia.uri)'));
  assert.ok(screen.includes('clearStatusDraft(AsyncStorage, userId)'));
  assert.ok(screen.includes('Discard saved draft'));
});

test('draft save and discard callbacks cannot overwrite a newly active account', () => {
  assert.ok(screen.includes('if (activeStatusDraftUserRef.current === userId) setStatusDraftSaved'));
  assert.ok(screen.includes('if (activeStatusDraftUserRef.current !== userId) return'));
});

test('immersive Status viewer respects the operating-system reduced-motion preference', () => {
  assert.ok(screen.includes('AccessibilityInfo.isReduceMotionEnabled()'));
  assert.ok(screen.includes("AccessibilityInfo.addEventListener('reduceMotionChanged'"));
  assert.ok(screen.includes('setStatusPaused(Boolean(reduceMotionEnabled))'));
  assert.ok(screen.includes('Reduced motion is enabled · playback is paused'));
  assert.ok(screen.includes('subscription?.remove?.()'));
});

test('custom Status circles stay hidden and unloaded until their production schema is enabled', () => {
  assert.ok(screen.includes('EXPO_PUBLIC_STATUS_CIRCLES_ENABLED'));
  assert.ok(screen.includes("statusCirclesEnabled ? listStatusAudienceCircles()"));
  assert.ok(screen.includes("{statusCirclesEnabled ? <TouchableOpacity"));
  assert.ok(screen.includes('if (!statusCirclesEnabled)'));
});

test('new Status report and AI caption endpoints remain hidden until backend rollout flags are enabled', () => {
  assert.ok(screen.includes('EXPO_PUBLIC_STATUS_REPORTS_ENABLED'));
  assert.ok(screen.includes('EXPO_PUBLIC_STATUS_CAPTION_AI_ENABLED'));
  assert.ok(screen.includes("!viewing.is_own && (statusReportsEnabled || viewing.audience === 'public')"));
  assert.ok(screen.includes("if (!statusReportsEnabled && item?.audience !== 'public') return"));
  assert.ok(screen.includes("if (!statusReportsEnabled && item?.audience !== 'public') return"));
  assert.ok(screen.includes('statusCaptionAiEnabled ? <View'));
  assert.ok(screen.includes('if (!statusCaptionAiEnabled) return'));
});

test('Public Status discovery is explicit opt-in and each public post remains a separate audience choice', () => {
  assert.ok(screen.includes('getStatusDiscoverySettings'));
  assert.ok(screen.includes('setStatusDiscoveryEnabled'));
  assert.ok(screen.includes('listPublicStatusFeed'));
  assert.ok(screen.includes('Public discovery'));
  assert.ok(screen.includes('EXPO_PUBLIC_STATUS_PUBLIC_DISCOVERY_ENABLED'));
  assert.ok(screen.includes("process.env.EXPO_PUBLIC_STATUS_REPORTS_ENABLED === 'true'"));
  assert.ok(screen.includes('STATUS_PUBLIC_DISCOVERY_ENABLED ? ('));
  assert.ok(screen.includes('Public: discoverable by signed-in ZannyChat accounts only'));
  assert.ok(screen.includes('Disable public discovery'));
  assert.ok(screen.includes('Manage public Status discovery privacy'));
  assert.ok(screen.includes('privacyCentreOpen'));
  assert.ok(screen.includes('Nothing is published publicly until you choose Public for a specific update.'));
  assert.ok(screen.includes("value: 'public', label: 'Public'"));
  assert.ok(screen.includes("audience === 'public' ? <Text"));
  assert.ok(screen.includes('setAudience(\'contacts\')'));
  assert.ok(screen.includes('loadPublicDiscovery();'));
  assert.ok(screen.includes('accessibilityLabel="Retry public Status discovery"'));
  assert.ok(screen.includes('openStatus(item)'));
  assert.ok(screen.includes('loadMorePublicStatuses'));
  assert.ok(screen.includes('publicFeedHasMore'));
  assert.ok(screen.includes('accessibilityLabel="Load more public Status updates"'));
  assert.ok(service.includes('nextCursor: response?.nextCursor || null'));
});

test('Public Status discovery client uses authenticated backend endpoints and normalizes feed rows for the viewer', () => {
  assert.ok(service.includes("backendFetch('/status/discovery/settings')"));
  assert.ok(service.includes("method: 'PUT'"));
  assert.ok(service.includes("backendFetch(`/status/discovery/feed?"));
  assert.ok(service.includes("audience: 'public'"));
  assert.ok(service.includes('creator_name'));
  assert.ok(service.includes('media_url'));
});
