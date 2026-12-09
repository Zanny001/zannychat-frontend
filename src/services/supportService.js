import { backendFetch, BACKEND_ENABLED } from './backendClient';
import { uploadSupportAttachment, removeSupportAttachment } from './api';

export async function listSupportCases({ archived = false } = {}) {
  if (!BACKEND_ENABLED) throw new Error('Connect to ZannyChat to view your support requests.');
  const result = await backendFetch('/support/cases?archived=' + (archived ? 'true' : 'false'));
  return Array.isArray(result?.cases) ? result.cases : [];
}

export async function createSupportCase({ subject, category, message }) {
  if (!BACKEND_ENABLED) throw new Error('Support requests require an active ZannyChat connection.');
  return backendFetch('/support/cases', {
    method: 'POST',
    body: JSON.stringify({ subject, category, message }),
  });
}

export async function getSupportCase(caseId) {
  if (!BACKEND_ENABLED) throw new Error('Connect to ZannyChat to open this support request.');
  return backendFetch('/support/cases/' + encodeURIComponent(caseId));
}

export async function replySupportCase(caseId, message, attachments = []) {
  if (!BACKEND_ENABLED) throw new Error('Support replies require an active ZannyChat connection.');
  return backendFetch('/support/cases/' + encodeURIComponent(caseId) + '/messages', {
    method: 'POST',
    body: JSON.stringify({ message, attachments }),
  });
}

export async function setSupportCaseState(caseId, action) {
  if (!BACKEND_ENABLED) throw new Error('Support request management requires an active ZannyChat connection.');
  if (!['archive', 'unarchive', 'hide', 'restore'].includes(action)) throw new Error('Choose a valid support request action.');
  return backendFetch('/support/cases/' + encodeURIComponent(caseId) + '/state', {
    method: 'PATCH',
    body: JSON.stringify({ action }),
  });
}

export async function uploadSupportCaseAttachment(caseId, asset) {
  return uploadSupportAttachment(caseId, asset);
}

export async function removeSupportCaseAttachment(path) {
  return removeSupportAttachment(path);
}
