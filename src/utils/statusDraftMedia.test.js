import test from 'node:test';
import assert from 'node:assert/strict';
import { persistStatusDraftMedia, deleteStatusDraftMedia, clearStatusDraftMediaForUser } from './statusDraftMedia.js';

test('selected Status media is copied into an account-specific draft directory', async () => {
  const calls = [];
  const fs = {
    documentDirectory: 'file:///documents/',
    makeDirectoryAsync: async (path, options) => calls.push(['mkdir', path, options]),
    copyAsync: async ({ from, to }) => calls.push(['copy', from, to]),
    getInfoAsync: async (path) => ({ exists: !path.endsWith('/status-drafts/user%2Fa/') }),
  };
  const saved = await persistStatusDraftMedia(fs, 'user/a', {
    uri: 'file:///cache/selected.jpeg',
    fileName: 'selected.jpeg',
    mimeType: 'image/jpeg',
  }, 'image');
  assert.equal(saved.mediaKind, 'image');
  assert.equal(saved.draftPersistent, true);
  assert.match(saved.mediaUri, /status-drafts\/user%2Fa\/image-\d+\.jpg$/);
  assert.deepEqual(calls[0], ['mkdir', 'file:///documents/status-drafts/user%2Fa/', { intermediates: true }]);
  assert.equal(calls[1][1], 'file:///cache/selected.jpeg');
  assert.equal(calls[1][2], saved.mediaUri);
});

test('draft media cleanup refuses to delete outside the current account draft directory', async () => {
  let deleted = null;
  const fs = {
    documentDirectory: 'file:///documents/',
    getInfoAsync: async () => ({ exists: true }),
    deleteAsync: async (uri, options) => { deleted = [uri, options]; },
  };
  assert.equal(await deleteStatusDraftMedia(fs, 'user-a', 'file:///documents/status-media/other.jpg'), false);
  assert.equal(await deleteStatusDraftMedia(fs, 'user-a', 'file:///documents/status-drafts/user-a/../other.jpg'), false);
  assert.equal(await deleteStatusDraftMedia(fs, 'user-a', 'file:///documents/status-drafts/user-a/nested/photo.jpg'), false);
  assert.equal(deleted, null);
  const path = 'file:///documents/status-drafts/user-a/photo.jpg';
  assert.equal(await deleteStatusDraftMedia(fs, 'user-a', path), true);
  assert.deepEqual(deleted, [path, { idempotent: true }]);
});

test('draft media persistence fails closed when storage or account identity is unavailable', async () => {
  assert.equal(await persistStatusDraftMedia({}, 'user-a', { uri: 'file:///cache/a.jpg' }, 'image'), null);
  assert.equal(await persistStatusDraftMedia({ documentDirectory: 'file:///' }, null, { uri: 'file:///cache/a.jpg' }, 'image'), null);
  assert.equal(await persistStatusDraftMedia({ documentDirectory: 'file:///' }, 'user-a', { uri: 'file:///cache/a.jpg' }, 'audio'), null);
});

test('account deletion clears every local media draft in only that account directory', async () => {
  const removed = [];
  const fs = {
    documentDirectory: 'file:///documents/',
    getInfoAsync: async () => ({ exists: true }),
    readDirectoryAsync: async () => ['photo.jpg', 'video.mp4'],
    deleteAsync: async (uri, options) => { removed.push([uri, options]); },
  };
  assert.equal(await clearStatusDraftMediaForUser(fs, 'user-a'), true);
  assert.deepEqual(removed, [
    ['file:///documents/status-drafts/user-a/photo.jpg', { idempotent: true }],
    ['file:///documents/status-drafts/user-a/video.mp4', { idempotent: true }],
    ['file:///documents/status-drafts/user-a/', { idempotent: true }],
  ]);
  assert.equal(await clearStatusDraftMediaForUser(fs, 'user-b'), true);
});
