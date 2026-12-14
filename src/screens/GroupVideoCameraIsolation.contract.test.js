import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const native = fs.readFileSync(new URL('./GroupCallScreen.js', import.meta.url), 'utf8');
const web = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');

test('native local camera toggle never changes the room video mode', () => {
  const start = native.indexOf('const toggleCamera = async');
  const end = native.indexOf('const switchCamera', start);
  assert.ok(start >= 0 && end > start, 'native camera toggle handler must exist');
  const handler = native.slice(start, end);
  assert.match(handler, /setCameraEnabled\(cameraOff\)/);
  assert.match(handler, /setCameraOff\(!cameraOff\)/);
  assert.doesNotMatch(handler, /setIsVideo/);
  assert.match(native, /const \[isVideo\] = useState\(callType === 'video'\)/);
});

test('web local camera toggle never changes the room video mode', () => {
  const start = web.indexOf('const toggleCamera = useCallback');
  const end = web.indexOf('const switchCamera', start);
  assert.ok(start >= 0 && end > start, 'web camera toggle handler must exist');
  const handler = web.slice(start, end);
  assert.match(handler, /setCameraEnabled\(!next\)/);
  assert.match(handler, /setCameraOff\(next\)/);
  assert.doesNotMatch(handler, /setIsVideo/);
  assert.match(web, /setIsVideo\(connected\.callType === 'video'\)/);
});

test('group video stage remains selected from room media type, not local camera publication', () => {
  for (const source of [native, web]) {
    assert.match(source, /isVideoMode|isVideo \?/);
    assert.match(source, /cameraOff/);
  }
});
