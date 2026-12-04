import {
  AlphaType,
  ColorType,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import type {
  FusionLoadDetail,
  FusionParams,
  FusionResult,
  MaskDiagnostics,
  MaskOverrideReport,
  MaskSilhouetteReport,
  NormalizedPoint,
  PostScaleTranslationProbe,
  ScaleCorrectionReport,
} from '@/types';
import { loadImage } from '@/imaging/loadImage';
import { resizeSkImage } from '@/imaging/downscale';
import { fitLongSide } from '@/imaging/fitLongSide';
import { fusionPixelSize } from '@/imaging/fusionOutputSize';
import { encodeToCacheJpeg } from '@/imaging/saveImage';
import { colorCorrectionFromMeans, IDENTITY_COLOR } from '@/imaging/colorStats';
import { readRgbMeans, readGrayFromSkImage } from '@/imaging/imagePixels';
import { computePsnr } from '@/perf/psnr';
import { buildSharpnessMap, blurSingleChannel } from '@/fusion/sharpness';
import {
  type FarSharpAlignGeometry,
  warpFarToNearWorkGrid,
} from '@/fusion/diagnosticWarpFarForSharpness';
import {
  boxBlurGray,
  estimateAppliedScale,
  finalizeScaleEstimate,
  runCoarseScaleSearch,
  type GrayScalePair,
  SCALE_ADOPT_MAX_DEFAULT,
  SCALE_ADOPT_MIN_DEFAULT,
  SCALE_DIAG_BLUR_RADIUS_PX,
  SCALE_COARSE_LONG_SIDE,
  SCALE_ESTIMATE_LONG_SIDE,
  SCALE_FINE_ADOPT_MIN_NCC,
  SCALE_MIN_GAIN,
} from '@/perf/alignScaleDiagnosticCore';
import {
  emptyImageLoadTiming,
  logLoadIfSlow,
  msSinceLastCapture,
  readJsHeapBytes,
  emptyNearPreloadDiagnostic,
} from '@/perf/loadDetail';
import {
  describePreloadUnusedReason,
  getNearPreloadTraceSnapshot,
} from '@/imaging/nearPreload';
import { resolveNearForFusion } from '@/imaging/resolveNearForFusion';
import { searchPostScaleTranslation } from '@/perf/postScaleTranslation';
import { maskDiagnosticsFromEncoded } from '@/fusion/maskCore';
import { fillSmallHolesInMask } from '@/fusion/maskHoleFill';
import { morphCloseMask } from '@/fusion/maskMorphClose';
import { applyMaskOverride } from '@/fusion/maskOverride';
import { applyMaskSilhouetteInterior } from '@/fusion/maskSilhouette';
import { renderMaskThroughFill } from '@/fusion/maskRenderStages';
import { blendImages } from '@/fusion/blendPass';
import { effectiveMaskBlurRadius } from '@/fusion/maskBlurScale';
import {
  DEFAULT_MASK_POST_PROCESS_STAGE,
  maskPostProcessForStage,
  type MaskPostProcessRuntime,
  type MaskPostProcessStage,
} from '@/fusion/maskPostProcessStage';
import { logError } from '@/util/log';

export type FuseProgress = (stage: string) => void;

export type FuseOptions = {
  manualMask?: import('@shopify/react-native-skia').SkImage;
  referenceUriForPsnr?: string;
  saveDebug?: boolean;
  /** 診断: 全画素で NEAR または FAR のみを選択 */
  forceMask?: 'near' | 'far';
  /** 表示向きの被写体点。拡大率の除外円に使う */
  subjectPoint?: NormalizedPoint;
  /**
   * 撮影時の left/right など。画素の回転には使わない。
   * Skia が EXIF を適用済みで、ここから角度を足すと二重回転になる。
   */
  orientation?: unknown;
  /** 撮影後に NEAR を事前読込済みなら合成で再利用 */
  preloadNearBeforeFusion?: boolean;
  /** マスク後処理の切り分け段階（未指定時は既定 C） */
  maskPostProcess?: MaskPostProcessStage;
  /** 段階より優先（旧設定比較など診断専用） */
  maskPostProcessRuntime?: MaskPostProcessRuntime;
};

function makeUniformMask(w: number, h: number, value: number): SkImage {
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) throw new Error('uniform mask surface failed');
  const canvas = surface.getCanvas();
  const paint = Skia.Paint();
  paint.setColor(value >= 0.5 ? Skia.Color('#FFFFFF') : Skia.Color('#000000'));
  canvas.drawRect(Skia.XYWHRect(0, 0, w, h), paint);
  const img = surface.makeImageSnapshot();
  surface.dispose();
  return img;
}

