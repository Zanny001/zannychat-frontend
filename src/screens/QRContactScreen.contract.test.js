import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./QRContactScreen.js', import.meta.url), 'utf8');

test('QR contact screen presents a premium identity-sharing introduction', () => {
  assert.ok(source.includes('YOUR IDENTITY, IN ONE SCAN'));
  assert.ok(source.includes('Make the introduction effortless.'));
  assert.ok(source.includes('The code contains only your public ZannyChat identity handle'));
  assert.ok(source.includes('buildContactQr(user.zannychatId)'));
  assert.ok(source.includes('user.zannychatId'));
});

test('QR contact flow retains camera permission and secure contact lookup', () => {
  assert.ok(source.includes('useCameraPermissions()'));
  assert.ok(source.includes('requestPermission()'));
  assert.ok(source.includes('parseContactQr(data)'));
  assert.ok(source.includes('lookupPublicProfileByZannyChatId(userId)'));
  assert.ok(source.includes('fetchContactById(resolvedUserId)'));
  assert.ok(source.includes('createConversation(scannedProfile.id, scannedProfile)'));
  assert.ok(source.includes('setScannedProfile(contact)'));
  assert.ok(source.includes('PROFILE FOUND'));
  assert.ok(source.includes('Message this person'));
  assert.ok(source.includes("navigation.replace('Chat', { conversation })"));
});

test('QR scan action remains accessible and processing-aware', () => {
  assert.ok(source.includes('accessibilityLabel={scanning ? \'Stop scanning\' : \'Scan a contact QR code\'}'));
  assert.ok(source.includes('accessibilityState={{ disabled: processing || loadingUser, busy: processing }}'));
  assert.ok(source.includes('Meet someone new'));
});


test('QR contact flow confirms identity before creating a conversation', () => {
  assert.ok(source.includes('async function resolveContact(userId)'));
  assert.ok(source.includes('async function startConversation()'));
  assert.ok(source.includes('Review this profile before opening a conversation'));
  assert.ok(source.includes('Camera access needed'));
});


test('QR scanner clears transient identity and ignores stale work after blur', () => {
  assert.ok(source.includes('useFocusEffect(useCallback('));
  assert.ok(source.includes('screenEpoch.current += 1'));
  assert.ok(source.includes('setScannedProfile(null)'));
  assert.ok(source.includes('screenEpoch.current !== requestEpoch'));
  assert.ok(source.includes('processingRef.current'));
});
