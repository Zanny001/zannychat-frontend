const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif',
  'video/mp4': 'mp4', 'video/quicktime': 'mov',
};

function normalizeExtension(asset, kind) {
  const mime = String(asset?.mimeType || '').toLowerCase();
  if (MIME_EXTENSIONS[mime]) return MIME_EXTENSIONS[mime];
  const name = String(asset?.fileName || asset?.uri || '').split(/[?#]/)[0];
  const extension = name.split('.').pop()?.toLowerCase();
  const allowed = kind === 'image'
    ? ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif']
    : ['mp4', 'mov'];
  if (allowed.includes(extension)) return extension === 'jpeg' ? 'jpg' : extension;
  return kind === 'image' ? 'jpg' : 'mp4';
}

function accountDraftDirectory(fileSystem, userId) {
  if (!fileSystem?.documentDirectory || !userId) return null;
  const root = fileSystem.documentDirectory.endsWith('/') ? fileSystem.documentDirectory : `${fileSystem.documentDirectory}/`;
  return `${root}status-drafts/${encodeURIComponent(String(userId))}/`;
}

export async function persistStatusDraftMedia(fileSystem, userId, asset, kind) {
  if (!['image', 'video'].includes(kind) || typeof asset?.uri !== 'string' || !asset.uri) return null;
  const directory = accountDraftDirectory(fileSystem, userId);
  if (!directory || typeof fileSystem.copyAsync !== 'function' || typeof fileSystem.makeDirectoryAsync !== 'function') return null;
  const extension = normalizeExtension(asset, kind);
  const filename = `${kind}-${Date.now()}.${extension}`;
  const uri = `${directory}${filename}`;
  try {
    const directoryInfo = typeof fileSystem.getInfoAsync === 'function' ? await fileSystem.getInfoAsync(directory) : null;
    if (!directoryInfo?.exists) await fileSystem.makeDirectoryAsync(directory, { intermediates: true });
    await fileSystem.copyAsync({ from: asset.uri, to: uri });
    if (typeof fileSystem.getInfoAsync === 'function') {
      const info = await fileSystem.getInfoAsync(uri);
      if (!info?.exists) return null;
    }
    return { mediaKind: kind, mediaUri: uri, mediaFileName: asset.fileName || filename, draftPersistent: true };
  } catch (error) {
    console.warn('[status-draft] selected media could not be copied into the account draft:', error?.message || error);
    return null;
  }
}

export async function deleteStatusDraftMedia(fileSystem, userId, mediaUri) {
  const directory = accountDraftDirectory(fileSystem, userId);
  if (!directory || typeof mediaUri !== 'string' || !mediaUri.startsWith(directory)
      || typeof fileSystem.deleteAsync !== 'function') return false;
  const filename = mediaUri.slice(directory.length);
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) return false;
  try {
    const info = typeof fileSystem.getInfoAsync === 'function' ? await fileSystem.getInfoAsync(mediaUri) : { exists: true };
    if (!info?.exists) return true;
    await fileSystem.deleteAsync(mediaUri, { idempotent: true });
    return true;
  } catch (error) {
    console.warn('[status-draft] local media cleanup will retry:', error?.message || error);
    return false;
  }
}

export async function clearStatusDraftMediaForUser(fileSystem, userId) {
  const directory = accountDraftDirectory(fileSystem, userId);
  if (!directory || typeof fileSystem.readDirectoryAsync !== 'function' || typeof fileSystem.deleteAsync !== 'function') return false;
  try {
    const info = typeof fileSystem.getInfoAsync === 'function' ? await fileSystem.getInfoAsync(directory) : { exists: true };
    if (!info?.exists) return true;
    const entries = await fileSystem.readDirectoryAsync(directory);
    let complete = true;
    for (const entry of entries || []) {
      if (typeof entry !== 'string' || !entry || entry.includes('/') || entry.includes('..')) {
        complete = false;
        continue;
      }
      const removed = await deleteStatusDraftMedia(fileSystem, userId, `${directory}${entry}`);
      if (!removed) complete = false;
    }
    if (!complete) return false;
    await fileSystem.deleteAsync(directory, { idempotent: true });
    return true;
  } catch (error) {
    console.warn('[status-draft] account media cleanup incomplete:', error?.message || error);
    return false;
  }
}
