import type { DiagnosticReportData } from '@/perf/diagnosticReport';
import {
  buildCaptionLines,
  buildScreenshotFilename,
  formatFilenameTimeHms,
  maskPostConditionBreak,
  wrapCaptionLogicalLine,
  type DiagnosticScreenshotMeta,
} from '@/imaging/diagnosticScreenshotCore';

const base: DiagnosticScreenshotMeta = {
  appVersion: '1126-15',
  captureSerial: 7,
  tabLabel: '合成',
  viewMode: 'result',
  maskConnectedOverride: true,
  maskSilhouetteEnabled: false,
  subjectLocalAlign: false,
  subjectLocalWide16Preview: false,
  noTranslationPreview: true,
  nearFallbackOffPreview: false,
  sharpWindowRadiusPreview: null,
  sharpFarAlignedPreview: false,
  nearMaskExpandPreview: false,
  subjectInteriorNearPreview: false,
  thinLineNearPreview: false,
  nearBias010Preview: false,
  appliedScale: 1.018,
  viewScope: '全体',
  fusionTotalMs: 2340,
  captureTimeHms: '21:06:27',
  switchedAtHms: '21:07:01',
};

const minimalReport = {
  captureMs: 1800,
  captureOrder: 'near_then_far' as const,
  focusVerify: 'OK' as const,
  focusABeforeShot: { executed: true, ms: 400, roi: 'subject' },
  scaleCorrection: {
    appliedScale: 1.018,
    nccBefore: 0.41,
    nccAfter: 0.52,
    nccAtEstimate: 0.51,
    coarseBestScale: 1.02,
    coarseBestNcc: 0.5,
    fineBestScale: 1.018,
    fineBestNcc: 0.52,
    fineAdoptMinNcc: 0.002,
    searchRange: 0.03,
    coarseStep: 0.01,
    fineStep: 0.002,
    ms: 120,
  },
  postScaleTranslation: {
    applied: true,
    appliedDx: 1.2,
    appliedDy: -0.5,
    nccBefore: 0.52,
    nccAfter: 0.54,
    nccGain: 0.02,
    nccAtScaleZeroShift: 0.51,
    bestNcc: 0.54,
    coarseDx: 1,
    coarseDy: 0,
    coarseMs: 30,
    ms: 55,
    coarseLongSide: 960,
    translationRangePx: 8,
    translationStepPx: 1,
    minGain: 0.003,
  },
  localPointAlign: {
    windowPx: 160,
    analysisLongSide: 1280,
    previewW: 1280,
    previewH: 960,
    searchRangePx: 8,
    searchRangeWidePx: 16,
    appliedScale: 1.018,
    globalDx: 1.2,
    globalDy: -0.5,
    subject: { dx: 2, dy: -1, ncc: 0.95, stuckX: true, stuckY: false },
    background: { dx: 0, dy: 0, ncc: 0.88, stuckX: false, stuckY: false },
    subjectWide: { dx: 3, dy: -1, ncc: 0.94, stuckX: false, stuckY: false },
    backgroundWide: { dx: 0, dy: 1, ncc: 0.87, stuckX: false, stuckY: false },
  },
  mask: { mid: 0.4, midAtSubject: 0.3, midAtBackground: 0.1 },
  timings: {
    totalMs: 2340,
    loadMs: 200,
    alignMs: 100,
    maskMs: 300,
    blendMs: 400,
    saveMs: 0,
    maskLowTextureFillMs: 12,
    maskHoleFillMs: 5,
    maskMorphCloseMs: 3,
    maskOverrideMs: 0,
    maskSilhouetteMs: 0,
  },
} as unknown as DiagnosticReportData;

describe('diagnosticScreenshotCore', () => {
  it('キャプションに診断要点と # 連番', () => {
    const lines = buildCaptionLines(base, minimalReport);
    expect(lines[0]).toContain('#07');
    expect(lines[0]).toContain('平行移動なしON');
    expect(lines.some((l) => l.includes('平行移動 適用'))).toBe(true);
    expect(lines.some((l) => l.includes('局所ズレ'))).toBe(true);
    expect(lines.some((l) => l.includes('張付X端'))).toBe(true);
    expect(lines.some((l) => l.includes('マスク混合 全体40.0%'))).toBe(true);
    expect(lines.some((l) => l.includes('撮影1前フォーカス あり'))).toBe(true);
    expect(lines.at(-1)).toContain('JS 1126-15');
  });

  it('連結またはシルエットが動いていれば条件崩れ', () => {
    const broken = {
      ...minimalReport,
      timings: { ...minimalReport.timings!, maskOverrideMs: 4, maskSilhouetteMs: 0 },
    } as DiagnosticReportData;
    expect(maskPostConditionBreak(broken.timings)).toBe(true);
    const lines = buildCaptionLines(base, broken);
    expect(lines[0]).toMatch(/^条件崩れ /);
  });

  it('レポートなしでも組み立て', () => {
    const lines = buildCaptionLines(base, null);
    expect(lines[0]).toContain('#07');
    expect(lines.some((l) => l.includes('局所ズレ —'))).toBe(true);
  });

  it('ファイル名', () => {
    const at = new Date(2026, 10, 27, 21, 6, 27);
    expect(formatFilenameTimeHms(at)).toBe('210627');
    expect(buildScreenshotFilename(base, at)).toBe('1126-15_n07_result_notrans_210627.jpg');
  });

  it('折り返し', () => {
    const long =
      'aaaa / bbbb / cccc / dddd / eeee / ffff / gggg / hhhh / iiii / jjjj / kkkk';
    const wrapped = wrapCaptionLogicalLine(long, 24);
    expect(wrapped.length).toBeGreaterThan(1);
    expect(wrapped.join('')).toContain('aaaa');
  });
});