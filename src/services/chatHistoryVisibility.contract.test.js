import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const api = fs.readFileSync(new URL('./api.js', import.meta.url), 'utf8');

test('chat history visibility operations use authenticated, validated Supabase RPCs', () => {
  assert.match(api, /clearConversationHistoryForCurrentUser/);
  assert.match(api, /restoreConversationHistoryForCurrentUser/);
  assert.match(api, /getHiddenConversationHistoryCount/);
  assert.match(api, /clear_my_conversation_history/);
  assert.match(api, /restore_my_conversation_history/);
  assert.match(api, /get_my_hidden_conversation_history_count/);
  assert.match(api, /supabase\.auth\.getUser\(\)/);
  assert.match(api, /CONVERSATION_HISTORY_UUID/);
});

test('chat history clear and restore do not hard-delete shared messages', () => {
  const block = api.slice(api.indexOf('async function callConversationHistoryRpc'), api.indexOf('// Called when ChatScreen gains focus'));
  assert.match(block, /supabase\.rpc\(functionName/);
  assert.doesNotMatch(block, /\.from\(['"]messages['"]\)\.delete/);
  assert.doesNotMatch(block, /storage\.from\([^)]*\)\.remove/);
});
