import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const screen = readFileSync(new URL('./PrivacySecurityScreen.js', import.meta.url), 'utf8');
const api = readFileSync(new URL('../services/api.js', import.meta.url), 'utf8');
const googleAuth = readFileSync(new URL('../services/googleAuth.js', import.meta.url), 'utf8');

test('Google-only accounts have a provider reauthentication path for account deletion', () => {
  assert.match(screen, /authProviders\.google/);
  assert.match(screen, /startGoogleOAuth\(supabase, \{ prompt: 'select_account' \}\)/);
  assert.match(screen, /ACCOUNT_DELETE_REAUTH_KEY/);
  assert.match(screen, /pending\.userId === data\.user\.id/);
  assert.match(screen, /googleReauthVerifiedUserId/);
  assert.match(screen, /googleReauthVerifiedUserId !== currentUserId/);
  assert.match(screen, /if \(googleReauthMismatch\)/);
});

test('account deletion still requires exact DELETE confirmation and server-side fresh authentication', () => {
  assert.match(screen, /deleteConfirmation !== 'DELETE'/);
  assert.match(screen, /await deleteAccount\(deletePassword \|\| undefined\)/);
  assert.match(api, /if \(currentPassword\) \{/);
  assert.match(api, /backendFetch\('\/account\/delete'/);
  assert.match(api, /auth_time|verify your password again|verify your password/i);
});

test('Google reauthentication asks the provider to select and verify an account', () => {
  assert.match(googleAuth, /queryParams: \{ prompt \}/);
  assert.match(googleAuth, /redirectTo: getOAuthRedirectUrl\(\)/);
});


test('Google account deletion copy matches the server five-minute reauthentication window', () => {
  assert.match(screen, /ACCOUNT_DELETE_REAUTH_TTL_MS = 4 \* 60 \* 1000 \+ 30 \* 1000/);
  assert.match(screen, /within five minutes/);
  assert.doesNotMatch(screen, /within ten minutes/);
});


test('Privacy Security clears blocked users and account-deletion proof when auth owner changes', () => {
  assert.match(screen, /const blockedRequestRef = useRef\(0\)/);
  assert.match(screen, /if \(!SUPABASE_ENABLED \|\| !supabase\)/);
  assert.match(screen, /const entries = await fetchBlockedUsers\(\)/);
  assert.match(screen, /const authProviderRequestRef = useRef\(0\)/);
  assert.match(screen, /const requestId = \+\+authProviderRequestRef\.current/);
  assert.match(screen, /if \(requestId !== authProviderRequestRef\.current\) return/);
  assert.match(screen, /supabase\.auth\.onAuthStateChange/);
  assert.match(screen, /const nextUserId = session\?\.user\?\.id \|\| null/);
  assert.match(screen, /blockedRequestRef\.current \+= 1/);
  assert.match(screen, /authProviderRequestRef\.current \+= 1/);
  assert.match(screen, /setBlocked\(\[\]\)/);
  assert.match(screen, /setBlockedSearch\(''\)/);
  assert.match(screen, /setGoogleReauthVerifiedUserId\(null\)/);
  assert.match(screen, /setDeletePassword\(''\)/);
  assert.match(screen, /setDeleteConfirmation\(''\)/);
  assert.match(screen, /latestAuthData\?\.user\?\.id === userId/);
  assert.match(screen, /event === 'SIGNED_IN'/);
  assert.match(screen, /data\?\.subscription\?\.unsubscribe\?\.\(\)/);
});

test('blocked-user list refresh is bound to the same authenticated account before and after the request', () => {
  assert.match(screen, /const userId = authData\?\.user\?\.id \|\| null/);
  assert.match(screen, /expectedUserId && userId !== expectedUserId/);
  assert.match(screen, /requestId === blockedRequestRef\.current/);
});


test('blocked-list loading settles only for the latest authenticated account request', () => {
  assert.match(screen, /return requestId/);
  assert.match(screen, /if \(requestId === blockedRequestRef\.current\) setLoading\(false\)/);
  assert.match(screen, /authUserIdRef\.current === nextUserId\) setLoading\(false\)/);
});

test('privacy and security opens with a Crown Aurora trust-center overview', () => {
  assert.match(screen, /ZANNYCHAT · TRUST CENTER/);
  assert.match(screen, /Your privacy, clearly explained\./);
  assert.match(screen, /Review the controls you can use today/);
  assert.match(screen, /getPrivacyCheckupItems\(\)\.length \+ ' checkpoints'/);
  assert.match(screen, /Honest privacy limits/);
  assert.match(screen, /borderColor: hexToRgba\(colors\.primary, 0\.28\)/);
});

test('privacy trust-center framing preserves honest non-end-to-end-encryption disclosure', () => {
  assert.match(screen, /messages are not end-to-end encrypted/i);
  assert.match(screen, /The service operator could technically access message\s+text/i);
  assert.match(screen, /signed link is still a bearer link/i);
  assert.match(screen, /private storage bucket/i);
});

test('blocked-account controls support local name search and preserve unblock behavior', () => {
  assert.match(screen, /const \[blockedSearch, setBlockedSearch\] = useState\(''\)/);
  assert.match(screen, /const visibleBlocked = blocked\.filter/);
  assert.match(screen, /Search blocked accounts by name/);
  assert.match(screen, /Clear blocked account search/);
  assert.match(screen, /visibleBlocked\.map\(\(entry\) =>/);
  assert.match(screen, /No blocked accounts match this search/);
  assert.match(screen, /await unblockUser\(entry\.userId\)/);
});

test('Privacy Security imports the shared hexToRgba helper used by its trust-center styles', () => {
  assert.match(screen, /import \{ hexToRgba \} from '\.\.\/utils\/color';/);
  assert.match(screen, /hexToRgba\(colors\.primary, 0\.28\)/);
});
