import { fuse, type FuseOptions } from '@/fusion/fuse';
import { writeCacheJpegNamed } from '@/imaging/diagnosticScreenshot';
import {
  buildDiagnosticArtifactFilename,
  type DiagnosticScreenshotMeta,
} from '@/imaging/diagnosticScreenshotCore';
import {
  formatSharpFarAlignCompareClipboard,
  formatSharpFarAlignCompareReport,
} from '@/fusion/sharpFarAlignCompareReport';
import type { CompareRegion } from '@/fusion/sharpFarAlignCompareDiffCore';
import {
  buildSharpFarCompareSheet1,
  buildSharpFarCompareSheet2,
  planSharpFarCompareRegions,
} from '@/fusion/sharpFarAlignCompareSheets';
import { loadImage } from '@/imaging/loadImage';
import { saveCacheUriToGallery } from '@/fusion/exportFullFusion';
import type { FusionParams, FusionResult, NormalizedPoint } from '@/types';

export type SharpFarAlignCompareRun = {
  sharpFarAfterAlign: boolean;
  result: FusionResult;
};

export type RunSharpFarAlignFuseCompareOpts = {
  nearUri: string;
  farUri: string;
  baseParams: FusionParams;
  filenameMeta: DiagnosticScreenshotMeta;
  at: Date;
  fuseOptions: Omit<FuseOptions, 'saveDebug'>;
  subjectPoint: NormalizedPoint;
  shortDiagnosticText: string;
  onProgress?: (label: string) => void;
};

async function saveSheet(
  image: import('@shopify/react-native-skia').SkImage,
  meta: DiagnosticScreenshotMeta,
  at: Date,
  tag: string,
): Promise<string> {
  const basename = buildDiagnosticArtifactFilename(meta, at, tag, 'jpg');
  const cacheUri = await writeCacheJpegNamed(image, basename);
  await saveCacheUriToGallery(cacheUri);
  return cacheUri;
}

/** 設定の fusionParams を変えず、呼び出し時だけ sharpFarAfterAlign を切り替えて本番 fuse×2 */
export async function runSharpFarAlignFuseCompare(
  opts: RunSharpFarAlignFuseCompareOpts,
): Promise<{
  runs: SharpFarAlignCompareRun[];
  sheet1Uri: string;
  sheet2Uri: string;
  regions: CompareRegion[];
  clipboardText: string;
  reportText: string;
}> {
  const flags: [false, true] = [false, true];
  const runs: SharpFarAlignCompareRun[] = [];
  let offImage: import('@shopify/react-native-skia').SkImage | null = null;
  let onImage: import('@shopify/react-native-skia').SkImage | null = null;
  for (const flag of flags) {
    opts.onProgress?.(flag ? '本番合成 ON…' : '本番合成 OFF…');
    const params: FusionParams = { ...opts.baseParams, sharpFarAfterAlign: flag };
    const result = await fuse(
      opts.nearUri,
      opts.farUri,
      params,
      (stage) => opts.onProgress?.(stage),
      undefined,
      {
        ...opts.fuseOptions,
        saveDebug: false,
      },
    );
    const loaded = (await loadImage(result.imageUri)).image;
    if (flag) onImage = loaded;
    else offImage = loaded;
    runs.push({ sharpFarAfterAlign: flag, result });
  }
  if (!offImage || !onImage) throw new Error('比較合成画像がありません');
  opts.onProgress?.('比較シート作成…');
  const regions = planSharpFarCompareRegions(offImage, onImage, opts.subjectPoint);
  const sheet1 = buildSharpFarCompareSheet1(offImage, onImage);
  const sheet2 = buildSharpFarCompareSheet2(offImage, onImage, regions);
  const tag1 = `fuseCompare_sheet1_flagOFF_flagON`;
  const tag2 = `fuseCompare_sheet2_flagOFF_flagON`;
  const [sheet1Uri, sheet2Uri] = await Promise.all([
    saveSheet(sheet1, opts.filenameMeta, opts.at, tag1),
    saveSheet(sheet2, opts.filenameMeta, opts.at, tag2),
  ]);
  const timings = runs.map((r) => ({
    sharpFarAfterAlign: r.sharpFarAfterAlign,
    totalMs: r.result.timings.totalMs,
  }));
  const reportText = formatSharpFarAlignCompareReport(opts.filenameMeta.captureSerial, timings);
  const clipboardText = formatSharpFarAlignCompareClipboard(
    opts.shortDiagnosticText,
    opts.filenameMeta.captureSerial,
    timings,
    regions,
  );
  return { runs, sheet1Uri, sheet2Uri, regions, clipboardText, reportText };
}