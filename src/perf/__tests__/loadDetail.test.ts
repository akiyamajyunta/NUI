import { logLoadIfSlow, markCaptureFinished, msSinceLastCapture, readJsHeapBytes } from '@/perf/loadDetail';
import type { FusionLoadDetail } from '@/types';

const detail: FusionLoadDetail = {
  near: {
    readMs: 1,
    decodeMs: 2,
    orientationMs: 0,
    gpuMs: 3,
    orientationIncludedInDecode: true,
    fileSizeBytes: 1024,
    readApi: 'Skia.Data.fromURI',
    bufferNote: 'test',
    repeatReadMs: null,
  },
  far: {
    readMs: 1,
    decodeMs: 2,
    orientationMs: 0,
    gpuMs: 3,
    orientationIncludedInDecode: true,
    fileSizeBytes: 1024,
    readApi: 'Skia.Data.fromURI',
    bufferNote: 'test',
    repeatReadMs: null,
  },
  memoryBeforeBytes: null,
  memoryAfterBytes: null,
  msSincePreviousCapture: null,
  msFromCaptureToLoadStart: null,
  nearPreload: {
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
  },
};

describe('loadDetail', () => {
  it('ヒープが取れなくても null を返す', () => {
    const bytes = readJsHeapBytes();
    expect(bytes === null || typeof bytes === 'number').toBe(true);
  });

  it('撮影完了から経過時間を返す', () => {
    markCaptureFinished();
    const ms = msSinceLastCapture();
    expect(ms).not.toBeNull();
    expect(ms as number).toBeGreaterThanOrEqual(0);
  });

  it('3秒を超えたときだけ詳細ログを出す', () => {
    const spy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    logLoadIfSlow(2999, detail);
    expect(spy).not.toHaveBeenCalled();
    logLoadIfSlow(3001, detail);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toContain('load exceeded 3s');
    spy.mockRestore();
  });
});
