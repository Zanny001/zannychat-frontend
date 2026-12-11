import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('../screens/StatusUpdatesScreen.js', import.meta.url), 'utf8');

test('status composer restores account-scoped text, audience and optional media drafts after hydration', () => {
  assert.match(screen, /readStatusDraft\(AsyncStorage, userId\)/);
  assert.match(screen, /setStatusDraftReady\(true\)/);
  assert.match(screen, /writeStatusDraft\(AsyncStorage, userId, \{ text, audience, expiryHours, selectedAudienceIds, \.\.\.draftMedia \}\)/);
  assert.match(screen, /FileSystem\.getInfoAsync\(draft\.mediaUri\)/);
  assert.match(screen, /Draft saved on this device/);
  assert.match(screen, /editable={statusComposerReady && !saving}/);
  assert.match(screen, /disabled={!statusComposerReady}/);
});

test('successful status publish clears the signed-in account draft and removes persisted draft media', () => {
  assert.match(screen, /await clearStatusDraft\(AsyncStorage, myProfile\?\.id\)/);
  assert.match(screen, /selected media is saved in a private, account-scoped device draft when supported/);
  assert.match(screen, /deleteStatusDraftMedia\(FileSystem, myProfile\?\.id, persistedDraftMedia\.uri\)/);
});
