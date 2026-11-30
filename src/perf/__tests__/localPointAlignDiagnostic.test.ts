import {
  formatLocalPointAlignShortLine,
  LOCAL_ALIGN_SEARCH_RANGE_PX,
  LOCAL_ALIGN_WINDOW_PX,
  type LocalPointAlignDiagnostic,
} from '@/perf/localPointAlignDiag';

describe('localPointAlignDiagnostic', () => {
  it('定数と短縮行', () => {
    expect(LOCAL_ALIGN_SEARCH_RANGE_PX).toBe(8);
    expect(LOCAL_ALIGN_WINDOW_PX).toBe(160);
    const d: LocalPointAlignDiagnostic = {
      windowPx: 160,
      analysisLongSide: 1024,
      appliedScale: 1.02,
      globalDx: 4,
      globalDy: -2,
      previewW: 1024,
      previewH: 768,
      searchRangePx: 8,
      searchRangeWidePx: 16,
      subject: { dx: 8, dy: 0, ncc: 0.91, stuckX: true, stuckY: false },
      background: { dx: -2, dy: 1, ncc: 0.88, stuckX: false, stuckY: false },
      subjectWide: { dx: 10, dy: 1, ncc: 0.915, stuckX: false, stuckY: false },
      backgroundWide: { dx: -3, dy: 2, ncc: 0.885, stuckX: false, stuckY: false },
    };
    const line = formatLocalPointAlignShortLine(d);
    expect(line).toContain('被写体');
    expect(line).toContain('NCC0.910');
    expect(line).toContain('非作業解像度');
    expect(line).toContain('張付X端');
    expect(line).toContain('張付なし');
    expect(line).toContain('[広±16:');
    expect(line).toContain('診断広±16px');
    expect(line).not.toContain('\n');
  });
});