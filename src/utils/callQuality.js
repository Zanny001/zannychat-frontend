export function summarizeRtcStats(stats) {
  let rttMs = null;
  let jitterMs = null;
  let lostPackets = 0;
  let receivedPackets = 0;
  let hasPacketCounters = false;
  let availableOutgoingBitrateKbps = null;

  if (stats && typeof stats.forEach === 'function') {
    stats.forEach((report) => {
      if (!report || typeof report !== 'object') return;
      if (report.type === 'candidate-pair' && (report.selected === true || (report.nominated === true && report.state === 'succeeded'))) {
        if (Number.isFinite(report.currentRoundTripTime) && report.currentRoundTripTime >= 0) {
          rttMs = Math.round(report.currentRoundTripTime * 1000 * 10) / 10;
        }
        if (Number.isFinite(report.availableOutgoingBitrate) && report.availableOutgoingBitrate >= 0) {
          availableOutgoingBitrateKbps = Math.round(report.availableOutgoingBitrate / 1000 * 10) / 10;
        }
      }
      if (report.type === 'inbound-rtp' && report.isRemote !== true) {
        if (Number.isFinite(report.jitter) && report.jitter >= 0) {
          const value = report.jitter * 1000;
          jitterMs = jitterMs === null ? value : Math.max(jitterMs, value);
        }
        if (Number.isFinite(report.packetsLost) && Number.isFinite(report.packetsReceived)) {
          lostPackets += Math.max(0, report.packetsLost);
          receivedPackets += Math.max(0, report.packetsReceived);
          hasPacketCounters = true;
        }
      }
    });
  }

  const packetLossPct = hasPacketCounters && lostPackets + receivedPackets > 0
    ? Math.round((lostPackets / (lostPackets + receivedPackets)) * 1000) / 10
    : null;

  return {
    rttMs,
    jitterMs: jitterMs === null ? null : Math.round(jitterMs * 10) / 10,
    packetLossPct,
    availableOutgoingBitrateKbps,
  };
}
