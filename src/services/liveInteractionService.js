import { backendFetch } from './backendClient';

export function getLivePolls(streamId) {
  return backendFetch('/live/polls/stream/' + encodeURIComponent(streamId));
}
export function createLivePoll({ streamId, question, options, durationSeconds = 120 }) {
  return backendFetch('/live/polls/stream/' + encodeURIComponent(streamId), {
    method: 'POST',
    body: JSON.stringify({ question, options, durationSeconds }),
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