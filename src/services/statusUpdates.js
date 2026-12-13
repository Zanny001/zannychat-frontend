import { supabase, SUPABASE_ENABLED } from './supabaseClient';
import { backendFetch, BACKEND_ENABLED } from './backendClient';
import { normalizeStatusText, statusExpiryFrom, STATUS_TEXT_LIMIT, normalizeStatusExpiryHours } from '../utils/statusRules';
import { filterVisibleStatusRows } from '../utils/statusVisibility';
import { normalizeStatusAudience } from '../utils/statusAudience';
import { assertStatusPrivacyDataAvailable } from '../utils/statusPrivacyData';
import { getSafeExpiredStatusMediaPaths } from '../utils/statusMediaCleanup';
import { isSafeStatusMediaPath } from '../utils/statusMediaPath';
export { normalizeStatusText, statusExpiryFrom, STATUS_TEXT_LIMIT, normalizeStatusExpiryHours };

// Each focused Updates screen owns a distinct Realtime channel. Reusing a
// fixed topic while a previous channel is still leaving can expose a joined
// channel to a later listener registration during rapid focus transitions.
let statusRealtimeSubscriptionId = 0;

export function subscribeToStatusChanges(onChange) {
  if (!SUPABASE_ENABLED || !supabase || typeof onChange !== 'function') return () => {};

  const topic = `status-updates-live-feed:${++statusRealtimeSubscriptionId}`;
  const channel = supabase.channel(topic);

  // Realtime event handlers must be attached before subscribe() joins the
  // channel. Keep these operations separate to make the lifecycle explicit.
  channel.on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'status_updates' },
    () => onChange(),
  );
  channel.subscribe();

  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    Promise.resolve(supabase.removeChannel(channel)).catch(() => {});
  };
}

export async function suggestStatusCaptions(text, tone = 'natural') {
  if (!BACKEND_ENABLED) throw new Error('AI caption polish requires an authenticated backend connection.');
  if (typeof text !== 'string' || !text.trim() || text.length > 1200) {
    throw new Error('Caption text must contain 1–1,200 characters.');
  }
  const response = await backendFetch('/ai/status-caption', {
    method: 'POST',
    body: JSON.stringify({ text, tone }),
  });
  const suggestions = Array.isArray(response?.suggestions)
    ? response.suggestions.filter((value) => typeof value === 'string' && value.trim()).slice(0, 3)
    : [];
  if (!suggestions.length) throw new Error('The AI Studio did not return usable caption suggestions.');
  return suggestions;
}

export async function translateStatusText(text, targetLanguage = 'English') {
  if (!BACKEND_ENABLED) throw new Error('Status translation requires an authenticated backend connection.');
  if (typeof text !== 'string' || !text.trim() || text.length > 4000) {
    throw new Error('Status text must contain 1–4,000 characters to translate.');
  }
  const response = await backendFetch('/ai/translate', {
    method: 'POST',
    body: JSON.stringify({ text, targetLanguage }),
  });
  if (typeof response?.translated !== 'string' || !response.translated.trim()) {
    throw new Error('The translation service did not return translated text.');
  }
  return response.translated.trim();
}

export async function archiveExpiredStatuses() {
  if (!BACKEND_ENABLED) throw new Error('Status archive requires an authenticated backend connection.');
  return backendFetch('/status/archive/expired', { method: 'POST', body: JSON.stringify({}) });
}

export async function listStatusArchives() {
  if (!BACKEND_ENABLED) throw new Error('Status archive requires an authenticated backend connection.');
  const response = await backendFetch('/status/archive');
  return response?.archives || [];
}

export async function deleteStatusArchive(archiveId) {
  if (!BACKEND_ENABLED || !archiveId) throw new Error('Choose a valid archive item.');
  await backendFetch(`/status/archive/${archiveId}`, { method: 'DELETE' });
  return true;
}

export async function listStatusHighlights() {
  if (!BACKEND_ENABLED) throw new Error('Highlights require an authenticated backend connection.');
  const response = await backendFetch('/status/archive/highlights');
  return response?.highlights || [];
}

export async function createStatusHighlight(title, archiveIds) {
  if (!BACKEND_ENABLED) throw new Error('Highlights require an authenticated backend connection.');
  const response = await backendFetch('/status/archive/highlights', {
    method: 'POST',
    body: JSON.stringify({ title, archiveIds }),
  });
  return response?.highlight_id || null;
}

export async function deleteStatusHighlight(highlightId) {
  if (!BACKEND_ENABLED || !highlightId) throw new Error('Choose a valid Highlight.');
  await backendFetch(`/status/archive/highlights/${highlightId}`, { method: 'DELETE' });
  return true;
}

