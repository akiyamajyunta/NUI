import { Skia, type SkImage } from '@shopify/react-native-skia';
import {
  computeSubjectCropRect,
  type SubjectCropRect,
} from '@/imaging/diagnosticSubjectCropCore';
import { cropSkImageRect } from '@/imaging/diagnosticSubjectCrop';
import { resizeSkImage } from '@/imaging/downscale';
import { readGrayFromSkImage } from '@/imaging/imagePixels';
import { fitLongSide } from '@/imaging/fitLongSide';
import {
  pickTopDiffRectsOnGray,
  type CompareRegion,
} from '@/fusion/sharpFarAlignCompareDiffCore';
import type { NormalizedPoint } from '@/types';

export const SHARP_FAR_COMPARE_SHEET_WIDTH = 1600;
const SHEET_PANEL_W = SHARP_FAR_COMPARE_SHEET_WIDTH / 2;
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

function drawIntoPanel(
  canvas: import('@shopify/react-native-skia').SkCanvas,
  image: SkImage,
  dstX: number,
  dstY: number,
  panelW: number,
  panelH: number,
): void {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const srcW = image.width();
  const srcH = image.height();
  const scale = Math.min(panelW / srcW, panelH / srcH);
  const dw = Math.round(srcW * scale);
  const dh = Math.round(srcH * scale);
  const ox = dstX + Math.round((panelW - dw) / 2);
  const oy = dstY + Math.round((panelH - dh) / 2);
  canvas.drawImageRect(
    image,
    Skia.XYWHRect(0, 0, srcW, srcH),
    Skia.XYWHRect(ox, oy, dw, dh),
    paint,
  );
}

/** シート1: 左OFF・右ON の全体 */
export function buildSharpFarCompareSheet1(off: SkImage, on: SkImage): SkImage {
  const panelH = Math.max(
    Math.round(off.height() * (SHEET_PANEL_W / off.width())),
    Math.round(on.height() * (SHEET_PANEL_W / on.width())),
  );
  const height = panelH;
  const surface = Skia.Surface.MakeOffscreen(SHARP_FAR_COMPARE_SHEET_WIDTH, height);
  if (!surface) throw new Error('比較シート1サーフェース失敗');
  const canvas = surface.getCanvas();
  const bg = Skia.Paint();
  bg.setColor(Skia.Color('#0a0a0a'));
  canvas.drawRect(Skia.XYWHRect(0, 0, SHARP_FAR_COMPARE_SHEET_WIDTH, height), bg);
  drawIntoPanel(canvas, off, 0, 0, SHEET_PANEL_W, panelH);
  drawIntoPanel(canvas, on, SHEET_PANEL_W, 0, SHEET_PANEL_W, panelH);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

function faceRegion(imgW: number, imgH: number, point: NormalizedPoint): CompareRegion {
  const rect = computeSubjectCropRect(imgW, imgH, point);
  return { id: 'face', label: '顔窓', ...rect };
}

export function planSharpFarCompareRegions(
  off: SkImage,
  on: SkImage,
  subjectPoint: NormalizedPoint,
): CompareRegion[] {
  const w = off.width();
  const h = off.height();
  const face = faceRegion(w, h, subjectPoint);
  const fit = fitLongSide(w, h, DIFF_ANALYSIS_LONG_SIDE);
  const offS = resizeSkImage(off, fit.width, fit.height);
  const onS = resizeSkImage(on, fit.width, fit.height);
  const grayOff = readGrayFromSkImage(offS, DIFF_ANALYSIS_LONG_SIDE);
  const grayOn = readGrayFromSkImage(onS, DIFF_ANALYSIS_LONG_SIDE);
  const sx = w / fit.width;
  const sy = h / fit.height;
  const mapToFull = (r: SubjectCropRect): SubjectCropRect =>
    clampRect(
      {
        x: Math.round(r.x * sx),
        y: Math.round(r.y * sy),
        width: Math.max(1, Math.round(r.width * sx)),
        height: Math.max(1, Math.round(r.height * sy)),
      },
      w,
      h,
    );
  const diffs = pickTopDiffRectsOnGray(
    grayOff,
    grayOn,
    fit.width,
    fit.height,
    mapToFull,
    face,
    DIFF_BLOCK,
    DIFF_STRIDE,
    DIFF_MIN_CROP,
  );
  return [face, ...diffs];
}

/** シート2: 顔窓 + 差分2領域を3段（各段左OFF右ON） */
export function buildSharpFarCompareSheet2(
  off: SkImage,
  on: SkImage,
  regions: CompareRegion[],
): SkImage {
  const rowHeights: number[] = [];
  const rowCanvases: { offC: SkImage; onC: SkImage }[] = [];
  for (const r of regions.slice(0, 3)) {
    const rect = clampRect(r, off.width(), off.height());
    const offC = cropSkImageRect(off, rect);
    const onC = cropSkImageRect(on, rect);
    const scale = SHEET_PANEL_W / Math.max(offC.width(), 1);
    const rh = Math.max(1, Math.round(offC.height() * scale));
    rowHeights.push(rh);
    rowCanvases.push({ offC, onC });
  }
  const gap = 4;
  const totalH = rowHeights.reduce((a, b) => a + b, 0) + gap * Math.max(0, rowHeights.length - 1);
  const surface = Skia.Surface.MakeOffscreen(SHARP_FAR_COMPARE_SHEET_WIDTH, totalH);
  if (!surface) throw new Error('比較シート2サーフェース失敗');
  const canvas = surface.getCanvas();
  const bg = Skia.Paint();
  bg.setColor(Skia.Color('#0a0a0a'));
  canvas.drawRect(Skia.XYWHRect(0, 0, SHARP_FAR_COMPARE_SHEET_WIDTH, totalH), bg);
  let y = 0;
  for (let i = 0; i < rowCanvases.length; i += 1) {
    const rh = rowHeights[i]!;
    const pair = rowCanvases[i]!;
    drawIntoPanel(canvas, pair.offC, 0, y, SHEET_PANEL_W, rh);
    drawIntoPanel(canvas, pair.onC, SHEET_PANEL_W, y, SHEET_PANEL_W, rh);
    y += rh + gap;
  }
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}