import type { MaskSilhouetteStageMs } from '@/types';

export function formatSilhouetteStageLine(ms: number, stages: MaskSilhouetteStageMs, lowW: number, lowH: number): string {
  const r = (v: number | undefined) => Math.round(v ?? 0);
  return (
    `シルエット ${r(ms)}ms（${lowW}×${lowH} 下${r(stages.down)} 二${r(stages.bin)} 連${r(stages.cc)} ` +
    `cl${r(stages.close)} 穴${r(stages.hole)} 縮${r(stages.shrink)} ぼ${r(stages.blur)} 合成${r(stages.merge)} ` +
    `読${r(stages.readback)} 載${r(stages.upload)}）`
  );
}