async function cleanupExpiredOwnStatuses(userId) {
  // Bounded batches avoid a long startup pause while gradually clearing large backlogs.
  // Remove media before deleting rows: if storage cleanup fails, keep the expired row
  // so a later visit can retry rather than permanently orphaning its media object.
  if (String(process.env.EXPO_PUBLIC_STATUS_ARCHIVE_ENABLED || '').trim().toLowerCase() === 'true') {
    try {
      const result = await archiveExpiredStatuses();
      if (Number(result?.failed || 0) > 0 || result?.more) {
        console.warn('[status] Some expired statuses remain unarchived; preserving their source rows for retry.');
        return;
      }
    } catch (error) {
      console.warn('[status] Archive unavailable; preserving expired source rows:', error?.message || error);
      return;
    }
  }
  const now = new Date().toISOString();
  const maxBatchesPerVisit = 10;
  for (let batch = 0; batch < maxBatchesPerVisit; batch += 1) {
    const { data: expired, error: expiredError } = await supabase.from('status_updates')
      .select('id,user_id,media_path').eq('user_id', userId).lte('expires_at', now).order('expires_at', { ascending: true }).limit(100);
    if (expiredError) {
      console.warn('Expired status lookup failed');
      return;
    }
    if (!expired?.length) return;
    // Only remove paths matching this owner's status ID and known media naming rules.
    // Malformed legacy metadata must never become an arbitrary storage deletion target.
    const paths = getSafeExpiredStatusMediaPaths(expired, userId);
    if (paths.length) {
      const { error: storageError } = await supabase.storage.from('status-media').remove(paths);
      if (storageError) {
        console.warn('Expired status media cleanup failed; rows retained for retry');
        return;
      }
    }
    const { error: deleteError } = await supabase.from('status_updates').delete()
      .eq('user_id', userId).in('id', expired.map((row) => row.id));
    if (deleteError) {
      console.warn('Expired status row cleanup failed; cleanup will retry on a later visit');
      return;
    }
    if (expired.length < 100) return;
  }
}

export async function listActiveStatuses() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth } = await supabase.auth.getUser();
  if (auth?.user?.id) {
    try { await cleanupExpiredOwnStatuses(auth.user.id); }
    catch { console.warn('Expired status cleanup could not complete'); }
  }
  const { data, error } = await supabase.from('status_updates').select('id,user_id,text,audience,media_kind,media_path,created_at,expires_at').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false });
  if (error) throw error;
  const userId = auth?.user?.id;
  let selectedStatusIds = [];
  if (userId) {
    const { data: recipientRows, error: recipientError } = await supabase.from('status_audience_recipients').select('status_id').eq('recipient_id', userId);
    assertStatusPrivacyDataAvailable({ recipientError });
    selectedStatusIds = (recipientRows || []).map((row) => row.status_id);
  }
  let mutedOwners = new Set();
  if (userId) {
    const { data: mutedRows, error: mutedError } = await supabase.from('muted_status_users').select('muted_user_id').eq('user_id', userId);
    assertStatusPrivacyDataAvailable({ mutedError });
    mutedOwners = new Set((mutedRows || []).map((row) => row.muted_user_id));
  }
  let excludedOwners = new Set();
  if (userId) {
    const { data: excludedRows, error: excludedError } = await supabase.from('status_excluded_users').select('owner_id').eq('excluded_user_id', userId);
    assertStatusPrivacyDataAvailable({ excludedError });
    excludedOwners = new Set((excludedRows || []).map((row) => row.owner_id));
  }
  // Defense in depth: never render another user's private-only status even if a query/RLS policy is misconfigured.
  // Supabase RLS must still enforce this rule server-side; this filter is not a security boundary.
  const rows = filterVisibleStatusRows(data || [], userId, [...mutedOwners], [...excludedOwners], selectedStatusIds);
  const collaborationPermissions = new Map();
  const collaborationEnabled = process.env.EXPO_PUBLIC_STATUS_COLLABORATION_ENABLED === 'true';
  if (userId && collaborationEnabled) {
    try {
      const { data: permissionRows, error: permissionError } = await supabase.rpc('list_my_status_collaboration_permissions');
      if (!permissionError) {
        for (const permission of permissionRows || []) {
          collaborationPermissions.set(permission.status_id, {
            canEditText: permission.can_edit_text === true,
            ownerId: permission.owner_id || null,
          });
        }
      } else if (!['PGRST202', '42883'].includes(permissionError.code)) {
        console.warn('Status collaboration permissions could not be loaded');
      }
    } catch (_) {
      // A missing collaboration migration must not break the ordinary Status feed.
    }
  }
  const ownedIds = rows.filter((row) => row.user_id === userId).map((row) => row.id);
  const counts = new Map();
  // Aggregate receipts in PostgreSQL instead of downloading every viewer row.
  // Chunk IDs to keep RPC payloads bounded and avoid PostgREST row-cap undercounts.
  for (let offset = 0; offset < ownedIds.length; offset += 200) {
    const statusIds = ownedIds.slice(offset, offset + 200);
    const { data: viewCounts, error: viewCountsError } = await supabase.rpc('get_own_status_view_counts', { p_status_ids: statusIds });
    if (viewCountsError) {
      throw new Error('Could not load status view counts. Please refresh and try again.');
    }
    for (const item of viewCounts || []) {
      const count = Number(item.view_count);
      counts.set(item.status_id, Number.isSafeInteger(count) && count >= 0 ? count : 0);
    }
  }
  return Promise.all(rows.map(async (row) => {
    const isOwn = row.user_id === userId;
    const collaboration = collaborationPermissions.get(row.id);
    const base = {
      ...row,
      is_own: isOwn,
      view_count: isOwn ? (counts.get(row.id) || 0) : undefined,
      can_collaborate_edit_text: collaboration?.canEditText === true,
      collaboration_owner_id: collaboration?.ownerId || null,
    };
    if (!['image', 'video'].includes(row.media_kind) || !row.media_path) return base;
    // Never mint a signed URL for a path that does not belong to this exact status row.
    if (!isSafeStatusMediaPath(row)) return { ...base, media_url: null };
    const { data: signed, error: signError } = await supabase.storage.from('status-media').createSignedUrl(row.media_path, 300);
    return { ...base, media_url: signError ? null : signed?.signedUrl || null };
  }));
}


