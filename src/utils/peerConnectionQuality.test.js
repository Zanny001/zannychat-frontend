import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizePeerConnectionQuality, describePeerConnectionQuality } from './peerConnectionQuality.js';

test('peer connection quality stays unknown without a selected transport and sufficient measurements', () => {
  const snapshot = summarizePeerConnectionQuality([
    { type: 'inbound-rtp', kind: 'audio', jitter: 0.01, packetsReceived: 100, packetsLost: 0 },
  ]);
  assert.equal(snapshot.grade, 'unknown');
  assert.equal(snapshot.transportConnected, false);
});

test('peer connection quality grades measured healthy transport', () => {
  const snapshot = summarizePeerConnectionQuality([
    { type: 'candidate-pair', state: 'succeeded', selected: true, currentRoundTripTime: 0.06 },
    { type: 'inbound-rtp', kind: 'audio', jitter: 0.01, packetsReceived: 1000, packetsLost: 2 },
  ]);
  assert.equal(snapshot.grade, 'good');
  assert.equal(snapshot.rttMs, 60);
  assert.equal(snapshot.jitterMs, 10);
  assert.equal(snapshot.packetLossPct, 0.2);
  assert.match(describePeerConnectionQuality(snapshot), /Overall: GOOD/);
});

test('peer connection quality identifies degraded and poor measurements', () => {
  const fair = summarizePeerConnectionQuality([
    { type: 'candidate-pair', state: 'succeeded', nominated: true, currentRoundTripTime: 0.22 },
    { type: 'inbound-rtp', kind: 'video', jitter: 0.03, packetsReceived: 900, packetsLost: 30 },
  ]);
  const poor = summarizePeerConnectionQuality([
    { type: 'candidate-pair', state: 'succeeded', selected: true, currentRoundTripTime: 0.42 },
    { type: 'inbound-rtp', kind: 'video', jitter: 0.06, packetsReceived: 900, packetsLost: 80 },
  ]);
  assert.equal(fair.grade, 'fair');
  assert.equal(poor.grade, 'poor');
});
