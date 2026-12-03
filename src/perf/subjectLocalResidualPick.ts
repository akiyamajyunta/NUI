import type { LocalPointAlignSample } from '@/perf/localPointAlignDiag';

/** ±8 探索が端張り付きなら広±16残差を、そうでなければ ±8 を採用 */
export function pickSubjectLocalResidualUsingWideWhenStuck(
  narrow: LocalPointAlignSample,
  wide: LocalPointAlignSample,
): { dx: number; dy: number; usedWide: boolean } {
  const useWide = narrow.stuckX || narrow.stuckY;
  const src = useWide ? wide : narrow;
  return { dx: src.dx, dy: src.dy, usedWide: useWide };
}