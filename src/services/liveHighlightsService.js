import { backendFetch } from './backendClient';

export function getLiveHighlights() {
  return backendFetch('/live/highlights');
}
export function createLiveHighlight({ replayId, title, startSeconds, endSeconds }) {
  return backendFetch('/live/highlights/replay/' + encodeURIComponent(replayId), {
    method: 'POST',
    body: JSON.stringify({ title, startSeconds, endSeconds }),
  });
}
export function deleteLiveHighlight(highlightId) {
  return backendFetch('/live/highlights/' + encodeURIComponent(highlightId), { method: 'DELETE' });
}