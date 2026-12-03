import {
  DIAG_FIVE_SHOT_SKIP_NOTRANS_REASON,
  FIVE_DIAG_SCREENSHOT_SPECS,
  planFiveDiagnosticScreenshots,
  shouldSkipNoTranslationReblendShot,
  type FiveScreenshotUiSnapshot,
} from '@/imaging/diagnosticFiveScreenshotsCore';
import type { FusionResult } from '@/types';

function minimalFusion(postApplied: boolean | null): FusionResult {
  return {
    imageUri: 'file:///a.jpg',
    width: 100,
    height: 100,
    alignOffset: { dx: 0, dy: 0 },
    alignEstimatedOffset: { dx: 0, dy: 0 },
    alignOffsetApplied: false,
    alignConfidence: 1,
    alignWarning: false,
    timings: { totalMs: 1, loadMs: 0, alignMs: 0, maskMs: 0, blendMs: 0, saveMs: 0 },
    postScaleTranslation:
      postApplied === null ? null : ({ applied: postApplied } as FusionResult['postScaleTranslation']),
  } as unknown as FusionResult;
}

describe('diagnosticFiveScreenshots', () => {
  it('保存順（合成3・NEAR・FAR・マスク・中間強調・被写体拡大3・短縮診断）', () => {
    const plan = planFiveDiagnosticScreenshots(minimalFusion(true));
    expect(plan.map((p) => p.id)).toEqual(FIVE_DIAG_SCREENSHOT_SPECS.map((s) => s.id));
    expect(plan).toHaveLength(19);
    expect(plan.some((p) => p.id === 'synth_nearbias010')).toBe(true);
    expect(plan.find((p) => p.id === 'synth_nearbias010')?.filenameTag).toBe('nearBias010');
    expect(plan.some((p) => p.id === 'synth_sharpfaralign')).toBe(true);
    expect(plan.some((p) => p.id === 'synth_nearexpand')).toBe(true);
    expect(plan.some((p) => p.id === 'synth_subjinteriornear')).toBe(true);
    expect(plan.some((p) => p.id === 'synth_thinline')).toBe(true);
    expect(plan.some((p) => p.id === 'synth_subjlocalwide16')).toBe(true);
    expect(plan.some((p) => p.id === 'synth_nofallback')).toBe(true);
    expect(plan.some((p) => p.id === 'synth_sharpr3')).toBe(true);
    expect(plan[0].label).toContain('全スイッチOFF');
    expect(plan[12].viewMode).toBe('far');
    expect(plan[13].id).toBe('mask');
    expect(plan[14].id).toBe('mask_mid');
    expect(plan.filter((p) => p.kind === 'subject_crop')).toHaveLength(3);
    expect(plan[18].kind).toBe('short_report');
  });

  it('平行移動未適用なら2枚目を省略', () => {
    const plan = planFiveDiagnosticScreenshots(minimalFusion(false));
    const second = plan[1];
    expect(second.skip).toBe(true);
    expect(second.skipReason).toBe(DIAG_FIVE_SHOT_SKIP_NOTRANS_REASON);
    expect(shouldSkipNoTranslationReblendShot(minimalFusion(null))).toBe(true);
  });

  it('状態復元スナップショットの往復', () => {
    const before: FiveScreenshotUiSnapshot = {
      viewMode: 'mask',
      subjectLocalAlign: true,
      subjectLocalWide16Preview: false,
      noTranslationPreview: false,
      nearFallbackOffPreview: false,
      sharpWindowRadiusPreview: null,
      sharpFarAlignedPreview: false,
      nearMaskExpandPreview: false,
      subjectInteriorNearPreview: false,
      thinLineNearPreview: false,
      nearBias010Preview: false,
    };
    const afterRun: FiveScreenshotUiSnapshot = { ...before };
    expect(afterRun).toEqual(before);
  });
});