/** 診断用: 鮮鋭度マップ S_near・S_far と正規化差 d の値域 */
function readMaskDiagnostics(sharpNear: SkImage, sharpFar: SkImage): MaskDiagnostics | undefined {
  const w = sharpNear.width();
  const h = sharpNear.height();
  const info = {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  };
  const nearBytes = sharpNear.readPixels(0, 0, info);
  const farBytes = sharpFar.readPixels(0, 0, info);
  if (!nearBytes || !farBytes) return undefined;
  return maskDiagnosticsFromEncoded(nearBytes, farBytes, w * h, 4);
}

type MaskPostTimings = Pick<
  import('@/types').FusionTimings,
  'maskLowTextureFillMs' | 'maskHoleFillMs' | 'maskMorphCloseMs' | 'maskOverrideMs' | 'maskSilhouetteMs'
>;

function farWorkForSharpnessMap(
  farWork: SkImage,
  workW: number,
  workH: number,
  params: FusionParams,
  geom: FarSharpAlignGeometry,
): SkImage {
  if (!params.sharpFarAfterAlign) return farWork;
  return warpFarToNearWorkGrid(farWork, workW, workH, geom);
}

function renderMask(
  sharpNear: SkImage,
  sharpFar: SkImage,
  nearWork: SkImage,
  farWork: SkImage,
  params: FusionParams,
  maskRuntime: MaskPostProcessRuntime,
  outputWidth: number,
  outputHeight: number,
  subjectPoint?: NormalizedPoint,
): {
  mask: SkImage;
  post: MaskPostTimings;
  override: MaskOverrideReport | null;
  silhouette: MaskSilhouetteReport | null;
  maskBlurSigmaWork: number | null;
} {
  const post: MaskPostTimings = {
    maskLowTextureFillMs: 0,
    maskHoleFillMs: 0,
    maskMorphCloseMs: 0,
    maskOverrideMs: 0,
    maskSilhouetteMs: 0,
  };
  const { mask: filled, raw, fillMs } = renderMaskThroughFill(sharpNear, sharpFar, params, maskRuntime);
  post.maskLowTextureFillMs = fillMs;
  let mask = filled;
  let override: MaskOverrideReport | null = null;
  if (params.maskConnectedOverride && subjectPoint) {
    const applied = applyMaskOverride(
      mask,
      nearWork,
      farWork,
      sharpNear,
      sharpFar,
      raw,
      subjectPoint,
      params,
    );
    mask = applied.mask;
    override = {
      ms: applied.report.ms,
      overrideRatio: applied.report.overrideRatio,
      floodCount: applied.report.floodCount,
      colorFixCount: applied.report.colorFixCount,
      floodRejectPct: applied.report.floodRejectPct,
    };
    post.maskOverrideMs = applied.report.ms;
  }

  let silhouette: MaskSilhouetteReport | null = null;
  if (params.maskSilhouetteEnabled && subjectPoint) {
    const sil = applyMaskSilhouetteInterior(mask, subjectPoint, params);
    mask = sil.mask;
    silhouette = sil.report;
    post.maskSilhouetteMs = sil.report.ms;
  }

  const maskBlurSigmaWork = effectiveMaskBlurRadius(params, outputWidth, outputHeight);
  if (maskBlurSigmaWork > 0) {
    mask = blurSingleChannel(mask, maskBlurSigmaWork);
  }
  if (maskRuntime.holeFillEnabled) {
    const tHole = performance.now();
    mask = fillSmallHolesInMask(mask);
    post.maskHoleFillMs = performance.now() - tHole;
  }
  if (maskRuntime.morphCloseEnabled) {
    const tClose = performance.now();
    mask = morphCloseMask(mask);
    post.maskMorphCloseMs = performance.now() - tClose;
  }
  return { mask, post, override, silhouette, maskBlurSigmaWork: maskBlurSigmaWork > 0 ? maskBlurSigmaWork : null };
}

