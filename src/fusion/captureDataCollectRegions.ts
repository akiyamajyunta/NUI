import { AlphaType, ColorType, type SkImage } from '@shopify/react-native-skia';
import {
  computeSubjectCropRect,
  computeUpperFaceHalfCropRect,
  type SubjectCropRect,
} from '@/imaging/diagnosticSubjectCropCore';
import { fitLongSide, resizeSkImage } from '@/imaging/downscale';
import { readGrayFromSkImage } from '@/imaging/imagePixels';
import {
  CONTOUR_BAND_WIDTH_OUTPUT_PX,
  NEAR_CONTOUR_MIN_PERCENT,
  buildBoundaryBandMask,
  buildLowTextureMaskFromSharpR,
  buildNearComponentAtSubject,
  buildUnionOfTopMidBandComponents,
  countMaskedPixels,
} from '@/fusion/captureDataCollectContourCore';
import type { ContourBandPickDiagnostics, ContourBandPickMode } from '@/fusion/captureDataCollectRegionCore';
import {
  pickContourBandRegions,
  pickDiffRegionsOffVsOthers,
  type CaptureCollectRegion,
  type CaptureCollectRegionFailure,
} from '@/fusion/captureDataCollectRegionCore';
import type { NormalizedPoint } from '@/types';

export type { CaptureCollectRegion, CaptureCollectRegionFailure } from '@/fusion/captureDataCollectRegionCore';

const DIFF_ANALYSIS_LONG_SIDE = 360;
const DIFF_BLOCK = 28;
const DIFF_STRIDE = 14;
const DIFF_MIN_CROP = 120;

function clampRect(rect: SubjectCropRect, imgW: number, imgH: number): SubjectCropRect {
  let { x, y, width, height } = rect;
  width = Math.max(1, Math.min(width, imgW));
  height = Math.max(1, Math.min(height, imgH));
  x = Math.min(imgW - width, Math.max(0, Math.round(x)));
  y = Math.min(imgH - height, Math.max(0, Math.round(y)));
  return { x, y, width, height };
}

