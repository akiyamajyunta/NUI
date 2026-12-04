import { fuse, type FuseOptions } from '@/fusion/fuse';
import { writeCacheJpegNamed } from '@/imaging/diagnosticScreenshot';
import {
  buildDiagnosticArtifactFilename,
  type DiagnosticScreenshotMeta,
} from '@/imaging/diagnosticScreenshotCore';
import { DIAG_NEAR_BIAS_PREVIEW, PREVIEW_FUSION_LONG_SIDE } from '@/config/constants';
import { buildResolutionCompareAssets } from '@/fusion/captureDataCollectResolutionPass';
import {
  buildCaptureDataCollectSheet1,
  buildCaptureDataCollectSheet2,
} from '@/fusion/captureDataCollectSheets';
import {
  appendMaskRowOmissionsToClipboard,
  formatCaptureDataCollectClipboard,
  type CaptureCollectRunMeta,
} from '@/fusion/captureDataCollectReport';
import { collectMaskRowOmissions } from '@/fusion/captureDataCollectSheets';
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
    label: '列1 sharpFarAfterAlign=OFF(旧既定)',
    column: 'allOff',
    params: (base) => ({ ...base, sharpFarAfterAlign: false }),
  },
  {
    label: '列2 sharpFarAfterAlign=ON(新既定)',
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
  sheet3Uri: string | null;
  clipboardText: string;
}> {
  const fusedImages: import('@shopify/react-native-skia').SkImage[] = [];
  const maskImages: (import('@shopify/react-native-skia').SkImage | null)[] = [];
  let sharpNearCol0: import('@shopify/react-native-skia').SkImage | null = null;
  let sharpFarCol0: import('@shopify/react-native-skia').SkImage | null = null;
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
    if (variant.column === 'allOff') {
      if (result.debug?.sharpNearUri) {
        try {
          sharpNearCol0 = (await loadImage(result.debug.sharpNearUri)).image;
        } catch {
          sharpNearCol0 = null;
        }
      }
      if (result.debug?.sharpFarUri) {
        try {
          sharpFarCol0 = (await loadImage(result.debug.sharpFarUri)).image;
        } catch {
          sharpFarCol0 = null;
        }
      }
    }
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
  const plan = planCaptureDataCollectRegions({
    imgW: ref.width(),
    imgH: ref.height(),
    subjectPoint: opts.subjectPoint,
    maskCol0: maskImages[0] ?? null,
    sharpNearCol0,
    sharpFarCol0,
    fusedCol0: fusedImages[0]!,
    fusedCol1: fusedImages[1]!,
    fusedCol2: fusedImages[2]!,
  });
  const sheet1 = buildCaptureDataCollectSheet1(fusedImages[0]!, fusedImages[1]!, fusedImages[2]!);
  const sheet2 = buildCaptureDataCollectSheet2(fusedImages, maskImages, plan.regions);
  const tag1 = 'captureCollect_sheet1_3col';
  const tag2 = 'captureCollect_sheet2_3col';
  const [sheet1Uri, sheet2Uri] = await Promise.all([
    saveSheet(sheet1, opts.filenameMeta, opts.at, tag1),
    saveSheet(sheet2, opts.filenameMeta, opts.at, tag2),
  ]);
  const maskRowOmissions = collectMaskRowOmissions(plan.regions, maskImages);
  let clipboardText = appendMaskRowOmissionsToClipboard(
    formatCaptureDataCollectClipboard(
      opts.filenameMeta.captureSerial,
      runs,
      plan.regions,
      plan.failures,
      plan.contourDiagnostics,
    ),
    maskRowOmissions,
  );

  let sheet3Uri: string | null = null;
  const resolutionLines: string[] = [];
  try {
    opts.onProgress?.('解像度比較 プレビュー合成…');
    const prodParams = { ...opts.baseParams, sharpFarAfterAlign: true as const };
    const fuseOpts = { ...opts.fuseOptions, saveDebug: true as const };
    const previewFuse = await fuse(
      opts.nearUri,
      opts.farUri,
      prodParams,
      (stage) => opts.onProgress?.(`解像度比較 プレビュー ${stage}`),
      PREVIEW_FUSION_LONG_SIDE,
      fuseOpts,
    );
    opts.onProgress?.('解像度比較 フル合成…');
    const fullFuse = await fuse(
      opts.nearUri,
      opts.farUri,
      prodParams,
      (stage) => opts.onProgress?.(`解像度比較 フル ${stage}`),
      undefined,
      fuseOpts,
    );
    opts.onProgress?.('解像度比較 フル maskBlurScaleByRes=ON…');
    const fullBlurScaleParams = { ...prodParams, maskBlurScaleByRes: true as const };
    const fullFuseMaskBlurScale = await fuse(
      opts.nearUri,
      opts.farUri,
      fullBlurScaleParams,
      (stage) => opts.onProgress?.(`解像度比較 フルぼかし換算 ${stage}`),
      undefined,
      fuseOpts,
    );
    const need = (uri: string | undefined, label: string) => {
      if (!uri) throw new Error(`${label}なし`);
      return loadImage(uri);
    };
    const [previewFused, previewMask, previewNear, previewFar, fullFused, fullMask, fullNear, fullFar, fullFusedBlurScale, fullMaskBlurScale] =
      await Promise.all([
        need(previewFuse.imageUri, 'プレビュー合成'),
        need(previewFuse.debug?.maskUri, 'プレビューマスク'),
        need(previewFuse.debug?.nearUri, 'プレビューNEAR'),
        need(previewFuse.debug?.farUri, 'プレビューFAR'),
        need(fullFuse.imageUri, 'フル合成'),
        need(fullFuse.debug?.maskUri, 'フルマスク'),
        need(fullFuse.debug?.nearUri, 'フルNEAR'),
        need(fullFuse.debug?.farUri, 'フルFAR'),
        need(fullFuseMaskBlurScale.imageUri, 'フルmaskBlurScale合成'),
        need(fullFuseMaskBlurScale.debug?.maskUri, 'フルmaskBlurScaleマスク'),
      ]);
    const compare = buildResolutionCompareAssets({
      previewFused: previewFused.image,
      previewMask: previewMask.image,
      previewNear: previewNear.image,
      previewFar: previewFar.image,
      previewResult: previewFuse,
      fullFused: fullFused.image,
      fullMask: fullMask.image,
      fullNear: fullNear.image,
      fullFar: fullFar.image,
      fullResult: fullFuse,
      fullFusedMaskBlurScale: fullFusedBlurScale.image,
      fullMaskBlurScale: fullMaskBlurScale.image,
      fullResultMaskBlurScale: fullFuseMaskBlurScale,
      subjectPoint: opts.subjectPoint,
    });
    resolutionLines.push(...compare.lines);
    if (compare.sheet) {
      sheet3Uri = await saveSheet(compare.sheet, opts.filenameMeta, opts.at, 'captureCollect_sheet3_res');
    }
    for (const crop of compare.crops) {
      await saveSheet(crop.image, opts.filenameMeta, opts.at, crop.tag);
    }
  } catch (e) {
    const reason = e instanceof Error ? e.message : '解像度比較失敗';
    resolutionLines.push('【解像度比較 sharpFarAfterAlign=ON】', `解像度比較失敗(${reason})`);
  }
  if (resolutionLines.length > 0) {
    clipboardText = `${clipboardText}\n${resolutionLines.join('\n')}`;
  }
  return { runs, sheet1Uri, sheet2Uri, sheet3Uri, clipboardText };
}