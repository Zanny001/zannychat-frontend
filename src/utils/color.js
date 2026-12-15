// Converts a hex color to an rgba() string. Invalid input fails closed to
// transparent rather than throwing during render in shared UI components.
export function hexToRgba(hex, alpha = 1) {
  const clean = typeof hex === 'string' ? hex.trim().replace(/^#/, '') : '';
  if (!/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(clean)) {
    return 'rgba(0, 0, 0, 0)';
  }
  const expanded = clean.length === 3
    ? clean.split('').map((channel) => channel + channel).join('')
    : clean;
  const red = Number.parseInt(expanded.slice(0, 2), 16);
  const green = Number.parseInt(expanded.slice(2, 4), 16);
  const blue = Number.parseInt(expanded.slice(4, 6), 16);
  const requestedAlpha = Number(alpha);
  const safeAlpha = Number.isFinite(requestedAlpha)
    ? Math.min(1, Math.max(0, requestedAlpha))
    : 1;
  const embeddedAlpha = expanded.length === 8
    ? Number.parseInt(expanded.slice(6, 8), 16) / 255
    : 1;
  return `rgba(${red}, ${green}, ${blue}, ${safeAlpha * embeddedAlpha})`;
}