function readMaskRFromSkImage(image: SkImage, targetLongSide: number): {
  maskR: Float32Array;
  width: number;
  height: number;
} {
  const w0 = image.width();
  const h0 = image.height();
  const { width: w, height: h } = fitLongSide(w0, h0, targetLongSide);
  const resized = w === w0 && h === h0 ? image : resizeSkImage(image, w, h);
  const rgba = resized.readPixels(0, 0, {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  if (!rgba) throw new Error('マスク readPixels 失敗');
  const maskR = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    maskR[i] = rgba[i * 4]! / 255;
  }
  return { maskR, width: w, height: h };
}

function subjectRegion(imgW: number, imgH: number, point: NormalizedPoint): CaptureCollectRegion {
  const rect = computeSubjectCropRect(imgW, imgH, point);
  return { id: 'subject', label: '被写体点周辺', ...rect };
}

function upperFaceHalfRegion(imgW: number, imgH: number, point: NormalizedPoint): CaptureCollectRegion {
  const rect = computeUpperFaceHalfCropRect(imgW, imgH, point);
  return { id: 'upperFace', label: '顔上半分', ...rect };
}

export type CaptureCollectRegionPlan = {
  regions: CaptureCollectRegion[];
  failures: CaptureCollectRegionFailure[];
  contourDiagnostics: ContourBandPickDiagnostics | null;
};

export function planCaptureDataCollectRegions(opts: {
  imgW: number;
  imgH: number;
  subjectPoint: NormalizedPoint;
  maskCol0: SkImage | null;
  sharpNearCol0: SkImage | null;
  sharpFarCol0: SkImage | null;
  fusedCol0: SkImage;
  fusedCol1: SkImage;
  fusedCol2: SkImage;
}): CaptureCollectRegionPlan {
  const { imgW, imgH, subjectPoint, maskCol0, sharpNearCol0, sharpFarCol0, fusedCol0, fusedCol1, fusedCol2 } =
    opts;
  const failures: CaptureCollectRegionFailure[] = [];
  let contourDiagnostics: ContourBandPickDiagnostics | null = null;
  const regions: CaptureCollectRegion[] = [
    subjectRegion(imgW, imgH, subjectPoint),
    upperFaceHalfRegion(imgW, imgH, subjectPoint),
  ];
  const exclude: SubjectCropRect[] = regions.map((r) => ({
    x: r.x,
    y: r.y,
    width: r.width,
    height: r.height,
  }));

  const fitRef = fitLongSide(imgW, imgH, DIFF_ANALYSIS_LONG_SIDE);
  const sx = imgW / fitRef.width;
  const sy = imgH / fitRef.height;
  const mapToFull = (r: SubjectCropRect): SubjectCropRect =>
    clampRect(
      {
        x: Math.round(r.x * sx),
        y: Math.round(r.y * sy),
        width: Math.max(1, Math.round(r.width * sx)),
        height: Math.max(1, Math.round(r.height * sy)),
      },
      imgW,
      imgH,
    );

  if (!maskCol0) {
    failures.push(
      { slot: '輪郭帯1', reason: '列1マスクなし' },
      { slot: '輪郭帯2', reason: '列1マスクなし' },
      { slot: '輪郭帯3', reason: '列1マスクなし' },
    );
  } else {
    try {
      const { maskR, width: aw, height: ah } = readMaskRFromSkImage(maskCol0, DIFF_ANALYSIS_LONG_SIDE);
      const analysisPixels = aw * ah;
      const subjectBlendNear = buildNearComponentAtSubject(maskR, aw, ah, subjectPoint);
      const blendNearPx = subjectBlendNear ? countMaskedPixels(subjectBlendNear) : 0;
      const blendNearPercent = analysisPixels > 0 ? (blendNearPx / analysisPixels) * 100 : 0;
      let bandSource: Uint8Array | null = null;
      let contourPickMode: ContourBandPickMode = 'near-subject';
      let contourModeSwitched = false;
      if (subjectBlendNear && blendNearPercent >= NEAR_CONTOUR_MIN_PERCENT) {
        bandSource = subjectBlendNear;
      } else {
        contourModeSwitched = true;
        contourPickMode = 'mid-band-top';
        bandSource = buildUnionOfTopMidBandComponents(maskR, aw, ah, 3);
      }
      if (!bandSource) {
        const reason =
          contourPickMode === 'mid-band-top'
            ? '混合帯連結成分なし'
            : '被写体点付近にR≥0.5連結成分なし';
        failures.push(
          { slot: '輪郭帯1', reason },
          { slot: '輪郭帯2', reason },
          { slot: '輪郭帯3', reason },
        );
        contourDiagnostics = {
          subjectBlendNearPixels: blendNearPx,
          subjectBlendNearPercent: blendNearPercent,
          contourCandidateCells: 0,
          contourPickMode,
          contourModeSwitched,
        };
      } else {
        const bandPx = Math.max(1, Math.round((CONTOUR_BAND_WIDTH_OUTPUT_PX * aw) / Math.max(imgW, 1)));
        const boundaryBand = buildBoundaryBandMask(bandSource, aw, ah, bandPx);
        let lowTex: Uint8Array = new Uint8Array(aw * ah);
        if (sharpNearCol0 && sharpFarCol0) {
          const sn = readMaskRFromSkImage(sharpNearCol0, DIFF_ANALYSIS_LONG_SIDE);
          const sf = readMaskRFromSkImage(sharpFarCol0, DIFF_ANALYSIS_LONG_SIDE);
          if (sn.width === aw && sn.height === ah && sf.width === aw && sf.height === ah) {
            lowTex = new Uint8Array(buildLowTextureMaskFromSharpR(sn.maskR, sf.maskR, aw, ah));
          }
        }
        const contour = pickContourBandRegions(
          maskR,
          boundaryBand,
          lowTex,
          aw,
          ah,
          mapToFull,
          [],
          DIFF_BLOCK,
          DIFF_STRIDE,
          DIFF_MIN_CROP,
          blendNearPx,
          analysisPixels,
          contourPickMode,
          contourModeSwitched,
        );
        contourDiagnostics = contour.diagnostics;
        regions.push(...contour.regions);
        failures.push(...contour.failures);
        for (const c of contour.regions)
          exclude.push({ x: c.x, y: c.y, width: c.width, height: c.height });
      }
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'マスク解析失敗';
      failures.push(
        { slot: '輪郭帯1', reason },
        { slot: '輪郭帯2', reason },
        { slot: '輪郭帯3', reason },
      );
    }
  }

  try {
    const offS = resizeSkImage(fusedCol0, fitRef.width, fitRef.height);
    const on1S = resizeSkImage(fusedCol1, fitRef.width, fitRef.height);
    const on2S = resizeSkImage(fusedCol2, fitRef.width, fitRef.height);
    const grayOff = readGrayFromSkImage(offS, DIFF_ANALYSIS_LONG_SIDE);
    const gray1 = readGrayFromSkImage(on1S, DIFF_ANALYSIS_LONG_SIDE);
    const gray2 = readGrayFromSkImage(on2S, DIFF_ANALYSIS_LONG_SIDE);
    const diff = pickDiffRegionsOffVsOthers(
      grayOff,
      gray1,
      gray2,
      fitRef.width,
      fitRef.height,
      mapToFull,
      exclude,
      DIFF_BLOCK,
      DIFF_STRIDE,
      DIFF_MIN_CROP,
    );
    regions.push(...diff.regions);
    failures.push(...diff.failures);
  } catch (e) {
    const reason = e instanceof Error ? e.message : '差分解析失敗';
    failures.push({ slot: '差分1', reason }, { slot: '差分2', reason });
  }

  return { regions, failures, contourDiagnostics };
}