function grayPairAtLongSide(
  nearImg: SkImage,
  farImg: SkImage,
  outW: number,
  outH: number,
  longSide: number,
): GrayScalePair {
  const size = fitLongSide(outW, outH, longSide);
  let grayNear = readGrayFromSkImage(nearImg, longSide);
  let grayFar = readGrayFromSkImage(farImg, longSide);
  grayNear = boxBlurGray(grayNear, size.width, size.height, SCALE_DIAG_BLUR_RADIUS_PX);
  grayFar = boxBlurGray(grayFar, size.width, size.height, SCALE_DIAG_BLUR_RADIUS_PX);
  return { grayNear, grayFar, w: size.width, h: size.height };
}

export async function fuse(
  nearUri: string,
  farUri: string,
  params: FusionParams,
  onProgress?: FuseProgress,
  outputLongSide?: number,
  options?: FuseOptions,
): Promise<FusionResult> {
  const maskPostProcess =
    options?.maskPostProcessRuntime ??
    maskPostProcessForStage(options?.maskPostProcess ?? DEFAULT_MASK_POST_PROCESS_STAGE);
  const t0 = performance.now();
  let loadMs = 0;
  let alignMs = 0;
  let sharpnessMs = 0;
  let blendMs = 0;
  let encodeMs = 0;

  onProgress?.('読込');
  const tLoad = performance.now();
  const fuseLoadStartAt = tLoad;
  const memoryBeforeBytes = readJsHeapBytes();
  const msFromCaptureToLoadStart = msSinceLastCapture(fuseLoadStartAt);
  const msSincePreviousCapture = msFromCaptureToLoadStart;
  const preloadEnabled = options?.preloadNearBeforeFusion === true;
  const nearPreload = emptyNearPreloadDiagnostic();
  nearPreload.enabled = preloadEnabled;

  // loadImage の内部ステージ名（decode/ready）は画面に出さない
  const nearResolve = await resolveNearForFusion(
    nearUri,
    fuseLoadStartAt,
    preloadEnabled,
    options?.orientation,
  );
  const nearLoaded = nearResolve.loaded;
  const preloadTrace = getNearPreloadTraceSnapshot();
  Object.assign(nearPreload, preloadTrace);
  if (!preloadEnabled) {
    nearPreload.consumeState = 'disabled';
  } else if (nearResolve.preloadUsed) {
    nearPreload.used = true;
    nearPreload.totalMs = nearResolve.preloadTotalMs;
    nearPreload.completedBeforeFuse = nearResolve.preloadCompletedBeforeFuse;
    if (nearResolve.preloadCompletedBeforeFuse) {
      nearPreload.estimatedLoadSavedMs = nearLoaded.loadTiming?.readMs ?? null;
    }
    nearPreload.unusedReason = null;
  } else {
    nearPreload.unusedReason =
      describePreloadUnusedReason(true, false, preloadTrace) ?? preloadTrace.unusedReason;
  }
  const farLoaded = await loadImage(farUri, undefined, undefined, { role: 'far' });
  const memoryAfterBytes = readJsHeapBytes();
  loadMs = performance.now() - tLoad;
  const loadDetail: FusionLoadDetail = {
    near: nearLoaded.loadTiming ?? emptyImageLoadTiming(),
    far: farLoaded.loadTiming ?? emptyImageLoadTiming(),
    memoryBeforeBytes,
    memoryAfterBytes,
    msSincePreviousCapture,
    msFromCaptureToLoadStart,
    nearPreload,
  };
  logLoadIfSlow(loadMs, loadDetail);

  if (nearLoaded.orientation !== farLoaded.orientation) {
    throw new Error('2枚の向きが一致しません');
  }

  let nearImg = nearLoaded.image;
  let farImg = farLoaded.image;
  let outW = nearLoaded.width;
  let outH = nearLoaded.height;

  const capped = fusionPixelSize(outW, outH, outputLongSide);
  if (capped.width !== outW || capped.height !== outH) {
    nearImg = resizeSkImage(nearImg, capped.width, capped.height);
    farImg = resizeSkImage(farImg, capped.width, capped.height);
    outW = capped.width;
    outH = capped.height;
  }

  const alignOffset = { dx: 0, dy: 0 };
  const alignEstimatedOffset = { dx: 0, dy: 0 };
  const alignOffsetApplied = false;
  const alignConfidence = 1;
  const alignWarning = false;
  let scaleCorrection: ScaleCorrectionReport = {
    mode: params.scaleMode ?? 'estimate',
    estimatedScale: 1,
    appliedScale: 1,
    nccBefore: 0,
    nccAtEstimate: 0,
    nccAfter: 0,
    fellBack: false,
    minGain: params.scaleMinGain ?? SCALE_MIN_GAIN,
    analysisLongSide: SCALE_ESTIMATE_LONG_SIDE,
    coarseLongSide: SCALE_COARSE_LONG_SIDE,
    ms: 0,
    coarseMs: 0,
    fineMs: 0,
    coarseTopNcc: [],
    peakSharpness: 0,
    peakSharpnessMin: 0.005,
    scaleSource: 'fixed',
    fineSkipped: false,
    coarseBestScale: 1,
    coarseBestNcc: 0,
    fineBestScale: null,
    fineBestNcc: null,
    adoptMin: SCALE_ADOPT_MIN_DEFAULT,
    adoptMax: SCALE_ADOPT_MAX_DEFAULT,
    fineAdoptMinNcc: SCALE_FINE_ADOPT_MIN_NCC,
  };
  const subjectDisplay = options?.subjectPoint ?? { x: 0.5, y: 0.45 };
  let coarsePair: GrayScalePair | null = null;
  let finePair: GrayScalePair | null = null;
  if (scaleCorrection.mode !== 'off') {
    onProgress?.('拡大率');
    coarsePair = grayPairAtLongSide(nearImg, farImg, outW, outH, SCALE_COARSE_LONG_SIDE);
    finePair = grayPairAtLongSide(nearImg, farImg, outW, outH, SCALE_ESTIMATE_LONG_SIDE);
    const tScale = performance.now();
    const fixedScale = params.scaleFixed;
    const minGain = params.scaleMinGain ?? SCALE_MIN_GAIN;
    const adoptMin = params.scaleAdoptMin ?? SCALE_ADOPT_MIN_DEFAULT;
    const adoptMax = params.scaleAdoptMax ?? SCALE_ADOPT_MAX_DEFAULT;
    const finalizeOpts = {
      adoptMin,
      adoptMax,
      fixedScale,
      fineAdoptMinNcc: SCALE_FINE_ADOPT_MIN_NCC,
      minGain,
    };
    let est;
    if (scaleCorrection.mode === 'estimate') {
      const coarseResult = runCoarseScaleSearch(coarsePair, subjectDisplay);
      const fineForScale =
        coarseResult.coarseBest.scale >= adoptMin && coarseResult.coarseBest.scale <= adoptMax
          ? finePair
          : null;
      est = finalizeScaleEstimate(
        coarseResult,
        coarsePair,
        fineForScale,
        subjectDisplay,
        finalizeOpts,
        tScale,
      );
    } else {
      est = estimateAppliedScale(
        coarsePair,
        null,
        subjectDisplay,
        scaleCorrection.mode,
        fixedScale,
        minGain,
      );
    }
    scaleCorrection = { mode: scaleCorrection.mode, ...est };
    alignMs = est.ms;
  }
  const farScale = scaleCorrection.appliedScale;
  let postScaleTranslation: PostScaleTranslationProbe | null = null;
  if (scaleCorrection.mode !== 'off' && coarsePair && finePair) {
    postScaleTranslation = searchPostScaleTranslation({
      coarse: coarsePair,
      fine: finePair,
      subjectDisplay,
      appliedScale: farScale,
      outputWidth: outW,
      outputHeight: outH,
      minGain: params.translationMinGain ?? 0.003,
    });
    alignMs += postScaleTranslation.ms;
  }

  const work = fitLongSide(outW, outH, params.workLongSide);
  const nearWork = resizeSkImage(nearImg, work.width, work.height);
  const farWork = resizeSkImage(farImg, work.width, work.height);

  onProgress?.('鮮鋭度');
  const tSharp = performance.now();
  const workW = nearWork.width();
  const workH = nearWork.height();
  const farSharpGeom: FarSharpAlignGeometry = {
    width: outW,
    height: outH,
    alignOffset,
    scaleCorrection,
    postScaleTranslation,
  };
  const farForSharp = (far: SkImage) =>
    farWorkForSharpnessMap(far, workW, workH, params, farSharpGeom);
  let sNear: SkImage | undefined;
  let sFar: SkImage | undefined;
  let mask: SkImage;
  let maskPost: MaskPostTimings = {
    maskLowTextureFillMs: 0,
    maskHoleFillMs: 0,
    maskMorphCloseMs: 0,
    maskOverrideMs: 0,
    maskSilhouetteMs: 0,
  };
  let maskOverride: MaskOverrideReport | null = null;
  let maskSilhouette: MaskSilhouetteReport | null = null;
  let maskBlurSigmaWork: number | null = null;
  if (options?.forceMask) {
    const v = options.forceMask === 'near' ? 1 : 0;
    mask = makeUniformMask(workW, workH, v);
    if (options.saveDebug) {
      sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
      sFar = buildSharpnessMap(farForSharp(farWork), params.sharpWindowRadius);
    }
  } else if (options?.manualMask) {
    sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
    sFar = buildSharpnessMap(farForSharp(farWork), params.sharpWindowRadius);
    mask = resizeSkImage(options.manualMask, workW, workH);
    const manualBlur = effectiveMaskBlurRadius(params, outW, outH);
    if (manualBlur > 0) {
      mask = blurSingleChannel(mask, manualBlur);
      maskBlurSigmaWork = manualBlur;
    }
  } else {
    sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
    sFar = buildSharpnessMap(farForSharp(farWork), params.sharpWindowRadius);
    const rendered = renderMask(
      sNear,
      sFar,
      nearWork,
      farWork,
      params,
      maskPostProcess,
      outW,
      outH,
      options?.subjectPoint,
    );
    mask = rendered.mask;
    maskPost = rendered.post;
    maskOverride = rendered.override;
    maskSilhouette = rendered.silhouette;
    maskBlurSigmaWork = rendered.maskBlurSigmaWork;
  }
  sharpnessMs = performance.now() - tSharp;

  let color = IDENTITY_COLOR;
  if (params.colorMatch) {
    const meanNear = readRgbMeans(nearWork);
    const meanFar = readRgbMeans(farWork);
    color = colorCorrectionFromMeans(meanNear, meanFar);
  }

  onProgress?.('ブレンド');
  const tBlend = performance.now();
  let resultImage: SkImage;
  try {
    resultImage = blendImages(
      nearImg,
      farImg,
      mask,
      params,
      color.gain,
      color.bias,
      alignOffset,
      farScale,
      {
        dx: postScaleTranslation?.appliedDx ?? 0,
        dy: postScaleTranslation?.appliedDy ?? 0,
      },
    );
  } catch (e) {
    logError('fusion', 'blend failed', e);
    throw new Error('合成に失敗しました');
  }
  // 入力は MakeImageFromEncoded が表示向きにした画素。ここでは回さない。
  void options?.orientation;
  outW = resultImage.width();
  outH = resultImage.height();
  blendMs = performance.now() - tBlend;

  onProgress?.('エンコード');
  const tEnc = performance.now();
  const imageUri = await encodeToCacheJpeg(resultImage);
  encodeMs = performance.now() - tEnc;

  const totalMs = performance.now() - t0;

  const debug = options?.saveDebug
    ? {
        nearUri: await encodeToCacheJpeg(nearImg, 'dbg-near'),
        farUri: await encodeToCacheJpeg(farImg, 'dbg-far'),
        maskUri: await encodeToCacheJpeg(mask, 'dbg-mask'),
        sharpNearUri: sNear ? await encodeToCacheJpeg(sNear, 'dbg-sn') : undefined,
        sharpFarUri: sFar ? await encodeToCacheJpeg(sFar, 'dbg-sf') : undefined,
      }
    : undefined;

  let maskDiagnostics: MaskDiagnostics | undefined;
  if (options?.saveDebug && sNear && sFar) {
    try {
      maskDiagnostics = readMaskDiagnostics(sNear, sFar);
    } catch (e) {
      logError('fusion', 'mask diagnostics failed', e);
    }
  }

  let psnrDb: number | undefined;
  if (options?.referenceUriForPsnr) {
    try {
      const ref = await loadImage(options.referenceUriForPsnr);
      const refGray = readGrayFromSkImage(ref.image, 256);
      const outGray = readGrayFromSkImage(resultImage, 256);
      psnrDb = computePsnr(refGray, outGray);
    } catch {
      psnrDb = undefined;
    }
  }

  return {
    imageUri,
    width: outW,
    height: outH,
    timings: {
      loadMs,
      alignMs,
      sharpnessMs,
      blendMs,
      encodeMs,
      totalMs,
      ...maskPost,
    },
    alignOffset,
    alignEstimatedOffset,
    alignOffsetApplied,
    alignConfidence,
    alignWarning,
    debug,
    maskDiagnostics,
    psnrDb,
    scaleCorrection,
    postScaleTranslation,
    loadDetail,
    maskPostProcess,
    maskOverride,
    maskSilhouette,
    maskBlurSigmaWork,
  };
}