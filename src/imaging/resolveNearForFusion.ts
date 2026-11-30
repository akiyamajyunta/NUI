import { consumeNearPreload } from '@/imaging/nearPreload';
import { loadImage } from '@/imaging/loadImage';
import type { LoadedImageInfo } from '@/types';

export type ResolveNearForFusionResult = {
  loaded: LoadedImageInfo;
  preloadUsed: boolean;
  preloadTotalMs: number | null;
  preloadCompletedBeforeFuse: boolean | null;
};

/** 合成時の NEAR 読込（プリロード再利用または通常読込） */
export async function resolveNearForFusion(
  nearUri: string,
  fuseLoadStartAt: number,
  preloadEnabled: boolean,
  orientation?: unknown,
): Promise<ResolveNearForFusionResult> {
  const loadOpts = { role: 'near' as const, measureRepeatRead: true };
  if (!preloadEnabled) {
    return {
      loaded: await loadImage(nearUri, orientation, undefined, loadOpts),
      preloadUsed: false,
      preloadTotalMs: null,
      preloadCompletedBeforeFuse: null,
    };
  }
  try {
    const consumed = await consumeNearPreload(nearUri, fuseLoadStartAt);
    if (consumed) {
      return {
        loaded: consumed.loaded,
        preloadUsed: true,
        preloadTotalMs: consumed.totalMs,
        preloadCompletedBeforeFuse: consumed.completedBeforeFuse,
      };
    }
  } catch {
  }
  return {
    loaded: await loadImage(nearUri, orientation, undefined, loadOpts),
    preloadUsed: false,
    preloadTotalMs: null,
    preloadCompletedBeforeFuse: null,
  };
}