export async function refreshStatusMediaUrl(statusId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  if (!statusId) throw new Error('Choose a valid status.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to view status updates.');
  // Read through RLS first: the server must confirm this viewer can still access the active status.
  const { data: row, error: rowError } = await supabase.from('status_updates')
    .select('id,user_id,media_kind,media_path,expires_at')
    .eq('id', statusId).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (rowError) throw rowError;
  if (!row || !isSafeStatusMediaPath(row)) {
    throw new Error('This status media is no longer available. Refresh the status feed and try again.');
  }
  const { data: signed, error: signError } = await supabase.storage.from('status-media').createSignedUrl(row.media_path, 300);
  if (signError || !signed?.signedUrl) throw new Error('Could not refresh this status media. Check your connection and try again.');
  return signed.signedUrl;
}

export async function recordStatusView(statusId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  if (!statusId) throw new Error('Choose a valid status.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to view status updates.');
  const { error } = await supabase.from('status_views').upsert(
    { status_id: statusId, viewer_id: auth.user.id },
    { onConflict: 'status_id,viewer_id', ignoreDuplicates: true },
  );
  if (error) throw error;
}

function normalizeAudience(audience, selectedContactIds = [], selectedCircleIds = []) {
  return normalizeStatusAudience(audience, selectedContactIds, selectedCircleIds);
}

async function saveStatusAudienceRecipients(statusId, selectedContactIds, ownerId) {
  if (!selectedContactIds.length) return;
  const rows = selectedContactIds.map((recipient_id) => ({ status_id: statusId, owner_id: ownerId, recipient_id }));
  const { error } = await supabase.from('status_audience_recipients').insert(rows);
  if (error) {
    await supabase.from('status_updates').delete().eq('id', statusId).eq('user_id', ownerId);
    throw new Error('Could not save the selected audience. The status was not published. Please try again.');
  }
}

async function resolveStatusAudienceCircleMembers(circleIds, ownerId) {
  const ids = [...new Set((Array.isArray(circleIds) ? circleIds : []).filter(Boolean))];
  if (!ids.length) return [];
  const { data, error } = await supabase.from('status_audience_circle_members')
    .select('member_id')
    .eq('owner_id', ownerId)
    .in('circle_id', ids);
  if (error) throw new Error('Could not load your selected audience circles. Please try again.');
  return [...new Set((data || []).map((row) => row.member_id).filter((id) => id && id !== ownerId))];
}

