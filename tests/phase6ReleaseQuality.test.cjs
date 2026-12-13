const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
const workflow = fs.readFileSync(path.join(root, '.github/workflows/advanced-calling-client.yml'), 'utf8');
const saveHelper = fs.readFileSync(path.join(root, 'src/services/saveMediaToLibrary.js'), 'utf8');

test('Android does not request broad legacy or partial media-library read permissions', () => {
  const permissions = new Set(app.expo.android.permissions || []);
  for (const permission of [
    'android.permission.READ_EXTERNAL_STORAGE',
    'android.permission.WRITE_EXTERNAL_STORAGE',
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO',
    'android.permission.READ_MEDIA_AUDIO',
    'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
  ]) {
    assert.equal(permissions.has(permission), false, permission + ' must not be declared');
  }
});

test('saving media uses the write-only MediaLibrary permission API', () => {
  assert.match(saveHelper, /requestPermissionsAsync\(true,\s*\[\]\)/);
  assert.doesNotMatch(saveHelper, /requestPermissionsAsync\(\s*\)/);
  const mediaPlugin = app.expo.plugins.find((entry) => Array.isArray(entry) && entry[0] === 'expo-media-library');
  assert.ok(mediaPlugin, 'expo-media-library plugin must remain configured');
  assert.deepEqual(mediaPlugin[1].granularPermissions, []);
});

test('native release CI protects main and compiles Android native code', () => {
  assert.match(workflow, /push:[\s\S]*branches:\s*\[main, feat\/advanced-calling-live-1\.2\.241(?:, [^\]]+)?\]/);
  assert.match(workflow, /pull_request:[\s\S]*branches:\s*\[main, feat\/advanced-calling-live-1\.2\.241(?:, [^\]]+)?\]/);
  assert.match(workflow, /repository: Zanny001\/zannychat-backend/);
  assert.match(workflow, /path: zannychat-back-github/);
  assert.match(workflow, /Create non-production Firebase config for compile-only CI/);
  assert.match(workflow, /CI_ONLY_NOT_A_REAL_FIREBASE_KEY/);
  assert.match(workflow, /:app:compileDebugKotlin/);
  assert.match(workflow, /expo export --platform web/);
  assert.match(workflow, /expo export --platform android/);
  assert.match(workflow, /npm run audit:contract/);
});


test('Android CI is explicit that Kotlin compilation is not APK packaging or physical-device QA', () => {
  assert.match(workflow, /:app:compileDebugKotlin/);
  assert.doesNotMatch(workflow, /:app:assembleDebug/);
  assert.doesNotMatch(workflow, /zannychat-android-compile-only-not-for-install/);
  assert.match(workflow, /not device QA/i);
});

test('Android release has an explicit positive version code', () => {
  assert.equal(app.expo.android.package, 'com.zannychat.app');
  assert.equal(app.expo.android.versionCode, 243);
});

test('production Android build is manual, credential-gated and never auto-submits', () => {
  const releaseWorkflow = fs.readFileSync(path.join(root, '.github/workflows/android-production-build.yml'), 'utf8');
  assert.match(releaseWorkflow, /workflow_dispatch/);
  assert.match(releaseWorkflow, /secrets\.EXPO_TOKEN/);
  assert.match(releaseWorkflow, /secrets\.GOOGLE_SERVICES_JSON_BASE64/);
  assert.match(releaseWorkflow, /Firebase config is not a valid production config/);
  assert.match(releaseWorkflow, /eas-cli@27\.9\.0/);
  assert.match(releaseWorkflow, /--profile production/);
  assert.doesNotMatch(releaseWorkflow, /--auto-submit|build:submit|submit --platform/i);
  assert.match(releaseWorkflow, /confirm_release/);
});

test('release readiness validates the timestamped attachment cleanup claim binding', () => {
  const source = fs.readFileSync(path.join(root, 'scripts/release_readiness.py'), 'utf8');
  assert.match(source, /cleanup_claim_migrations/);
  assert.match(source, /q\.conversation_id/);
  assert.match(source, /conversation-prefix collisions/);
  assert.match(source, /Netlify defines baseline browser security headers/);
});

test('Netlify deploy applies baseline browser security headers', () => {
  const source = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8');
  assert.match(source, /X-Content-Type-Options = "nosniff"/);
  assert.match(source, /Referrer-Policy = "strict-origin-when-cross-origin"/);
  assert.match(source, /X-Frame-Options = "DENY"/);
  assert.match(source, /Permissions-Policy = "camera=\(self\), microphone=\(self\), geolocation=\(self\)"/);
  assert.match(source, /frame-ancestors 'none'/);
});


test('startup has a hard deadline fallback for unexpected font or auth initialization stalls', () => {
  const source = fs.readFileSync(path.join(root, 'App.js'), 'utf8');
  assert.match(source, /startupDeadlineReached/);
  assert.match(source, /startup exceeded 12 seconds/i);
  assert.match(source, /setInitialRoute\(\(currentRoute\) => currentRoute \|\| 'Onboarding'\)/);
  assert.match(source, /fontFallbackReady \|\| startupDeadlineReached/);
  assert.match(source, /clearTimeout\(startupDeadline\)/);
});


test('native auth session restoration is bounded and still allows late auth events to recover', () => {
  const source = fs.readFileSync(path.join(root, 'App.js'), 'utf8');
  assert.match(source, /SESSION_RESTORE_TIMEOUT_MS = 8000/);
  assert.match(source, /Promise\.race\(\[/);
  assert.match(source, /authStateObserved/);
  assert.match(source, /if \(mounted && !authStateObserved\)/);
});


test('release CI audits the locked npm dependency graph at the moderate severity threshold', () => {
  assert.match(workflow, /npm audit --audit-level=moderate/);
});
