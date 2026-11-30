import { fuse } from '@/fusion/fuse';
import { MASK_LEGACY_COMPARE_PRESETS } from '@/config/maskLegacyComparePresets';
import { DEFAULT_FUSION_PARAMS } from '@/config/constants';
import { runMaskLegacyCompare } from '@/fusion/runMaskLegacyCompare';
import type { FusionResult } from '@/types';

jest.mock('@/fusion/fuse', () => ({ fuse: jest.fn() }));
jest.mock('@/imaging/loadImage', () => ({
  loadImage: jest.fn(async () => ({ image: { readPixels: () => null, width: () => 1, height: () => 1 } })),
}));
jest.mock('@/perf/fusionDiagnostics', () => ({
  maskBucketStatsFromImage: () => ({ midAtSubject: 0.2 }),
}));

const stubResult = (): FusionResult =>
  ({
    imageUri: 'file://stub',
    width: 100,
    height: 100,
    timings: {
      loadMs: 0,
      alignMs: 0,
      sharpnessMs: 0,
      blendMs: 0,
      encodeMs: 0,
      totalMs: 100,
      maskLowTextureFillMs: 1,
      maskHoleFillMs: 2,
      maskMorphCloseMs: 3,
      maskOverrideMs: 4,
      maskSilhouetteMs: 5,
    },
    alignOffset: { dx: 0, dy: 0 },
    alignEstimatedOffset: { dx: 0, dy: 0 },
    alignOffsetApplied: false,
    alignConfidence: 0,
    alignWarning: false,
    debug: { maskUri: 'file://mask' },
  }) as FusionResult;

describe('runMaskLegacyCompare', () => {
  beforeEach(() => {
    jest.mocked(fuse).mockReset();
    jest.mocked(fuse).mockImplementation(async () => stubResult());
  });

  it('各 preset で subjectPoint と maskPostProcessRuntime を fuse に渡す', async () => {
    const subjectPoint = { x: 0.42, y: 0.38 };
    await runMaskLegacyCompare({
      nearUri: 'n',
      farUri: 'f',
      baseParams: DEFAULT_FUSION_PARAMS,
      outputLongSide: 1024,
      subjectPoint,
      fuseOptions: { orientation: 'up' },
    });
    expect(fuse).toHaveBeenCalledTimes(4);
    const silCall = jest.mocked(fuse).mock.calls[3];
    expect(silCall[2].maskSilhouetteEnabled).toBe(true);
    expect(silCall[5]?.subjectPoint).toEqual(subjectPoint);
    expect(silCall[5]?.maskPostProcessRuntime).toEqual(
      MASK_LEGACY_COMPARE_PRESETS[3].maskPostProcessRuntime,
    );
  });
});