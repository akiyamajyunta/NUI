import { IMAGE_READ_API, IMAGE_READ_BUFFER_NOTE } from '@/imaging/loadImageConstants';
import type { FusionLoadDetail, ImageLoadTiming } from '@/types';

const SLOW_LOAD_MS = 3000;

export function readJsHeapBytes(): number | null {
  const perf = globalThis.performance as { memory?: { usedJSHeapSize?: number } } | undefined;
  const heap = perf?.memory?.usedJSHeapSize;
  if (typeof heap === 'number' && Number.isFinite(heap)) return heap;
  const hermes = (
    globalThis as {
      HermesInternal?: { getInstrumentedStats?: () => { js_heapSize?: number } };
    }
  ).HermesInternal;
  const stats = hermes?.getInstrumentedStats?.();
  if (stats && typeof stats.js_heapSize === 'number' && Number.isFinite(stats.js_heapSize)) {
    return stats.js_heapSize;
  }
  return null;
}

let lastCaptureFinishedAt: number | null = null;

export function markCaptureFinished(): void {
  lastCaptureFinishedAt = performance.now();
}

export function msSinceLastCapture(now = performance.now()): number | null {
  if (lastCaptureFinishedAt == null) return null;
  return now - lastCaptureFinishedAt;
}

export function emptyImageLoadTiming(): ImageLoadTiming {
  return {
    readMs: 0,
    decodeMs: 0,
    orientationMs: 0,
    gpuMs: 0,
    orientationIncludedInDecode: true,
    fileSizeBytes: null,
    readApi: IMAGE_READ_API,
    bufferNote: IMAGE_READ_BUFFER_NOTE,
    repeatReadMs: null,
  };
}

export function emptyNearPreloadDiagnostic(): FusionLoadDetail['nearPreload'] {
  return {
    enabled: false,
    used: false,
    totalMs: null,
    completedBeforeFuse: null,
    estimatedLoadSavedMs: null,
    msFromCaptureToPreloadStart: null,
    msFromCaptureToPreloadComplete: null,
    lastClearReason: 'none',
    consumeState: 'not_attempted',
    consumeHadEntry: false,
    consumeEntryUri: null,
    consumeRequestedUri: null,
    loadError: null,
    unusedReason: null,
    discardSite: null,
    startCount: 0,
  };
}

/** 読み込みが 3 秒を超えたときだけ詳細を残す。閾値以下では何も出さない */
export function logLoadIfSlow(loadMs: number, detail: FusionLoadDetail): void {
  if (loadMs <= SLOW_LOAD_MS) return;
  console.warn('[fusion] load exceeded 3s', {
    loadMs: Math.round(loadMs),
    near: detail.near,
    far: detail.far,
    memoryBeforeBytes: detail.memoryBeforeBytes,
    memoryAfterBytes: detail.memoryAfterBytes,
    msSincePreviousCapture: detail.msSincePreviousCapture,
    msFromCaptureToLoadStart: detail.msFromCaptureToLoadStart,
    nearPreload: detail.nearPreload,
  });
}
