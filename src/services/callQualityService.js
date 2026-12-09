import { backendFetch, BACKEND_ENABLED } from './backendClient';

export async function reportCallQualitySample(callId, sample) {
  if (!BACKEND_ENABLED || typeof callId !== 'string' || !callId) return false;
  try {
    const result = await backendFetch('/calls/' + encodeURIComponent(callId) + '/quality', {
      method: 'POST',
      body: JSON.stringify(sample),
    });
    return result?.accepted === true;
  } catch (_) {
    return false;
  }
}