async function createStatusRecord(text, audience, mediaKind, expiryHours) {
  const { data, error } = await supabase.rpc('create_status_update', {
    p_text: text || null, p_audience: audience, p_media_kind: mediaKind || null,
    p_expiry_hours: normalizeStatusExpiryHours(expiryHours),
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.id) throw new Error('The status could not be created. Please try again.');
  return row;
}

async function readPickedStatusBlob(asset) {
  if (asset?.file && typeof asset.file.arrayBuffer === 'function') return asset.file;
  if (!asset?.uri) throw new Error('Choose a media file first.');
  const response = await fetch(asset.uri);
  if (!response.ok) throw new Error('Could not read the selected media file.');
  return response.blob();
}

function getScheduledStatusMediaMetadata(asset, blob, mediaKind) {
  const assetName = String(asset?.fileName || asset?.name || asset?.uri || '').toLowerCase();
  const mimeCandidates = [blob?.type, asset?.mimeType].map((value) => String(value || '').toLowerCase());
  if (mediaKind === 'image') {
    const supported = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
    const mime = mimeCandidates.find((value) => supported.includes(value))
      || (assetName.endsWith('.heic') ? 'image/heic'
        : assetName.endsWith('.heif') ? 'image/heif'
          : assetName.endsWith('.gif') ? 'image/gif'
            : assetName.endsWith('.png') ? 'image/png'
              : assetName.endsWith('.webp') ? 'image/webp'
                : assetName.endsWith('.jpg') || assetName.endsWith('.jpeg') ? 'image/jpeg' : '');
    if (!mime) throw new Error('Choose a JPG, PNG, WebP, GIF, HEIC, or HEIF photo.');
    return { mime, extension: ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif' })[mime] };
  }
  if (mediaKind === 'video') {
    const mime = mimeCandidates.find((value) => value === 'video/mp4' || value === 'video/quicktime')
      || (assetName.endsWith('.mov') ? 'video/quicktime' : assetName.endsWith('.mp4') ? 'video/mp4' : '');
    if (!mime) throw new Error('Choose an MP4 or MOV video.');
    return { mime, extension: mime === 'video/quicktime' ? 'mov' : 'mp4' };
  }
  throw new Error('Unsupported scheduled Status media type.');
}

export async function listScheduledStatuses() {
  if (!BACKEND_ENABLED) throw new Error('Status scheduling is not available on this connection.');
  const response = await backendFetch('/status/scheduled');
  return response?.scheduledStatuses || [];
}

export async function cancelScheduledStatus(statusId) {
  if (!BACKEND_ENABLED) throw new Error('Status scheduling is not available on this connection.');
  if (!statusId) throw new Error('Choose a valid scheduled status.');
  await backendFetch(`/status/scheduled/${statusId}`, { method: 'DELETE' });
  return true;
}

export async function scheduleStatus({
  text = '',
  audience = 'contacts',
  selectedContactIds = [],
  selectedCircleIds = [],
  expiryHours = 24,
  scheduledFor,
  mediaKind = null,
  asset = null,
} = {}) {
  if (!SUPABASE_ENABLED || !supabase || !BACKEND_ENABLED) {
    throw new Error('Scheduled Statuses require an authenticated backend connection.');
  }
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to schedule a status.');

  if (audience === 'public') throw new Error('Public Status cannot be scheduled yet. Publish it now or choose a private audience.');
  const baseSelectedIds = normalizeAudience(audience, selectedContactIds, selectedCircleIds);
  const circleMemberIds = audience === 'selected_contacts'
    ? await resolveStatusAudienceCircleMembers(selectedCircleIds, auth.user.id) : [];
  const selectedIds = [...new Set([...baseSelectedIds, ...circleMemberIds])];
  if (audience === 'selected_contacts' && selectedIds.length === 0) {
    throw new Error('Choose at least one contact or a circle with eligible members for this status.');
  }

  const caption = String(text || '').trim().slice(0, STATUS_TEXT_LIMIT);
  let blob = null;
  let media = null;
  if (mediaKind) {
    if (!asset?.uri && !asset?.file) throw new Error('Choose media before scheduling this status.');
    blob = await readPickedStatusBlob(asset);
    const maxBytes = mediaKind === 'image' ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    if (!blob || blob.size < 1 || blob.size > maxBytes) {
      throw new Error(mediaKind === 'image' ? 'Photo must be 10 MiB or smaller.' : 'Video must be 50 MiB or smaller.');
    }
    media = getScheduledStatusMediaMetadata(asset, blob, mediaKind);
  } else if (!caption) {
    throw new Error('Add text or media before scheduling this status.');
  }

  const created = await backendFetch('/status/scheduled', {
    method: 'POST',
    body: JSON.stringify({
      text: caption,
      audience,
      mediaKind,
      fileExtension: media?.extension || null,
      expiryHours,
      scheduledFor,
      recipientIds: selectedIds,
    }),
  });
  const scheduled = created?.scheduledStatus;
  if (!scheduled?.status_id) throw new Error('The scheduled status could not be created.');

  if (media && blob) {
    try {
      const bytes = await blob.arrayBuffer();
      const { error: uploadError } = await supabase.storage.from('status-media')
        .upload(scheduled.media_path, bytes, { contentType: media.mime, upsert: false });
      if (uploadError) throw uploadError;
      await backendFetch(`/status/scheduled/${scheduled.status_id}/confirm`, { method: 'POST', body: JSON.stringify({}) });
    } catch (error) {
      try { await cancelScheduledStatus(scheduled.status_id); } catch (_) { /* The unready queue row remains private and cannot be published. */ }
      throw error;
    }
  }
  return { ...scheduled, status_text: caption || null, media_kind: mediaKind, scheduled_for: scheduledFor, target_audience: audience, expiry_hours: expiryHours, state: 'pending', ready: true };
}

export async function publishTextStatus(text, audience = 'contacts', selectedContactIds = [], expiryHours = 24, selectedCircleIds = []) {
  const normalized = normalizeStatusText(text);
  if (!normalized) throw new Error('Write a status before publishing.');
  if (normalized.length > STATUS_TEXT_LIMIT) throw new Error(`Status must be ${STATUS_TEXT_LIMIT} characters or fewer.`);
  const baseSelectedIds = normalizeAudience(audience, selectedContactIds, selectedCircleIds);
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to publish a status.');
  const circleMemberIds = audience === 'selected_contacts'
    ? await resolveStatusAudienceCircleMembers(selectedCircleIds, auth.user.id) : [];
  const selectedIds = [...new Set([...baseSelectedIds, ...circleMemberIds])];
  if (audience === 'selected_contacts' && selectedIds.length === 0) throw new Error('Choose at least one contact or a circle with eligible members for this status.');
  const row = await createStatusRecord(normalized, audience, null, expiryHours);
  await saveStatusAudienceRecipients(row.id, selectedIds, auth.user.id);
  return { ...row, is_own: true };
}

export async function publishPhotoStatus(asset, caption = '', audience = 'contacts', selectedContactIds = [], expiryHours = 24, selectedCircleIds = []) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  if (!asset?.uri && !asset?.file) throw new Error('Choose a photo first.');
  const baseSelectedIds = normalizeAudience(audience, selectedContactIds, selectedCircleIds);
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to publish a status.');
  const circleMemberIds = audience === 'selected_contacts'
    ? await resolveStatusAudienceCircleMembers(selectedCircleIds, auth.user.id) : [];
  const selectedIds = [...new Set([...baseSelectedIds, ...circleMemberIds])];
  if (audience === 'selected_contacts' && selectedIds.length === 0) throw new Error('Choose at least one contact or a circle with eligible members for this status.');
  const blob = await readPickedStatusBlob(asset);
  if (!blob || blob.size < 1 || blob.size > 10 * 1024 * 1024) throw new Error('Photo must be 10 MiB or smaller.');
  const supportedImageMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
  const assetName = String(asset.fileName || asset.name || asset.uri || '').toLowerCase();
  const mimeCandidates = [blob.type, asset.mimeType].map((value) => String(value || '').toLowerCase());
  const mime = mimeCandidates.find((value) => supportedImageMimes.includes(value))
    || (assetName.endsWith('.heic') ? 'image/heic'
      : assetName.endsWith('.heif') ? 'image/heif'
        : assetName.endsWith('.gif') ? 'image/gif'
          : assetName.endsWith('.png') ? 'image/png'
            : assetName.endsWith('.webp') ? 'image/webp'
              : assetName.endsWith('.jpg') || assetName.endsWith('.jpeg') ? 'image/jpeg' : '');
  if (!mime) throw new Error('Choose a JPG, PNG, WebP, GIF, HEIC, or HEIF photo.');
  const captionText = String(caption || '').trim().slice(0, STATUS_TEXT_LIMIT);
  const row = await createStatusRecord(captionText, audience, 'image', expiryHours);
  await saveStatusAudienceRecipients(row.id, selectedIds, auth.user.id);
  const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif' })[mime];
  const path = `${auth.user.id}/${row.id}/photo.${ext}`;
  const { error: updateError } = await supabase.from('status_updates').update({ media_path: path }).eq('id', row.id).eq('user_id', auth.user.id);
  if (updateError) { await supabase.from('status_updates').delete().eq('id', row.id); throw updateError; }
  const bytes = await blob.arrayBuffer();
  const { error: uploadError } = await supabase.storage.from('status-media').upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) { await supabase.from('status_updates').delete().eq('id', row.id); throw uploadError; }
  const { data: signed, error: signError } = await supabase.storage.from('status-media').createSignedUrl(path, 300);
  if (signError) { await supabase.storage.from('status-media').remove([path]); await supabase.from('status_updates').delete().eq('id', row.id); throw signError; }
  return { ...row, is_own: true, text: captionText || null, media_path: path, media_url: signed.signedUrl };
}

