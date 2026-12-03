import { pickSubjectLocalResidualUsingWideWhenStuck } from '@/perf/subjectLocalResidualPick';

describe('pickSubjectLocalResidualUsingWideWhenStuck', () => {
  it('張り付き時は広±16を使う', () => {
    const narrow = { dx: 8, dy: 0, ncc: 0.9, stuckX: true, stuckY: false };
    const wide = { dx: 12, dy: 2, ncc: 0.92, stuckX: false, stuckY: false };
    const pick = pickSubjectLocalResidualUsingWideWhenStuck(narrow, wide);
    expect(pick.usedWide).toBe(true);
    expect(pick.dx).toBe(12);
    expect(pick.dy).toBe(2);
  });

  it('張り付きなしなら±8', () => {
    const narrow = { dx: 3, dy: -1, ncc: 0.95, stuckX: false, stuckY: false };
    const wide = { dx: 4, dy: -1, ncc: 0.94, stuckX: false, stuckY: false };
    const pick = pickSubjectLocalResidualUsingWideWhenStuck(narrow, wide);
    expect(pick.usedWide).toBe(false);
    expect(pick.dx).toBe(3);
    expect(pick.dy).toBe(-1);
  });
});