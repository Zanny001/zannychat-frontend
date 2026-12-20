export function getLiveStageTileFrame({ index = 0, count = 1, width, height, layoutMode = 'auto' }) {
  const safeWidth = Math.max(1, Number(width) || 1);
  const safeHeight = Math.max(1, Number(height) || 1);
  const safeCount = Math.max(1, Math.floor(Number(count) || 1));
  const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
  const gap = 8;

  if (layoutMode === 'gallery') {
    const columns = safeCount === 1 ? 1 : safeWidth >= 620 ? 3 : 2;
    const rows = Math.ceil(safeCount / columns);
    const tileWidth = Math.max(1, Math.floor((safeWidth - gap * (columns - 1)) / columns));
    const rowHeight = Math.max(1, Math.floor((safeHeight - gap * (rows - 1)) / rows));
    const tileHeight = Math.max(1, Math.min(rowHeight, Math.floor(tileWidth * 0.5625)));
    const column = safeIndex % columns;
    const row = Math.floor(safeIndex / columns);
    return {
      x: column * (tileWidth + gap),
      y: row * (tileHeight + gap),
      width: tileWidth,
      height: tileHeight,
    };
  }

  if (layoutMode === 'sidebar') {
    const tileWidth = Math.max(1, Math.min(160, Math.floor(safeWidth * 0.34)));
    const availableHeight = Math.max(1, safeHeight - gap * (safeCount - 1));
    const rowHeight = Math.max(1, Math.floor(availableHeight / safeCount));
    const tileHeight = Math.max(1, Math.min(rowHeight, Math.floor(tileWidth * 0.5625)));
    return {
      x: Math.max(0, safeWidth - tileWidth),
      y: safeIndex * (rowHeight + gap),
      width: tileWidth,
      height: tileHeight,
    };
  }

  const columns = safeCount === 1 ? 1 : safeWidth >= 620 ? 3 : 2;
  const rows = Math.ceil(safeCount / columns);
  const maxColumnWidth = Math.max(1, Math.floor((safeWidth - gap * (columns - 1)) / columns));
  const maxRowHeight = Math.max(1, Math.floor((safeHeight - gap * (rows - 1)) / rows));
  const tileHeight = Math.max(1, Math.min(208, maxRowHeight, Math.floor(maxColumnWidth / 0.75)));
  const tileWidth = Math.max(1, Math.min(156, Math.floor(tileHeight * 0.75), maxColumnWidth));
  const column = safeIndex % columns;
  const row = Math.floor(safeIndex / columns);
  return {
    x: Math.max(0, safeWidth - tileWidth - column * (tileWidth + gap)),
    y: Math.max(0, row * (tileHeight + gap)),
    width: tileWidth,
    height: tileHeight,
  };
}
