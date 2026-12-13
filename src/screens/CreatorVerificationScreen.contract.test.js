import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const screen = read('src/screens/CreatorVerificationScreen.js');
const api = read('src/services/statusUpdates.js');
const navigator = read('src/navigation/AppNavigator.js');
const profile = read('src/screens/ProfileScreen.js');
const status = read('src/screens/StatusUpdatesScreen.js');
const channels = read('src/screens/ChannelsScreen.js');
const channelApi = read('src/services/api.js');

test('creator verification supports individual and business applications with evidence upload and review states', () => {
  assert.match(screen, /individual creator|Individual creator/);
  assert.match(screen, /business/);
  assert.match(screen, /DocumentPicker\.getDocumentAsync/);
  assert.match(screen, /uploadToSignedUrl/);
  assert.match(screen, /10 \* 1024 \* 1024/);
  assert.match(screen, /submitCreatorVerificationApplication/);
  assert.match(screen, /needs_more_info/);
  assert.match(api, /getMyCreatorVerificationApplications/);
  assert.match(api, /getCreatorVerificationEvidenceUploadUrl/);
  assert.match(api, /confirmCreatorVerificationEvidence/);
});

test('verification is reachable from the profile and navigation stack', () => {
  assert.match(profile, /Publisher verification/);
  assert.match(profile, /STATUS_VERIFIED_PUBLISHER_ENABLED/);
  assert.match(profile, /STATUS_VERIFIED_PUBLISHER_ENABLED && matchesMenuItem/);
  assert.match(profile, /navigation\.navigate\('CreatorVerification'\)/);
  assert.match(profile, /Verified publisher badge/);
  assert.match(profile, /creator-verification\/badge\/me/);
  assert.match(navigator, /CreatorVerificationScreen/);
  assert.match(navigator, /STATUS_VERIFIED_PUBLISHER_ENABLED \? <RootStack\.Screen name="CreatorVerification"/);
});

test('Status viewer offers a channel share only for owned public Status updates', () => {
  assert.match(status, /STATUS_VERIFIED_PUBLISHER_ENABLED && viewing\?\.is_own && viewing\?\.audience === 'public'/);
  assert.match(status, /shareStatusToChannel/);
  assert.match(status, /Share to channel/);
  assert.match(channelApi, /shareStatusToChannel/);
});

test('channel and community feeds render shared Status media with expired-state fallback', () => {
  assert.match(channels, /ChannelStatusShareCard/);
  assert.match(channels, /ChannelStatusShareVideo/);
  assert.match(channels, /This Status is no longer available or has expired/);
  assert.match(channels, /verifiedPublisher/);
  assert.match(channels, /Verified creator/);
});


test('collaboration controls and permission lookups stay hidden until their schema flag is enabled', () => {
  assert.match(status, /STATUS_COLLABORATION_ENABLED/);
  assert.match(status, /STATUS_COLLABORATION_ENABLED && viewing\?\.is_own/);
  assert.match(status, /STATUS_COLLABORATION_ENABLED && collaborationModalOpen/);
  assert.match(api, /EXPO_PUBLIC_STATUS_COLLABORATION_ENABLED/);
});