export async function publishVideoStatus(asset, caption = '', audience = 'contacts', selectedContactIds = [], expiryHours = 24, selectedCircleIds = []) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  if (!asset?.uri && !asset?.file) throw new Error('Choose a video first.');
  const baseSelectedIds = normalizeAudience(audience, selectedContactIds, selectedCircleIds);
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to publish a status.');
  const circleMemberIds = audience === 'selected_contacts'
    ? await resolveStatusAudienceCircleMembers(selectedCircleIds, auth.user.id) : [];
  const selectedIds = [...new Set([...baseSelectedIds, ...circleMemberIds])];
  if (audience === 'selected_contacts' && selectedIds.length === 0) throw new Error('Choose at least one contact or a circle with eligible members for this status.');
  const blob = await readPickedStatusBlob(asset);
  if (!blob || blob.size < 1 || blob.size > 50 * 1024 * 1024) throw new Error('Video must be 50 MiB or smaller.');
  const assetName = String(asset.fileName || asset.name || asset.uri || '').toLowerCase();
  const mimeCandidates = [blob.type, asset.mimeType].map((value) => String(value || '').toLowerCase());
  const mime = mimeCandidates.find((value) => value === 'video/mp4' || value === 'video/quicktime')
    || (assetName.endsWith('.mov') ? 'video/quicktime' : assetName.endsWith('.mp4') ? 'video/mp4' : '');
  const extension = mime === 'video/quicktime' ? 'mov' : mime === 'video/mp4' ? 'mp4' : null;
  if (!extension) throw new Error('Choose an MP4 or MOV video. Other video formats are not supported yet.');
  const captionText = String(caption || '').trim().slice(0, STATUS_TEXT_LIMIT);
  const row = await createStatusRecord(captionText, audience, 'video', expiryHours);
  await saveStatusAudienceRecipients(row.id, selectedIds, auth.user.id);
  const path = `${auth.user.id}/${row.id}/video.${extension}`;
  const { error: updateError } = await supabase.from('status_updates').update({ media_path: path }).eq('id', row.id).eq('user_id', auth.user.id);
  if (updateError) { await supabase.from('status_updates').delete().eq('id', row.id); throw updateError; }
  const bytes = await blob.arrayBuffer();
  const { error: uploadError } = await supabase.storage.from('status-media').upload(path, bytes, { contentType: mime, upsert: false });
  if (uploadError) { await supabase.from('status_updates').delete().eq('id', row.id); throw uploadError; }
  const { data: signed, error: signError } = await supabase.storage.from('status-media').createSignedUrl(path, 300);
  if (signError) { await supabase.storage.from('status-media').remove([path]); await supabase.from('status_updates').delete().eq('id', row.id); throw signError; }
  return { ...row, is_own: true, text: captionText || null, media_path: path, media_url: signed.signedUrl };
}

export async function deleteStatus(statusId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to delete a status.');
  const { data: row, error: readError } = await supabase.from('status_updates')
    .select('id,user_id,media_kind,media_path').eq('id', statusId).eq('user_id', auth.user.id).maybeSingle();
  if (readError) throw readError;
  if (!row) throw new Error('This status is unavailable or you do not have permission to delete it.');
  const safeMediaPath = isSafeStatusMediaPath(row) ? row.media_path : null;
  // For a validated object, clean storage first. If storage rejects the removal,
  // retain the row so the user can retry instead of silently orphaning media.
  // Invalid legacy paths are never used as deletion targets.
  if (safeMediaPath) {
    const { error: mediaError } = await supabase.storage.from('status-media').remove([safeMediaPath]);
    if (mediaError) throw new Error('Could not remove this status media. The status was kept so you can retry.');
  }
  const { error } = await supabase.from('status_updates').delete().eq('id', statusId).eq('user_id', auth.user.id);
  if (error) throw error;
}

export const STATUS_REACTIONS = ['❤️', '😂', '😮', '😢', '👏', '🔥'];

export async function listStatusReactions(statusIds) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const ids = [...new Set((statusIds || []).filter(Boolean))];
  if (!ids.length) return {};
  const { data: auth } = await supabase.auth.getUser();
  const viewerId = auth?.user?.id;
  const { data, error } = await supabase.from('status_reactions').select('status_id,viewer_id,reaction').in('status_id', ids);
  if (error) throw error;
  const result = {};
  for (const row of data || []) {
    const item = result[row.status_id] || { counts: {}, mine: null };
    item.counts[row.reaction] = (item.counts[row.reaction] || 0) + 1;
    if (row.viewer_id === viewerId) item.mine = row.reaction;
    result[row.status_id] = item;
  }
  return result;
}

