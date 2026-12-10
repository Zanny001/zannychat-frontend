import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_PREFIX = 'zannychat.supportReadState.v1.';

function storageKey(userId) {
  return KEY_PREFIX + encodeURIComponent(String(userId || ''));
}

export async function loadSupportReadState(userId) {
  if (!userId) return {};
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([caseId, value]) =>
      /^[0-9a-f-]{36}$/i.test(caseId) && typeof value === 'string' && Number.isFinite(Date.parse(value))
    ));
  } catch (_) {
    return {};
  }
}

export async function markSupportCaseRead(userId, caseId, readAt = new Date().toISOString()) {
  if (!userId || !/^[0-9a-f-]{36}$/i.test(String(caseId || '')) || !Number.isFinite(Date.parse(readAt))) {
    return loadSupportReadState(userId);
  }
  const current = await loadSupportReadState(userId);
  const next = { ...current, [caseId]: readAt };
  try {
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch (_) {
    // Keep the current screen's unread state accurate even if device storage is unavailable.
  }
  return next;
}

export function hasUnreadSupportActivity(supportCase, readState = {}) {
  const caseId = supportCase?.case_id;
  const lastActivity = Date.parse(supportCase?.last_activity_at || '');
  const lastRead = Date.parse(readState?.[caseId] || supportCase?.created_at || '');
  return Boolean(caseId && Number.isFinite(lastActivity) && Number.isFinite(lastRead) && lastActivity > lastRead);
}
