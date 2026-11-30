import { loadImage } from '@/imaging/loadImage';
import type { LoadedImageInfo, NearPreloadClearReason, NearPreloadTrace } from '@/types';
import { clearReasonLabel } from '@/imaging/preloadLabels';
import { msSinceLastCapture } from '@/perf/loadDetail';

type PreloadEntry = {
  uri: string;
  startedAt: number;
  completedAt: number | null;
  promise: Promise<LoadedImageInfo>;
};

/** 直近でエントリが消えた理由（次の consume の no_entry 診断用） */
type LastDiscard = {
  site: string;
  atMs: number;
};

let entry: PreloadEntry | null = null;
let lastDiscard: LastDiscard | null = null;
let startCount = 0;

const defaultTrace = (): NearPreloadTrace => ({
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
});

let trace: NearPreloadTrace = defaultTrace();

function normalizePreloadUri(uri: string): string {
  if (uri.startsWith('file://') || uri.startsWith('content://')) {
    return uri;
  }
  return `file://${uri}`;
}

export function getNearPreloadTraceSnapshot(): NearPreloadTrace {
  return { ...trace, startCount };
}

export function describePreloadUnusedReason(
  enabled: boolean,
  used: boolean,
  snap: NearPreloadTrace,
): string | null {
  if (!enabled || used) return null;
  if (snap.discardSite) return `破棄箇所: ${snap.discardSite}`;
  if (snap.lastClearReason !== 'none') {
    return `破棄箇所: ${clearReasonLabel(snap.lastClearReason)}`;
  }
  if (snap.consumeState === 'no_entry') return 'consume時: エントリなし（事前に破棄された可能性）';
  if (snap.consumeState === 'uri_mismatch') return 'consume時: URI不一致';
  if (snap.consumeState === 'load_failed') {
    return `consume時: 読込失敗${snap.loadError ? ` (${snap.loadError})` : ''}`;
  }
  if (snap.consumeState === 'not_attempted') return 'consume未実施';
  return '不明';
}

export function startNearPreload(uri: string, orientation?: unknown): void {
  if (entry) {
    clearNearPreload('superseded');
  }
  const preloadUri = normalizePreloadUri(uri);
  startCount += 1;
  lastDiscard = null;
  trace = defaultTrace();
  trace.startCount = startCount;
  const startedAt = performance.now();
  trace.msFromCaptureToPreloadStart = msSinceLastCapture(startedAt);
  const promise = loadImage(uri, orientation, undefined, { role: 'near' })
    .then((loaded) => {
      if (entry && entry.uri === preloadUri) {
        entry.completedAt = performance.now();
        trace.msFromCaptureToPreloadComplete = msSinceLastCapture(entry.completedAt);
      }
      return loaded;
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      trace.loadError = msg;
      throw err;
    });
  entry = { uri: preloadUri, startedAt, completedAt: null, promise };
  void promise;
}

export type ConsumedNearPreload = {
  loaded: LoadedImageInfo;
  totalMs: number;
  completedBeforeFuse: boolean;
};

export async function consumeNearPreload(
  uri: string,
  fuseLoadStartAt: number,
): Promise<ConsumedNearPreload | null> {
  trace.consumeRequestedUri = uri;
  trace.consumeHadEntry = entry != null;
  trace.consumeEntryUri = entry?.uri ?? null;
  trace.startCount = startCount;

  if (!entry) {
    trace.consumeState = 'no_entry';
    if (lastDiscard) {
      trace.discardSite = lastDiscard.site;
      trace.unusedReason = `破棄箇所: ${lastDiscard.site}`;
    } else {
      trace.discardSite = null;
      trace.unusedReason = describePreloadUnusedReason(true, false, trace);
    }
    return null;
  }
  const wanted = normalizePreloadUri(uri);
  if (entry.uri !== wanted) {
    trace.consumeState = 'uri_mismatch';
    trace.unusedReason = describePreloadUnusedReason(true, false, trace);
    return null;
  }

  const { promise, startedAt } = entry;
  try {
    const loaded = await promise;
    const completedAt = entry.completedAt ?? performance.now();
    const totalMs = completedAt - startedAt;
    const completedBeforeFuse = completedAt <= fuseLoadStartAt;
    entry = null;
    lastDiscard = { site: '合成で消費', atMs: performance.now() };
    trace.consumeState = 'consumed';
    trace.unusedReason = null;
    trace.discardSite = null;
    return { loaded, totalMs, completedBeforeFuse };
  } catch (err: unknown) {
    trace.consumeState = 'load_failed';
    trace.loadError = err instanceof Error ? err.message : String(err);
    lastDiscard = { site: `読込失敗: ${trace.loadError}`, atMs: performance.now() };
    trace.discardSite = lastDiscard.site;
    trace.unusedReason = describePreloadUnusedReason(true, false, trace);
    entry = null;
    throw err;
  }
}

export function clearNearPreload(reason: NearPreloadClearReason = 'none'): void {
  const site = clearReasonLabel(reason);
  if (entry) {
    trace.lastClearReason = reason;
    lastDiscard = { site, atMs: performance.now() };
    trace.discardSite = site;
    if (reason !== 'none') {
      trace.unusedReason = `破棄箇所: ${site}`;
    }
  }
  entry = null;
}