export async function reactToStatus(statusId, reaction) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  if (!statusId || !STATUS_REACTIONS.includes(reaction)) throw new Error('Choose a valid status reaction.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to react to a status.');
  const { error } = await supabase.from('status_reactions').upsert({ status_id: statusId, viewer_id: auth.user.id, reaction, updated_at: new Date().toISOString() }, { onConflict: 'status_id,viewer_id' });
  if (error) throw error;
}

export async function removeStatusReaction(statusId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to remove a reaction.');
  const { error } = await supabase.from('status_reactions').delete().eq('status_id', statusId).eq('viewer_id', auth.user.id);
  if (error) throw error;
}


export async function listStatusReplies(statusId, { before = null, limit = 30 } = {}) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  if (!statusId) throw new Error('Choose a valid status.');
  const pageSize = Number.isSafeInteger(limit) ? Math.max(1, Math.min(limit, 50)) : 30;
  let query = supabase.from('status_replies').select('id,status_id,sender_id,body,created_at')
    .eq('status_id', statusId).order('created_at', { ascending: false }).limit(pageSize + 1);
  if (before) {
    const cursorDate = new Date(before);
    if (Number.isNaN(cursorDate.getTime())) throw new Error('Invalid status reply pagination cursor.');
    query = query.lt('created_at', cursorDate.toISOString());
  }
  const { data, error } = await query;
  if (error) throw error;
  const newestFirst = data || [];
  const hasMore = newestFirst.length > pageSize;
  const page = newestFirst.slice(0, pageSize).reverse();
  return { rows: page, hasMore, nextBefore: page[0]?.created_at || null };
}

export async function sendStatusReply(statusId, body) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const normalized = String(body || '').trim();
  if (!statusId || !normalized || normalized.length > 1000) throw new Error('Write a reply of 1–1000 characters.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to reply to a status.');
  const { data, error } = await supabase.from('status_replies').insert({ status_id: statusId, sender_id: auth.user.id, body: normalized }).select('id,status_id,sender_id,body,created_at').single();
  if (error) throw error;
  return data;
}


export async function listMutedStatusUsers() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage muted statuses.');
  const { data, error } = await supabase.from('muted_status_users').select('muted_user_id,created_at').eq('user_id', auth.user.id).order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function muteStatusUser(userId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to mute statuses.');
  if (!userId || userId === auth.user.id) throw new Error('Choose another account to mute.');
  const { error } = await supabase.from('muted_status_users').upsert({ user_id: auth.user.id, muted_user_id: userId }, { onConflict: 'user_id,muted_user_id' });
  if (error) throw error;
}

export async function unmuteStatusUser(userId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage muted statuses.');
  const { error } = await supabase.from('muted_status_users').delete().eq('user_id', auth.user.id).eq('muted_user_id', userId);
  if (error) throw error;
}



export async function listStatusContacts() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status privacy.');
  const { data: mine, error: mineError } = await supabase.from('conversation_participants').select('conversation_id').eq('user_id', auth.user.id);
  if (mineError) throw mineError;
  const conversationIds = [...new Set((mine || []).map((row) => row.conversation_id).filter(Boolean))];
  if (!conversationIds.length) return [];
  const { data: peers, error: peersError } = await supabase.from('conversation_participants').select('user_id').in('conversation_id', conversationIds).neq('user_id', auth.user.id);
  if (peersError) throw peersError;
  const ids = [...new Set((peers || []).map((row) => row.user_id).filter(Boolean))];
  if (!ids.length) return [];
  const { data: profiles, error: profilesError } = await supabase.from('profiles').select('id,name').in('id', ids).order('name');
  if (profilesError) throw profilesError;
  return (profiles || []).map((profile) => ({ id: profile.id, name: String(profile.name || 'ZannyChat user').trim() || 'ZannyChat user' }));
}

export async function listStatusAudienceCircles() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status audience circles.');
  const { data, error } = await supabase.from('status_audience_circles')
    .select('id,name,created_at,updated_at')
    .eq('owner_id', auth.user.id)
    .order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createStatusAudienceCircle(name) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status audience circles.');
  const normalizedName = String(name || '').trim();
  if (!normalizedName || normalizedName.length > 40) throw new Error('Circle names must be 1–40 characters.');
  const { data, error } = await supabase.from('status_audience_circles')
    .insert({ owner_id: auth.user.id, name: normalizedName })
    .select('id,name,created_at,updated_at')
    .single();
  if (error) throw error;
  return data;
}

export async function renameStatusAudienceCircle(circleId, name) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status audience circles.');
  const normalizedName = String(name || '').trim();
  if (!circleId || !normalizedName || normalizedName.length > 40) throw new Error('Choose a circle and a name of 1–40 characters.');
  const { data, error } = await supabase.from('status_audience_circles')
    .update({ name: normalizedName, updated_at: new Date().toISOString() })
    .eq('id', circleId)
    .eq('owner_id', auth.user.id)
    .select('id,name,created_at,updated_at')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('This audience circle is unavailable.');
  return data;
}

export async function deleteStatusAudienceCircle(circleId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status audience circles.');
  if (!circleId) throw new Error('Choose a valid audience circle.');
  const { error } = await supabase.from('status_audience_circles')
    .delete().eq('id', circleId).eq('owner_id', auth.user.id);
  if (error) throw error;
}

