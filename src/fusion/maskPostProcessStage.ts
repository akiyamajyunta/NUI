import { MASK_FILL_FALLBACK } from '@/config/constants';

export type MaskPostProcessStage = 'A' | 'B' | 'C';

/** 既定のマスク後処理段階（穴埋め OFF・closing OFF） */
export const DEFAULT_MASK_POST_PROCESS_STAGE: MaskPostProcessStage = 'C';

export type MaskPostProcessRuntime = {
  stage: MaskPostProcessStage;
  holeFillEnabled: boolean;
  morphCloseEnabled: boolean;
  nearFallbackEnabled: boolean;
};

export const MASK_POST_STAGE_BUTTON_LABEL: Record<MaskPostProcessStage, string> = {
  A: 'マスク後処理: 段階A（全ON）',
  B: 'マスク後処理: 段階B（closing OFF）',
  C: 'マスク後処理: 段階C（穴埋め・closing OFF）',
};

export function maskPostProcessForStage(stage: MaskPostProcessStage): MaskPostProcessRuntime {
  switch (stage) {
    case 'A':
      return {
        stage: 'A',
        holeFillEnabled: true,
        morphCloseEnabled: true,
        nearFallbackEnabled: true,
      };
    case 'B':
      return {
        stage: 'B',
        holeFillEnabled: true,
        morphCloseEnabled: false,
        nearFallbackEnabled: true,
      };
    case 'C':
      return {
        stage: 'C',
        holeFillEnabled: false,
        morphCloseEnabled: false,
        nearFallbackEnabled: true,
      };
    default: {
      const _exhaustive: never = stage;
      return _exhaustive;
    }
  }
}

export function nextMaskPostProcessStage(stage: MaskPostProcessStage): MaskPostProcessStage {
  if (stage === 'A') return 'B';
  if (stage === 'B') return 'C';
  return 'A';
}

export function fillFallbackForRuntime(runtime: MaskPostProcessRuntime): number {
  return runtime.nearFallbackEnabled ? MASK_FILL_FALLBACK : 0;
}