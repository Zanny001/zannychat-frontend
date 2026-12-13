import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('chat header moves direct-call actions into conversation options before the participant title is crowded', () => {
  const chat = source('./ChatScreen.js');
  assert.match(chat, /const compactHeader = windowWidth < 480/);
  assert.match(chat, /const ultraCompactHeader = windowWidth < 380/);
  assert.match(chat, /!ultraCompactHeader && !display\.isGroup/);
  assert.match(chat, /!compactHeader && <TouchableOpacity/);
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


test('compact chat headers preserve direct and group calling through the conversation overflow menu', () => {
  const chat = source('./ChatScreen.js');
  assert.match(chat, /\.\.\.\(compactHeader \? \[/);
  assert.match(chat, /key: 'audio-call'/);
  assert.match(chat, /key: 'video-call'/);
  assert.match(chat, /!compactHeader && !display\.isGroup/);
  assert.match(chat, /!compactHeader && display\.isGroup/);
});
