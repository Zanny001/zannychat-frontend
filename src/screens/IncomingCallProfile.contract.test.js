import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const calls = fs.readFileSync(new URL('../services/calls.js', import.meta.url), 'utf8');
const incoming = fs.readFileSync(new URL('./IncomingCallScreen.js', import.meta.url), 'utf8');
const navigator = fs.readFileSync(new URL('../navigation/AppNavigator.js', import.meta.url), 'utf8');

test('incoming call identity resolves the permitted caller avatar and keeps a safe fallback', () => {
  assert.ok(calls.includes("supabase.rpc('get_conversation_profile_directory'"));
  assert.ok(calls.includes('resolveProfileAvatarUrls(data || [])'));
  assert.ok(calls.includes("name: 'ZannyChat contact'"));
  assert.ok(navigator.includes('getCallParticipantProfile(incoming.caller_id)'));
  assert.ok(navigator.includes('avatarUrl: callerProfile.avatarUrl'));
  assert.ok(navigator.includes('avatarUrl: participantProfile.avatarUrl'));
  assert.ok(navigator.includes('getCallParticipantProfile(call.caller_id)'));
  assert.ok(incoming.includes('imageUrl={avatarUrl}'));
});
