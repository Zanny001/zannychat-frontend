import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./CallScreen.web.js', import.meta.url), 'utf8');

test('web private video self-view scales with the viewport and retains the same identity treatment as native', () => {
  assert.ok(screen.includes('const { width: viewportWidth, height: viewportHeight } = useWindowDimensions()'));
  assert.ok(screen.includes('Math.min(156, Math.max(104, viewportWidth * 0.29))'));
  assert.ok(screen.includes("call?.call_type === 'video'"));
  assert.ok(screen.includes('Your movable video preview, camera off'));
  assert.ok(screen.includes('localVideoPlaceholder'));
  assert.ok(screen.includes('localVideoLabelText}>You</Text>'));
});
