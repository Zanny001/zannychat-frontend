import { backendFetch, BACKEND_ENABLED } from './backendClient';

export async function listSupportCases() {
  if (!BACKEND_ENABLED) throw new Error('Connect to ZannyChat to view your support requests.');
  const result = await backendFetch('/support/cases');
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

export async function replySupportCase(caseId, message) {
  if (!BACKEND_ENABLED) throw new Error('Support replies require an active ZannyChat connection.');
  return backendFetch('/support/cases/' + encodeURIComponent(caseId) + '/messages', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}
