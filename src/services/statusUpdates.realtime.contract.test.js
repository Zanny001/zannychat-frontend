import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const service = fs.readFileSync(new URL('./statusUpdates.js', import.meta.url), 'utf8');

test('Status Realtime handlers are registered before the channel is subscribed', () => {
  const implementation = service.slice(
    service.indexOf('export function subscribeToStatusChanges'),
    service.indexOf('\n}\n', service.indexOf('export function subscribeToStatusChanges')) + 2,
  );
  assert.ok(implementation.indexOf("channel.on(") >= 0);
  assert.ok(implementation.indexOf("channel.on(") < implementation.indexOf("channel.subscribe()"));
  assert.doesNotMatch(implementation, /\.on\([\s\S]*?\.subscribe\(\)\s*\.on\(/);
});

test('each focused Updates screen receives an isolated Realtime topic', () => {
  assert.match(service, /let statusRealtimeSubscriptionId = 0/);
  assert.match(service, /status-updates-live-feed:\$\{\+\+statusRealtimeSubscriptionId\}/);
});

test('Realtime cleanup is idempotent and removes only its own channel', () => {
  const implementation = service.slice(
    service.indexOf('export function subscribeToStatusChanges'),
    service.indexOf('\n}\n', service.indexOf('export function subscribeToStatusChanges')) + 2,
  );
  assert.match(implementation, /let removed = false/);
  assert.match(implementation, /if \(removed\) return/);
  assert.match(implementation, /supabase\.removeChannel\(channel\)/);
});