export async function listStatusAudienceCircleMembers(circleId) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status audience circles.');
  if (!circleId) throw new Error('Choose a valid audience circle.');
  const { data, error } = await supabase.from('status_audience_circle_members')
    .select('member_id,created_at')
    .eq('owner_id', auth.user.id)
    .eq('circle_id', circleId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function replaceStatusAudienceCircleMembers(circleId, memberIds = []) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status audience circles.');
  if (!circleId) throw new Error('Choose a valid audience circle.');
  const ids = [...new Set((Array.isArray(memberIds) ? memberIds : []).filter(Boolean))];
  if (ids.length > 100) throw new Error('A status audience circle can contain at most 100 members.');
  const { data, error } = await supabase.rpc('replace_status_audience_circle_members', {
    p_circle_id: circleId,
    p_member_ids: ids,
  });
  if (error) throw error;
  return Number(data || 0);
}

export async function listStatusExclusions() {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status privacy.');
  const { data, error } = await supabase.from('status_excluded_users').select('excluded_user_id,created_at').eq('owner_id', auth.user.id).order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function setStatusExcludedUser(userId, excluded) {
  if (!SUPABASE_ENABLED || !supabase) throw new Error('Status updates require a configured account connection.');
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user?.id) throw new Error('Sign in to manage status privacy.');
  if (!userId || userId === auth.user.id) throw new Error('Choose another account.');
  const query = supabase.from('status_excluded_users');
  const result = excluded
    ? await query.upsert({ owner_id: auth.user.id, excluded_user_id: userId }, { onConflict: 'owner_id,excluded_user_id' })
    : await query.delete().eq('owner_id', auth.user.id).eq('excluded_user_id', userId);
  if (result.error) throw result.error;
}

// Resolve only the profile fields needed to label status replies and mute preferences.
/**
 * Resolve status-owner identities through the privacy-aware profile RPCs.
 * Public avatar URLs are used only when the profile projection allows them;
 * restricted avatars are signed from the private bucket for this viewer.
 */
export async function resolveStatusUserProfiles(userIds, viewerId) {
  if (!SUPABASE_ENABLED || !supabase) return {};
  const ids = [...new Set((userIds || []).filter((id) => typeof id === 'string' && id && id !== viewerId))];
  if (!ids.length) return {};

  const profilesById = new Map();
  for (let offset = 0; offset < ids.length; offset += 500) {
    const batch = ids.slice(offset, offset + 500);
    const [{ data: profiles, error: profileError }, { data: avatarPaths, error: avatarError }] = await Promise.all([
      supabase.rpc('get_conversation_profile_directory', { p_user_ids: batch }),
      supabase.rpc('get_visible_profile_avatar_paths', { p_user_ids: batch }),
    ]);
    if (profileError) throw profileError;
    if (avatarError) throw avatarError;
    const pathsById = new Map((avatarPaths || []).map((row) => [row.user_id, row]));

    await Promise.all((profiles || []).map(async (profile) => {
      const path = pathsById.get(profile.id);
      let avatarUrl = path?.requires_private ? null : (profile.avatar_url || null);
      if (path?.can_view && path.avatar_path && (path.requires_private || !avatarUrl)) {
        try {
          const { data: signed, error: signError } = await supabase.storage
            .from('private-avatars')
            .createSignedUrl(path.avatar_path, 300);
          if (!signError) avatarUrl = signed?.signedUrl || avatarUrl;
        } catch (_) {
          // Keep the identity row; never fall back to an unverified public URL.
          if (path.requires_private) avatarUrl = null;
        }
      }
      profilesById.set(profile.id, {
        name: String(profile.name || 'ZannyChat user').trim() || 'ZannyChat user',
        avatarColor: profile.avatar_color || null,
        avatarUrl,
        online: Boolean(profile.online),
      });
    }));
  }
  return Object.fromEntries(profilesById);
}

export async function resolveStatusUserNames(userIds) {
  if (!SUPABASE_ENABLED || !supabase) return {};
  const ids = [...new Set((userIds || []).filter((id) => typeof id === 'string' && id))];
  if (!ids.length) return {};
  const { data, error } = await supabase.from('profiles').select('id,name').in('id', ids);
  if (error) throw error;
  return Object.fromEntries((data || []).map((profile) => [profile.id, String(profile.name || 'ZannyChat user').trim() || 'ZannyChat user']));
}

export async function getStatusDiscoverySettings() {
  if (!BACKEND_ENABLED) throw new Error('Public Status discovery requires an authenticated backend connection.');
  const response = await backendFetch('/status/discovery/settings');
  return { discoverable: response?.discoverable === true, updatedAt: response?.updatedAt || null };
}

export async function setStatusDiscoveryEnabled(discoverable) {
  if (!BACKEND_ENABLED) throw new Error('Public Status discovery requires an authenticated backend connection.');
  if (typeof discoverable !== 'boolean') throw new Error('Choose whether public Status discovery is enabled.');
  const response = await backendFetch('/status/discovery/settings', {
    method: 'PUT',
    body: JSON.stringify({ discoverable }),
  });
  return { discoverable: response?.discoverable === true, updatedAt: response?.updatedAt || null };
}

