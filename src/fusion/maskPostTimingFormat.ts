import type { FusionTimings } from '@/types';

/** 旧設定比較セル用: マスク後処理の内訳1行 */
export function formatMaskPostBreakdownLine(timings: FusionTimings): string {
  const r = (v: number) => Math.round(v);
  return (
    `後処理 lowTex${r(timings.maskLowTextureFillMs)} 穴${r(timings.maskHoleFillMs)} ` +
    `cl${r(timings.maskMorphCloseMs)} 連${r(timings.maskOverrideMs)} sil${r(timings.maskSilhouetteMs)}ms`
  );
}