import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const native = fs.readFileSync(new URL('./GroupCallScreen.js', import.meta.url), 'utf8');
const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');

test('native group video stage reduces pinned and gallery minimum heights on short viewports', () => {
  assert.ok(native.includes('height: viewportHeight'));
  assert.ok(native.includes('viewportHeight < 760'));
  assert.ok(native.includes('compactViewport && styles.compactPinnedTile'));
  assert.ok(native.includes('compactViewport && styles.compactTile'));
  assert.ok(native.includes('compactPinnedTile: { minHeight: 176, maxHeight: 280 }'));
});

test('web group video stage reduces pinned video height on short viewports', () => {
  assert.ok(web.includes('height: viewportHeight'));
  assert.ok(web.includes('viewportHeight < 760'));
  assert.ok(web.includes('compactViewport && styles.compactPinnedVideoTile'));
  assert.ok(web.includes('compactPinnedVideoTile: { minHeight: 176, maxHeight: 280 }'));
});
