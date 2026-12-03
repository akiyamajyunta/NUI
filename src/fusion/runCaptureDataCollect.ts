import { fuse, type FuseOptions } from '@/fusion/fuse';
import { writeCacheJpegNamed } from '@/imaging/diagnosticScreenshot';
import {
  buildDiagnosticArtifactFilename,
  type DiagnosticScreenshotMeta,
} from '@/imaging/diagnosticScreenshotCore';
import { DIAG_NEAR_BIAS_PREVIEW } from '@/config/constants';
import {
  buildCaptureDataCollectSheet1,
  buildCaptureDataCollectSheet2,
} from '@/fusion/captureDataCollectSheets';
import {
  formatCaptureDataCollectClipboard,
  type CaptureCollectRunMeta,
} from '@/fusion/captureDataCollectReport';
import { planCaptureDataCollectRegions } from '@/fusion/captureDataCollectRegions';
import { loadImage } from '@/imaging/loadImage';
import { saveCacheUriToGallery } from '@/fusion/exportFullFusion';
import type { FusionParams, NormalizedPoint } from '@/types';

export type RunCaptureDataCollectOpts = {
  nearUri: string;
  farUri: string;
  baseParams: FusionParams;
  filenameMeta: DiagnosticScreenshotMeta;
  at: Date;
  fuseOptions: Omit<FuseOptions, 'saveDebug'>;
  subjectPoint: NormalizedPoint;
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

const FUSE_VARIANTS: {
  label: string;
  column: CaptureCollectRunMeta['column'];
  params: (base: FusionParams) => FusionParams;
}[] = [
  {
    label: '列1 全OFF',
    column: 'allOff',
    params: (base) => ({ ...base, sharpFarAfterAlign: false }),
  },
  {
    label: '列2 sharpFarAfterAlign ON',
    column: 'sharpFarAfterAlignOn',
    params: (base) => ({ ...base, sharpFarAfterAlign: true }),
  },
  {
    label: `列3 nearBias ${DIAG_NEAR_BIAS_PREVIEW.toFixed(2)}`,
    column: 'nearBias010',
    params: (base) => ({ ...base, sharpFarAfterAlign: false, nearBias: DIAG_NEAR_BIAS_PREVIEW }),
  },
];

/** 設定を変えず、3条件で本番 fuse×3 → シート2枚 */
export async function runCaptureDataCollect(opts: RunCaptureDataCollectOpts): Promise<{
  runs: CaptureCollectRunMeta[];
  sheet1Uri: string;
  sheet2Uri: string;
  clipboardText: string;
}> {
  const fusedImages: import('@shopify/react-native-skia').SkImage[] = [];
  const maskImages: (import('@shopify/react-native-skia').SkImage | null)[] = [];
  const runs: CaptureCollectRunMeta[] = [];
  for (const variant of FUSE_VARIANTS) {
    opts.onProgress?.(`${variant.label} 合成中…`);
    const params = variant.params(opts.baseParams);
    const result = await fuse(
      opts.nearUri,
      opts.farUri,
      params,
      (stage) => opts.onProgress?.(stage),
      undefined,
      {
        ...opts.fuseOptions,
        saveDebug: true,
      },
    );
    const loaded = (await loadImage(result.imageUri)).image;
    fusedImages.push(loaded);
    let maskImg: import('@shopify/react-native-skia').SkImage | null = null;
    if (result.debug?.maskUri) {
      try {
        maskImg = (await loadImage(result.debug.maskUri)).image;
      } catch {
        maskImg = null;
      }
    }
    maskImages.push(maskImg);
    runs.push({
      column: variant.column,
      label: variant.label,
      sharpFarAfterAlign: params.sharpFarAfterAlign,
      nearBias: params.nearBias,
      result,
    });
  }
  const ref = fusedImages[0];
  if (!ref) throw new Error('撮影データ収集の合成画像がありません');
  opts.onProgress?.('比較シート作成…');
  const regions = planCaptureDataCollectRegions(ref.width(), ref.height(), opts.subjectPoint);
  const sheet1 = buildCaptureDataCollectSheet1(fusedImages[0]!, fusedImages[1]!, fusedImages[2]!);
  const sheet2 = buildCaptureDataCollectSheet2(fusedImages, maskImages, regions);
  const tag1 = 'captureCollect_sheet1_3col';
  const tag2 = 'captureCollect_sheet2_3col';
  const [sheet1Uri, sheet2Uri] = await Promise.all([
    saveSheet(sheet1, opts.filenameMeta, opts.at, tag1),
    saveSheet(sheet2, opts.filenameMeta, opts.at, tag2),
  ]);
  const clipboardText = formatCaptureDataCollectClipboard(
    opts.filenameMeta.captureSerial,
    runs,
    regions,
  );
  return { runs, sheet1Uri, sheet2Uri, clipboardText };
}