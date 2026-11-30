import { formatSilhouetteStageLine } from '@/fusion/maskSilhouetteDiag';

describe('maskSilhouetteDiag', () => {
  it('段階時間を1行に出す', () => {
    const line = formatSilhouetteStageLine(
      42,
      { down: 1, bin: 1, cc: 2, close: 3, hole: 1, shrink: 1, blur: 1, merge: 4, readback: 20, upload: 8 },
      256,
      170,
    );
    expect(line).toContain('256×170');
    expect(line).toContain('合成4');
    expect(line).not.toContain('\n');
  });
});