export async function listPublicStatusFeed(limit = 20, before = null) {
  if (!BACKEND_ENABLED) throw new Error('Public Status discovery requires an authenticated backend connection.');
  const params = new URLSearchParams({ limit: String(Math.max(1, Math.min(30, Number(limit) || 20))) });
  if (before) params.set('before', String(before));
  const response = await backendFetch(`/status/discovery/feed?${params.toString()}`);
  const rows = Array.isArray(response?.statuses) ? response.statuses : [];
  return {
    statuses: rows.map((row) => ({
      id: row.id,
      user_id: row.creator?.id,
      creator_name: row.creator?.name || 'ZannyChat creator',
      creator_avatar_url: row.creator?.avatarUrl || null,
      text: row.text || '',
      media_kind: row.mediaKind || null,
      media_url: row.mediaUrl || null,
      media_path: null,
      audience: 'public',
      created_at: row.createdAt,
      expires_at: row.expiresAt,
      is_own: false,
    })),
    nextCursor: response?.nextCursor || null,
  };
}


export async function listStatusCollaborationInvites() {
  if (!BACKEND_ENABLED) throw new Error('Status collaboration requires an authenticated backend connection.');
  const response = await backendFetch('/status/collaboration/invites');
  return Array.isArray(response?.invites) ? response.invites : [];
}

export async function createStatusCollaborationInvite(statusId, collaboratorId, canEditText = false) {
  if (!BACKEND_ENABLED) throw new Error('Status collaboration requires an authenticated backend connection.');
  if (!statusId || !collaboratorId || statusId === collaboratorId) {
    throw new Error('Choose a valid Status and a different collaborator.');
  }
  const response = await backendFetch(`/status/collaboration/${encodeURIComponent(statusId)}/invites`, {
    method: 'POST',
    body: JSON.stringify({ collaboratorId, canEditText: canEditText === true }),
  });
  if (!response?.invite) throw new Error('The collaboration invitation was not created.');
  return response.invite;
}

export async function respondStatusCollaborationInvite(inviteId, accept) {
  if (!BACKEND_ENABLED) throw new Error('Status collaboration requires an authenticated backend connection.');
  if (!inviteId || typeof accept !== 'boolean') throw new Error('Choose a valid collaboration decision.');
  const response = await backendFetch(`/status/collaboration/invites/${encodeURIComponent(inviteId)}/respond`, {
    method: 'PATCH',
    body: JSON.stringify({ accept }),
  });
  if (!response?.invite) throw new Error('The collaboration decision could not be saved.');
  return response.invite;
}

export async function revokeStatusCollaborationInvite(inviteId) {
  if (!BACKEND_ENABLED) throw new Error('Status collaboration requires an authenticated backend connection.');
  if (!inviteId) throw new Error('Choose a valid collaboration invitation.');
  const response = await backendFetch(`/status/collaboration/invites/${encodeURIComponent(inviteId)}`, {
    method: 'DELETE',
  });
  if (!response?.invite) throw new Error('The collaboration invitation could not be revoked.');
  return response.invite;
}

export async function updateCollaborativeStatusText(statusId, text) {
  if (!BACKEND_ENABLED) throw new Error('Status collaboration requires an authenticated backend connection.');
  if (!statusId) throw new Error('Choose a valid Status.');
  const normalized = normalizeStatusText(text);
  if (!normalized || normalized.length > STATUS_TEXT_LIMIT) {
    throw new Error(`Status text must contain 1–${STATUS_TEXT_LIMIT} characters.`);
  }
  const response = await backendFetch(`/status/collaboration/${encodeURIComponent(statusId)}/text`, {
    method: 'PATCH',
    body: JSON.stringify({ text: normalized }),
  });
  if (response?.updated !== true) throw new Error('The collaborative Status edit could not be saved.');
  return normalized;
}

export async function getMyCreatorVerificationApplications() {
  if (!BACKEND_ENABLED) throw new Error('Creator verification requires an authenticated backend connection.');
  const response = await backendFetch('/creator-verification/applications/me');
  return Array.isArray(response?.applications) ? response.applications : [];
}

export async function getMyCreatorVerificationBadge() {
  if (!BACKEND_ENABLED) throw new Error('Creator verification requires an authenticated backend connection.');
  return backendFetch('/creator-verification/badge/me');
}

export async function createCreatorVerificationApplication(application) {
  if (!BACKEND_ENABLED) throw new Error('Creator verification requires an authenticated backend connection.');
  return backendFetch('/creator-verification/applications', {
    method: 'POST',
    body: JSON.stringify(application || {}),
  });
}

export async function updateCreatorVerificationApplication(applicationId, application) {
  if (!BACKEND_ENABLED || !applicationId) throw new Error('Choose a valid verification draft.');
  return backendFetch(`/creator-verification/applications/${encodeURIComponent(applicationId)}`, {
    method: 'PATCH',
    body: JSON.stringify(application || {}),
  });
}

export async function getCreatorVerificationEvidenceUploadUrl(applicationId, file) {
  if (!BACKEND_ENABLED || !applicationId || !file) throw new Error('Choose an application and evidence file.');
  return backendFetch(`/creator-verification/applications/${encodeURIComponent(applicationId)}/evidence/upload-url`, {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.mimeType,
      byteSize: file.size,
      evidenceKind: file.evidenceKind,
    }),
  });
}

export async function confirmCreatorVerificationEvidence(applicationId, evidence) {
  if (!BACKEND_ENABLED || !applicationId || !evidence) throw new Error('Evidence confirmation is incomplete.');
  return backendFetch(`/creator-verification/applications/${encodeURIComponent(applicationId)}/evidence/confirm`, {
    method: 'POST',
    body: JSON.stringify(evidence),
  });
}

export async function submitCreatorVerificationApplication(applicationId) {
  if (!BACKEND_ENABLED || !applicationId) throw new Error('Choose a valid verification application.');
  return backendFetch(`/creator-verification/applications/${encodeURIComponent(applicationId)}/submit`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
