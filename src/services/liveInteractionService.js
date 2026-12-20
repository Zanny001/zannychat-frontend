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
