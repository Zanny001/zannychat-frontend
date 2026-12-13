const QUALITY_CONNECTION_STATES = new Set(['new', 'connecting', 'connected', 'disconnected', 'failed', 'closed', 'unknown']);
const QUALITY_ICE_STATES = new Set(['new', 'checking', 'connected', 'completed', 'disconnected', 'failed', 'closed', 'unknown']);

function reportValues(report) {
  const values = [];
  if (report && typeof report.forEach === 'function') report.forEach((value) => values.push(value));
  else if (report && typeof report.values === 'function') values.push(...report.values());
  else if (Array.isArray(report)) values.push(...report);
  return values;
}

function median(values) {
  const sorted = values.filter((value) => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function metric(value, max) {
  return Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value * 100) / 100 : null;
}

function publicationsFor(participant) {
  const publications = participant?.trackPublications;
  if (publications && typeof publications.values === 'function') return [...publications.values()];
  if (Array.isArray(publications)) return publications;
  return [];
}

export async function collectLiveKitCallQualitySample(room, { platform = 'unknown', sampleType = 'periodic', connectionSetupMs = null } = {}) {
  const allowedPlatform = ['ios', 'android', 'web', 'unknown'].includes(platform) ? platform : 'unknown';
  const allowedSampleType = ['initial', 'periodic', 'final'].includes(sampleType) ? sampleType : 'periodic';
  const rawState = String(room?.state || 'unknown').toLowerCase();
  const connectionState = QUALITY_CONNECTION_STATES.has(rawState)
    ? rawState
    : rawState.includes('reconnect') || rawState.includes('connect') ? 'connecting' : 'unknown';

  const participants = [
    room?.localParticipant,
    ...(room?.remoteParticipants && typeof room.remoteParticipants.values === 'function'
      ? [...room.remoteParticipants.values()] : []),
  ].filter(Boolean);
  const tracks = participants.flatMap((participant) => publicationsFor(participant)
    .map((publication) => publication?.track)
    .filter((track) => typeof track?.getRTCStatsReport === 'function'));

  const reports = await Promise.allSettled(tracks.map((track) => track.getRTCStatsReport()));
  const stats = reports.flatMap((result) => result.status === 'fulfilled' ? reportValues(result.value) : []);
  const rttSeconds = [];
  const jitterSeconds = [];
  const candidatePairs = [];
  const inbound = [];
  const remoteInbound = [];

  for (const item of stats) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'candidate-pair') {
      if (item.state === 'succeeded' && (item.selected || item.nominated)) candidatePairs.push(item);
    } else if (item.type === 'remote-inbound-rtp') {
      remoteInbound.push(item);
      if (Number.isFinite(item.roundTripTime)) rttSeconds.push(item.roundTripTime);
    } else if (item.type === 'inbound-rtp') {
      inbound.push(item);
      if (Number.isFinite(item.jitter)) jitterSeconds.push(item.jitter);
    }
  }

  if (!rttSeconds.length) {
    for (const pair of candidatePairs) if (Number.isFinite(pair.currentRoundTripTime)) rttSeconds.push(pair.currentRoundTripTime);
  }
  const lossStats = inbound.length ? inbound : remoteInbound;
  const packetsLost = lossStats.reduce((sum, item) => sum + Math.max(0, Number(item.packetsLost) || 0), 0);
  const packetsReceived = lossStats.reduce((sum, item) => sum + Math.max(0, Number(item.packetsReceived) || 0), 0);
  const packetTotal = packetsLost + packetsReceived;
  const availableBitrates = candidatePairs.map((item) => item.availableOutgoingBitrate).filter(Number.isFinite);

  let iceState = 'unknown';
  if (candidatePairs.length) iceState = 'connected';
  else if (stats.some((item) => item.type === 'candidate-pair' && item.state === 'failed')) iceState = 'failed';
  else if (connectionState === 'connecting') iceState = 'checking';
  if (!QUALITY_ICE_STATES.has(iceState)) iceState = 'unknown';

  const medianRtt = median(rttSeconds);
  const medianJitter = median(jitterSeconds);
  const medianBitrate = median(availableBitrates);
  return {
    platform: allowedPlatform,
    sampleType: allowedSampleType,
    connectionState,
    iceState,
    rttMs: medianRtt === null ? null : metric(medianRtt * 1000, 5000),
    jitterMs: medianJitter === null ? null : metric(medianJitter * 1000, 1000),
    packetLossPct: packetTotal > 0 ? metric((packetsLost / packetTotal) * 100, 100) : null,
    availableOutgoingBitrateKbps: medianBitrate === null ? null : metric(medianBitrate / 1000, 50000),
    connectionSetupMs: metric(connectionSetupMs, 120000),
  };
}

export function getCallQualityGrade(sample) {
  if (!sample || sample.connectionState !== 'connected' || sample.iceState !== 'connected') return 'unknown';
  const metrics = [sample.rttMs, sample.jitterMs, sample.packetLossPct].filter((value) => Number.isFinite(value) && value >= 0);
  if (metrics.length < 2) return 'unknown';
  if ((Number.isFinite(sample.rttMs) && sample.rttMs > 300)
    || (Number.isFinite(sample.jitterMs) && sample.jitterMs > 40)
    || (Number.isFinite(sample.packetLossPct) && sample.packetLossPct > 5)) return 'poor';
  if ((Number.isFinite(sample.rttMs) && sample.rttMs > 180)
    || (Number.isFinite(sample.jitterMs) && sample.jitterMs > 25)
    || (Number.isFinite(sample.packetLossPct) && sample.packetLossPct > 2)) return 'fair';
  return 'good';
}
