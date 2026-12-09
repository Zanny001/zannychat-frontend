import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const screen = fs.readFileSync(path.join(root, 'screens/GroupCallScreen.js'), 'utf8');

test('direct LiveKit calls send initial, periodic and final privacy-minimized quality samples', () => {
  assert.match(screen, /if \(!directCall \|\| !qualityCallId\) return undefined/);
  assert.match(screen, /collectLiveKitCallQualitySample\(room/);
  assert.match(screen, /sampleType,\s*connectionSetupMs/);
  assert.match(screen, /\/calls\/.*\/quality/);
  assert.match(screen, /sendSample\('initial'\)/);
  assert.match(screen, /sendSample\('periodic'\)/);
  assert.match(screen, /sendSample\('final'\)/);
  assert.match(screen, /60_000/);
  assert.match(screen, /qualityCallId=\{directCallId\}/);
});
