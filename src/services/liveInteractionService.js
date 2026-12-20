import { backendFetch } from './backendClient';

export function getLivePolls(streamId) {
  return backendFetch('/live/polls/stream/' + encodeURIComponent(streamId));
}
export function createLivePoll({ streamId, question, options, durationSeconds = 120, kind = 'poll', correctOptionIndex }) {
  return backendFetch('/live/polls/stream/' + encodeURIComponent(streamId), {
    method: 'POST',
    body: JSON.stringify({ question, options, durationSeconds, kind, ...(kind === 'quiz' ? { correctOptionIndex } : {}) }),
  });
}
export function voteLivePoll(pollId, optionIndex) {
  return backendFetch('/live/polls/' + encodeURIComponent(pollId) + '/vote', {
    method: 'POST',
    body: JSON.stringify({ optionIndex }),
  });
}
export function endLivePoll(pollId) {
  return backendFetch('/live/polls/' + encodeURIComponent(pollId) + '/end', { method: 'POST' });
}
export function getLiveQuestions(streamId) { return backendFetch('/live/questions/stream/' + encodeURIComponent(streamId)); }
export function askLiveQuestion(streamId, question) { return backendFetch('/live/questions/stream/' + encodeURIComponent(streamId), { method: 'POST', body: JSON.stringify({ question }) }); }
export function updateLiveQuestion(questionId, patch) { return backendFetch('/live/questions/' + encodeURIComponent(questionId), { method: 'PATCH', body: JSON.stringify(patch) }); }
export function deleteLiveQuestion(questionId) { return backendFetch('/live/questions/' + encodeURIComponent(questionId), { method: 'DELETE' }); }

export async function publishLiveCaption(streamId, text, language = 'und') {
  if (!streamId || typeof text !== 'string' || !text.trim() || text.trim().length > 280) {
    throw new Error('A caption must be between 1 and 280 characters.');
  }
  return backendFetch(`/live/${encodeURIComponent(streamId)}/captions`, {
    method: 'POST',
    body: JSON.stringify({ text: text.trim(), language }),
  });
}

export function decodeLiveCaptionPacket(payload, topic) {
  if (topic !== 'zanny.live.caption.v1' || !payload || payload.length > 2048) return null;
  try {
    const message = JSON.parse(String.fromCharCode(...Array.from(payload)));
    const text = typeof message?.text === 'string' ? decodeURIComponent(message.text) : '';
    if (message?.v !== 1 || message?.type !== 'caption' || !text || !Number.isFinite(message.expiresAt) || message.expiresAt <= Date.now()) return null;
    return { text, language: typeof message.language === 'string' ? message.language : 'und', expiresAt: message.expiresAt };
  } catch (_) {
    return null;
  }
}
