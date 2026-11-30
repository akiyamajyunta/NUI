import { scaleSubjectLocalResidualToOutput } from '@/fusion/subjectLocalAlign';

describe('subjectLocalAlign', () => {
  it('診断プレビュー座標から出力座標へスケール', () => {
    const out = scaleSubjectLocalResidualToOutput(8, -4, 768, 1024, 768, 1024);
    expect(out.dx).toBeCloseTo(8);
    expect(out.dy).toBeCloseTo(-4);
    const out2 = scaleSubjectLocalResidualToOutput(8, 4, 512, 384, 1024, 768);
    expect(out2.dx).toBeCloseTo(16);
    expect(out2.dy).toBeCloseTo(8);
  });
});