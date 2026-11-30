import { breakdownToPercent, formatFloodRejectShortLine } from '@/fusion/floodFillDiag';

describe('floodFillDiag', () => {
  it('formatFloodRejectShortLine は1行に割合を列挙', () => {
    const pct = breakdownToPercent({
      diskPixels: 100,
      flooded: 40,
      already: 5,
      distance: 10,
      color: 15,
      farSharp: 20,
      nearSharp: 8,
      unreachable: 2,
    });
    const line = formatFloodRejectShortLine(pct);
    expect(line).not.toContain('\n');
    expect(line).toContain('塗り40.0%');
    expect(line).toContain('FAR尖20.0%');
  });
});