import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const direct = fs.readFileSync(new URL('./CallScreen.web.js', import.meta.url), 'utf8');
const group = fs.readFileSync(new URL('./GroupCallScreen.web.js', import.meta.url), 'utf8');

test('direct web call stops local media and navigates away before best-effort call-end persistence', () => {
  const start = direct.indexOf('const endCall = useCallback');
  const end = direct.indexOf('}, [call, isCaller, returnFromCall]);', start);
  const handler = direct.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(handler.indexOf('pcRef.current?.close()') < handler.indexOf('returnFromCall();'));
  assert.ok(handler.indexOf('localStreamRef.current?.getTracks') < handler.indexOf('returnFromCall();'));
  assert.ok(handler.indexOf('returnFromCall();') < handler.indexOf('updateCallStatus(current.id, nextStatus)'));
  assert.match(direct, /const returnFromCall = useCallback\(\(\) => \{[\s\S]*?navigation\.goBack\(\)/);
  assert.doesNotMatch(handler, /endingRef.current = false/);
});

test('web group call disconnects and stops published local tracks before immediate navigation', () => {
  const start = group.indexOf('const endCall = useCallback');
  const end = group.indexOf('}, [canEnd, connection?.roomId, directCallId, returnFromCall, roomId]);', start);
  const handler = group.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(handler.indexOf('activeRoom?.disconnect()') < handler.indexOf('returnFromCall();'));
  assert.ok(handler.indexOf('publication.track?.stop?.()') < handler.indexOf('returnFromCall();'));
  assert.ok(handler.indexOf('returnFromCall();') < handler.indexOf('const persistLeave'));
  assert.match(group, /const returnFromCall = useCallback\(\(\) => \{[\s\S]*?navigation\.goBack\(\)/);
  assert.ok(handler.includes('Promise.resolve(persistLeave).catch('));
});

test('web call media permission failures preserve accepted sessions with independent camera fallback', () => {
  assert.match(direct, /recoverableMediaErrors = \['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'AbortError'\]/);
  assert.match(direct, /getUserMedia\(\{\s*audio: false,\s*video: \{/);
  assert.match(direct, /new window\.MediaStream\(\)/);
  assert.match(direct, /setMuted\(true\)/);
  assert.match(direct, /call stays connected in listen-only mode/);
});
