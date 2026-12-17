import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const screen = readFileSync(new URL('./DiscoverConnectScreen.js', import.meta.url), 'utf8');
const navigator = readFileSync(new URL('../navigation/AppNavigator.js', import.meta.url), 'utf8');
const newChat = readFileSync(new URL('./NewChatScreen.js', import.meta.url), 'utf8');

test('Screen 07 is a dedicated Crown Aurora discovery hub using semantic theme components', () => {
  assert.match(screen, /DiscoverConnectScreen/);
  assert.match(screen, /useTheme()/);
  assert.match(screen, /GlassCard/);
  assert.match(screen, /Avatar/);
  assert.match(screen, /<Knot size=\{46\}[^>]*animated/);
  assert.match(screen, /YOUR PEOPLE, YOUR WAY/);
  assert.match(screen, /Discover & Connect/);
});

test('Screen 07 uses exact ten-digit ID lookup and does not add a custom keypad', () => {
  assert.match(screen, /lookupPublicProfileByZannyChatId\(idQuery\)/);
  assert.match(screen, /lookupRef\.current/);
  assert.match(screen, /\^\\d\{10\}\$/);
  assert.match(screen, /replace\(\/\\D\/g, ''\)/);
  assert.match(screen, /keyboardType="default"/);
  assert.doesNotMatch(screen, /number-pad|phone-pad|Keypad/);
});

test('Screen 07 uses the trusted conversation API and guards duplicate actions', () => {
  assert.match(screen, /createConversation\(result\.id, result\)/);
  assert.match(screen, /if \(!result\?\.id \|\| openingChatRef\.current \|\| !screenActive\.current\) return/);
  assert.match(screen, /accessibilityState=\{\{ disabled: openingChat, busy: openingChat \}\}/);
  assert.match(screen, /const epoch = requestEpoch\.current/);
  assert.match(screen, /requestEpoch\.current !== epoch/);
});

test('Screen 07 preserves existing QR, phone discovery, name search and ID sharing flows', () => {
  assert.match(screen, /navigation\.navigate\('QRContact'\)/);
  assert.match(screen, /navigation\.navigate\('ContactDiscovery'\)/);
  assert.match(screen, /navigation\.navigate\('NewChat'\)/);
  assert.match(screen, /Share\.share/);
});

test('Screen 07 is registered and New Chat routes through the unified hub', () => {
  assert.match(navigator, /import DiscoverConnectScreen from '..\/screens\/DiscoverConnectScreen'/);
  assert.match(navigator, /name="DiscoverConnect" component=\{DiscoverConnectScreen\}/);
  assert.match(newChat, /navigation\.navigate\('DiscoverConnect'\)/);
});
