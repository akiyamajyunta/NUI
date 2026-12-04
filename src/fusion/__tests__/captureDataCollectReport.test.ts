import {
  appendMaskRowOmissionsToClipboard,
  formatCaptureDataCollectClipboard,
} from '@/fusion/captureDataCollectReport';
import type { CaptureCollectRunMeta } from '@/fusion/captureDataCollectReport';

function stubRun(partial: Partial<CaptureCollectRunMeta>): CaptureCollectRunMeta {
  return {
    column: 'allOff',
    label: '列1 全OFF',
    sharpFarAfterAlign: false,
    nearBias: 0.02,
    result: {
      imageUri: 'file:///a.jpg',
      width: 100,
      height: 100,
      timings: {
        totalMs: 1200,
        loadMs: 0,
        alignMs: 0,
        sharpnessMs: 0,
        blendMs: 0,
        encodeMs: 0,
        maskLowTextureFillMs: 0,
        maskHoleFillMs: 0,
        maskMorphCloseMs: 0,
        maskOverrideMs: 0,
        maskSilhouetteMs: 0,
      },
      alignOffset: { dx: 1.5, dy: -2.0 },
      alignEstimatedOffset: { dx: 0, dy: 0 },
      alignOffsetApplied: true,
      alignConfidence: 1,
      alignWarning: false,
      postScaleTranslation: {
        applied: true,
        appliedDx: 3,
        appliedDy: 4,
        nccGain: 0.0012,
        analysisLongSide: 160,
        coarseLongSide: 512,
        translationRangePx: 8,
        translationStepPx: 1,
        fineRadiusPx: 2,
        appliedScale: 1.02,
        coarseDx: 0,
        coarseDy: 0,
        coarseMs: 0,
        bestDx: 3,
        bestDy: 4,
        fineMs: 0,
        dxOutput: 3,
        dyOutput: 4,
        outputWidth: 100,
        outputHeight: 100,
        nccAtScaleZeroShift: 0.9,
        bestNcc: 0.92,
        ms: 10,
        minGain: 0.003,
        nccBefore: 0.9,
        nccAfter: 0.92,
      },
      scaleCorrection: {
        mode: 'estimate',
        estimatedScale: 1.02,
        appliedScale: 1.02,
        nccBefore: 0.8,
        nccAtEstimate: 0.85,
        nccAfter: 0.9,
        fellBack: false,
        minGain: 0.001,
        analysisLongSide: 160,
        coarseLongSide: 512,
        ms: 5,
        coarseMs: 2,
        fineMs: 3,
        coarseTopNcc: [],
        peakSharpness: 0,
        peakSharpnessMin: 0,
        scaleSource: 'coarse',
        fineSkipped: false,
        coarseBestScale: 1.02,
        coarseBestNcc: 0.85,
        fineBestScale: 1.02,
        fineBestNcc: 0.9,
        adoptMin: 1,
        adoptMax: 1.08,
        fineAdoptMinNcc: 0,
      },
    },
    ...partial,
  };
}

describe('formatCaptureDataCollectClipboard', () => {
  it('固定項目名で3列と領域を列挙', () => {
    const text = formatCaptureDataCollectClipboard(
      5,
      [
        stubRun({ label: '列1 sharpFarAfterAlign=OFF(旧既定)', column: 'allOff' }),
        stubRun({
          label: '列2 sharpFarAfterAlign=ON(新既定)',
          column: 'sharpFarAfterAlignOn',
          sharpFarAfterAlign: true,
        }),
        stubRun({
          label: '列3 nearBias 0.10',
          column: 'nearBias010',
          nearBias: 0.1,
        }),
      ],
      [{ id: 'subject', label: '被写体点周辺', x: 1, y: 2, width: 10, height: 12 }],
      [{ slot: '輪郭帯2', reason: '他領域と重複' }],
      {
        subjectBlendNearPixels: 4200,
        subjectBlendNearPercent: 23.3,
        contourCandidateCells: 12,
        contourPickMode: 'near-subject',
        contourModeSwitched: false,
      },
    );
    expect(text).toContain('=== 撮影データ収集 ===');
    expect(text).toContain('#05');
    expect(text).toContain('平行移動適用=あり');
    expect(text).toContain('gain=0.00120');
    expect(text).toContain('被写体ずれ dx=1.50 dy=-2.00');
    expect(text).toContain('被写体点周辺 x=1 y=2 w=10 h=12');
    expect(text).toContain('領域取得失敗(輪郭帯2: 他領域と重複)');
    expect(text).toContain('輪郭帯診断 被写体NEAR成分(R≥0.5)=4200px(23.3%) 境界帯候補格子=12 切替=なし(被写体NEAR)');
    expect(text).toContain('【列1 sharpFarAfterAlign=OFF(旧既定)】');
    expect(text).toContain('【列2 sharpFarAfterAlign=ON(新既定)】');
    expect(text).toContain('sharpFarAfterAlign=ON');
    expect(text).toContain('nearBias=0.100');
  });

  it('マスク行省略を追記', () => {
    const base = formatCaptureDataCollectClipboard(1, [stubRun({})], [], [], null);
    const out = appendMaskRowOmissionsToClipboard(base, [
      { slot: '輪郭帯1', reason: '3列ともマスク未取得' },
    ]);
    expect(out).toContain('マスク行なし(輪郭帯1: 3列ともマスク未取得)');
  });
});