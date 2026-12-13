import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('direct and group call actions remain visible in compact headers with compact touch targets', () => {
  const chat = source('./ChatScreen.js');
  assert.match(chat, /const compactHeader = windowWidth < 480/);
  assert.match(chat, /!display\.isGroup && display\.participant\?\.id \?/);
  assert.match(chat, /display\.isGroup \?/);
  assert.match(chat, /compactHeader && styles\.compactHeaderAction/);
  assert.equal((chat.match(/compactHeader && styles\\.compactHeaderAction/g) || []).length, 4, 'all four direct/group call controls use compact touch targets');
  assert.match(chat, /compactHeaderAction: \{ width: 44, height: 44, minWidth: 44, minHeight: 44/);
  assert.match(chat, /accessibilityLabel="Start audio call"/);
  assert.match(chat, /accessibilityLabel="Start video call"/);
});

test('shared header gives the title flexible space and preserves one-line truncation', () => {
  const header = source('../components/Header.js');
  assert.match(header, /left: \{[^}]*flex: 1, minWidth: 0/);
  assert.match(header, /right: \{[^}]*flexDirection: 'row'[^}]*flexShrink: 0/);
  assert.match(header, /numberOfLines=\{1\} ellipsizeMode="tail"/);
});

test('chat header icon controls meet the 48-point touch target guideline', () => {
  const chat = source('./ChatScreen.js');
  assert.match(chat, /headerAction: \{ width: 48, height: 48, borderRadius: 24/);
});

test('chat message bubbles constrain long text and wrap delivery metadata without overflow', () => {
  const bubble = source('../components/ChatBubble.js');
  assert.match(bubble, /maxWidth: '76%', minWidth: 0/);
  assert.match(bubble, /metaRow: \{[^}]*flexWrap: 'wrap'/);
  assert.match(bubble, /fileRow: \{[^}]*minWidth: 0,[^}]*maxWidth: '100%'/);
});


test('compact headers move utility actions into overflow while keeping call actions directly reachable', () => {
  const chat = source('./ChatScreen.js');
  const overflowStart = chat.indexOf('const overflowOptions = [');
  const overflowEnd = chat.indexOf('const sheetMessage', overflowStart);
  const overflow = chat.slice(overflowStart, overflowEnd);
  assert.match(overflow, /key: 'search-messages'/);
  assert.match(overflow, /key: 'summarize-chat'/);
  assert.doesNotMatch(overflow, /key: 'audio-call'|key: 'video-call'/);
  assert.match(chat, /accessibilityLabel="Start group audio call"/);
  assert.match(chat, /accessibilityLabel="Start group video call"/);
});

test('chat participant avatar is rendered once in the shared header, not duplicated among trailing actions', () => {
  const chat = source('./ChatScreen.js');
  const headerStart = chat.indexOf('<Header');
  const headerEnd = chat.indexOf('\n      />', headerStart);
  const header = chat.slice(headerStart, headerEnd);
  assert.match(header, /avatar=\{\{/);
  const rightStart = header.indexOf('right={');
  assert.ok(rightStart >= 0);
  assert.doesNotMatch(header.slice(rightStart), /<Avatar/);
});
