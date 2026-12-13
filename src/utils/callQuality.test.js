import test from 'node:test';
import assert from 'node:assert/strict';
import { collectLiveKitCallQualitySample } from './callQuality.js';

test('collects bounded RTT, jitter, packet loss and bitrate from LiveKit per-track stats', async () => {
  const track = {
    getRTCStatsReport: async () => new Map([
      ['pair', { type: 'candidate-pair', state: 'succeeded', selected: true, currentRoundTripTime: 0.045, availableOutgoingBitrate: 512000 }],
      ['inbound', { type: 'inbound-rtp', jitter: 0.003, packetsLost: 5, packetsReceived: 95 }],
    ]),
  };
  const room = {
    state: 'connected',
    localParticipant: { trackPublications: new Map([['mic', { track }]]) },
    remoteParticipants: new Map(),
  };
  const sample = await collectLiveKitCallQualitySample(room, {
    platform: 'android', sampleType: 'initial', connectionSetupMs: 1200,
  });
  assert.deepEqual(sample, {
    platform: 'android',
    sampleType: 'initial',
    connectionState: 'connected',
    iceState: 'connected',
    rttMs: 45,
    jitterMs: 3,
    packetLossPct: 5,
    availableOutgoingBitrateKbps: 512,
    connectionSetupMs: 1200,
  });
});

test('missing stats remain null rather than being misreported as perfect zero-quality metrics', async () => {
  const room = { state: 'connecting', localParticipant: { trackPublications: new Map() }, remoteParticipants: new Map() };
  const sample = await collectLiveKitCallQualitySample(room, { platform: 'unknown', sampleType: 'periodic' });
  assert.equal(sample.connectionState, 'connecting');
  assert.equal(sample.iceState, 'checking');
  assert.equal(sample.rttMs, null);
  assert.equal(sample.jitterMs, null);
  assert.equal(sample.packetLossPct, null);
  assert.equal(sample.availableOutgoingBitrateKbps, null);
  assert.equal(sample.connectionSetupMs, null);
});

test('rejects invalid platform and sample type to safe enum values', async () => {
  const sample = await collectLiveKitCallQualitySample({ state: 'connected' }, {
    platform: 'desktop', sampleType: 'unexpected',
  });
  assert.equal(sample.platform, 'unknown');
  assert.equal(sample.sampleType, 'periodic');
});


test('grades call quality from measured RTT, jitter and packet loss', async () => {
  const { getCallQualityGrade } = await import('./callQuality.js');
  assert.equal(getCallQualityGrade({ connectionState: 'connected', iceState: 'connected', rttMs: 45, jitterMs: 3, packetLossPct: 0.5 }), 'good');
  assert.equal(getCallQualityGrade({ connectionState: 'connected', iceState: 'connected', rttMs: 210, jitterMs: 28, packetLossPct: 1 }), 'fair');
  assert.equal(getCallQualityGrade({ connectionState: 'connected', iceState: 'connected', rttMs: 420, jitterMs: 12, packetLossPct: 1 }), 'poor');
});

test('does not report a connection grade when measured media statistics are insufficient or disconnected', async () => {
  const { getCallQualityGrade } = await import('./callQuality.js');
  assert.equal(getCallQualityGrade({ connectionState: 'connected', iceState: 'connected', rttMs: 40, jitterMs: null, packetLossPct: null }), 'unknown');
  assert.equal(getCallQualityGrade({ connectionState: 'reconnecting', iceState: 'checking', rttMs: 40, jitterMs: 2, packetLossPct: 0 }), 'unknown');
  assert.equal(getCallQualityGrade({ connectionState: 'connected', iceState: 'unknown', rttMs: 40, jitterMs: 2, packetLossPct: 0 }), 'unknown');
  assert.equal(getCallQualityGrade({ connectionState: 'connected', iceState: 'failed', rttMs: 40, jitterMs: 2, packetLossPct: 0 }), 'unknown');
});
