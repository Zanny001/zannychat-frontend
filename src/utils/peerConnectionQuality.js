function reportEntries(report) {
  const entries = [];
  if (report && typeof report.forEach === 'function') report.forEach((entry) => entries.push(entry));
  else if (report && typeof report.values === 'function') entries.push(...report.values());
  else if (Array.isArray(report)) entries.push(...report);
  return entries;
}

function finiteMetric(value) {
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : null;
}

export function summarizePeerConnectionQuality(report) {
  const stats = reportEntries(report).filter((entry) => entry && typeof entry === 'object');
  const selectedPairIds = new Set(stats.filter((entry) => entry.type === 'transport' && entry.selectedCandidatePairId).map((entry) => entry.selectedCandidatePairId));
  const selectedPair = stats.find((entry) => entry.type === 'candidate-pair'
    && entry.state === 'succeeded' && (entry.selected === true || entry.nominated === true || selectedPairIds.has(entry.id)));
  const inbound = stats.filter((entry) => entry.type === 'inbound-rtp'
    && (entry.kind === 'audio' || entry.kind === 'video' || entry.mediaType === 'audio' || entry.mediaType === 'video'));
  const remoteInbound = stats.filter((entry) => entry.type === 'remote-inbound-rtp');
  const rttSeconds = remoteInbound.map((entry) => entry.roundTripTime).filter((value) => Number.isFinite(value) && value >= 0);
  if (!rttSeconds.length && Number.isFinite(selectedPair?.currentRoundTripTime)) rttSeconds.push(selectedPair.currentRoundTripTime);
  const jitterSeconds = inbound.map((entry) => entry.jitter).filter((value) => Number.isFinite(value) && value >= 0);
  const packetsLost = inbound.reduce((sum, entry) => sum + Math.max(0, Number(entry.packetsLost) || 0), 0);
  const packetsReceived = inbound.reduce((sum, entry) => sum + Math.max(0, Number(entry.packetsReceived) || 0), 0);
  const packetTotal = packetsLost + packetsReceived;
  const rttMs = rttSeconds.length ? finiteMetric(Math.max(...rttSeconds) * 1000) : null;
  const jitterMs = jitterSeconds.length ? finiteMetric(Math.max(...jitterSeconds) * 1000) : null;
  const packetLossPct = packetTotal > 0 ? finiteMetric((packetsLost / packetTotal) * 100) : null;
  const measured = [rttMs, jitterMs, packetLossPct].filter((value) => value !== null).length;
  let grade = 'unknown';
  if (selectedPair && measured >= 2) {
    if ((rttMs !== null && rttMs > 300) || (jitterMs !== null && jitterMs > 40) || (packetLossPct !== null && packetLossPct > 5)) grade = 'poor';
    else if ((rttMs !== null && rttMs > 180) || (jitterMs !== null && jitterMs > 25) || (packetLossPct !== null && packetLossPct > 2)) grade = 'fair';
    else grade = 'good';
  }
  return { grade, rttMs, jitterMs, packetLossPct, measuredMetrics: measured, transportConnected: Boolean(selectedPair) };
}

export function describePeerConnectionQuality(snapshot) {
  if (!snapshot || snapshot.grade === 'unknown') return 'Live connection measurements are not available yet.';
  const metric = (value, suffix) => value === null ? 'Not available' : `${value} ${suffix}`;
  return [
    `Overall: ${snapshot.grade.toUpperCase()}`,
    `Round-trip time: ${metric(snapshot.rttMs, 'ms')}`,
    `Jitter: ${metric(snapshot.jitterMs, 'ms')}`,
    `Packet loss: ${metric(snapshot.packetLossPct, '%')}`,
  ].join('\n');
}
