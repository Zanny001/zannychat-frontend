/** Build a concise user-visible error detail without exposing credentials or personal data. */
export function getSafeClientErrorSummary(error) {
  const name = typeof error?.name === 'string' ? error.name.slice(0, 60) : 'Error';
  const message = String(error?.message || 'Unknown application error')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[redacted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/\b\d{7,}\b/g, '[number]')
    .slice(0, 220);
  return `${name}: ${message}`;
}
