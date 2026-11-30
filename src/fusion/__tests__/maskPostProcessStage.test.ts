import {
  DEFAULT_MASK_POST_PROCESS_STAGE,
  maskPostProcessForStage,
  nextMaskPostProcessStage,
} from '@/fusion/maskPostProcessStage';

describe('maskPostProcessStage', () => {
  it('既定は段階 C', () => {
    expect(DEFAULT_MASK_POST_PROCESS_STAGE).toBe('C');
    expect(maskPostProcessForStage('C')).toMatchObject({
      holeFillEnabled: false,
      morphCloseEnabled: false,
    });
  });
  it('A→B→C→A', () => {
    expect(nextMaskPostProcessStage('A')).toBe('B');
    expect(nextMaskPostProcessStage('B')).toBe('C');
    expect(nextMaskPostProcessStage('C')).toBe('A');
  });

  it('段階ごとの ON/OFF', () => {
    expect(maskPostProcessForStage('A')).toMatchObject({
      holeFillEnabled: true,
      morphCloseEnabled: true,
      nearFallbackEnabled: true,
    });
    expect(maskPostProcessForStage('B')).toMatchObject({
      holeFillEnabled: true,
      morphCloseEnabled: false,
    });
    expect(maskPostProcessForStage('C')).toMatchObject({
      holeFillEnabled: false,
      morphCloseEnabled: false,
    });
  });
});