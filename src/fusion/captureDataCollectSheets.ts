import { Skia, type SkImage } from '@shopify/react-native-skia';
import { cropSkImageRect } from '@/imaging/diagnosticSubjectCrop';
import type { SubjectCropRect } from '@/imaging/diagnosticSubjectCropCore';
import type { CaptureCollectRegion } from '@/fusion/captureDataCollectRegions';

export const CAPTURE_COLLECT_SHEET_WIDTH = 1800;
const SHEET3_COLS = 4;
const COL_W_SHEET3 = CAPTURE_COLLECT_SHEET_WIDTH / SHEET3_COLS;
const COL_W = CAPTURE_COLLECT_SHEET_WIDTH / 3;
const ROW_GAP = 4;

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

function panelHeightsForImages(images: SkImage[], panelW: number): number {
  let maxH = 1;
  for (const img of images) {
    const scale = panelW / Math.max(img.width(), 1);
    maxH = Math.max(maxH, Math.round(img.height() * scale));
  }
  return maxH;
}

/** シート1: 3列（sharpFarAfterAlign OFF旧既定 / ON新既定 / nearBias0.10）全体 */
export function buildCaptureDataCollectSheet1(
  col0: SkImage,
  col1: SkImage,
  col2: SkImage,
): SkImage {
  const panelH = Math.max(
    panelHeightsForImages([col0, col1, col2], COL_W),
    1,
  );
  const surface = Skia.Surface.MakeOffscreen(CAPTURE_COLLECT_SHEET_WIDTH, panelH);
  if (!surface) throw new Error('撮影データ収集シート1の作成に失敗しました');
  const canvas = surface.getCanvas();
  const bg = Skia.Paint();
  bg.setColor(Skia.Color('#0a0a0a'));
  canvas.drawRect(Skia.XYWHRect(0, 0, CAPTURE_COLLECT_SHEET_WIDTH, panelH), bg);
  drawIntoPanel(canvas, col0, 0, 0, COL_W, panelH);
  drawIntoPanel(canvas, col1, COL_W, 0, COL_W, panelH);
  drawIntoPanel(canvas, col2, COL_W * 2, 0, COL_W, panelH);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

type RegionRow = {
  fused: SkImage[];
  masks: (SkImage | null)[];
};

function regionRowBlockHeight(fused: SkImage[], masks: (SkImage | null)[], panelW: number): number {
  const imgH = panelHeightsForImages(fused, panelW);
  const maskImgs = masks.filter((m): m is SkImage => m != null);
  const maskH = maskImgs.length > 0 ? panelHeightsForImages(maskImgs, panelW) : Math.round(imgH * 0.45);
  return imgH + ROW_GAP + maskH;
}

/** シート2: 固定領域行×（合成3列＋マスク3列） */
export function buildCaptureDataCollectSheet2(
  fusedCols: SkImage[],
  maskCols: (SkImage | null)[],
  regions: CaptureCollectRegion[],
): SkImage {
  if (fusedCols.length !== 3 || maskCols.length !== 3) {
    throw new Error('撮影データ収集は3列比較が必要です');
  }
  const blocks: RegionRow[] = [];
  const ref = fusedCols[0]!;
  for (const r of regions) {
    const rect = clampRect(r, ref.width(), ref.height());
    const fused = fusedCols.map((img) => cropSkImageRect(img, rect));
    const masks = maskCols.map((img) => (img ? cropSkImageRect(img, rect) : null));
    blocks.push({ fused, masks });
  }
  const blockHeights = blocks.map((b) => regionRowBlockHeight(b.fused, b.masks, COL_W));
  const sectionGap = 6;
  const totalH =
    blockHeights.reduce((a, b) => a + b, 0) + sectionGap * Math.max(0, blockHeights.length - 1);
  const surface = Skia.Surface.MakeOffscreen(CAPTURE_COLLECT_SHEET_WIDTH, totalH);
  if (!surface) throw new Error('撮影データ収集シート2の作成に失敗しました');
  const canvas = surface.getCanvas();
  const bg = Skia.Paint();
  bg.setColor(Skia.Color('#0a0a0a'));
  canvas.drawRect(Skia.XYWHRect(0, 0, CAPTURE_COLLECT_SHEET_WIDTH, totalH), bg);
  let y = 0;
  for (let bi = 0; bi < blocks.length; bi += 1) {
    const block = blocks[bi]!;
    const imgH = panelHeightsForImages(block.fused, COL_W);
    const maskImgs = block.masks.filter((m): m is SkImage => m != null);
    const maskH = maskImgs.length > 0 ? panelHeightsForImages(maskImgs, COL_W) : Math.round(imgH * 0.45);
    for (let c = 0; c < 3; c += 1) {
      drawIntoPanel(canvas, block.fused[c]!, c * COL_W, y, COL_W, imgH);
    }
    const yMask = y + imgH + ROW_GAP;
    for (let c = 0; c < 3; c += 1) {
      const m = block.masks[c];
      if (m) drawIntoPanel(canvas, m, c * COL_W, yMask, COL_W, maskH);
    }
    y += blockHeights[bi]! + (bi < blocks.length - 1 ? sectionGap : 0);
  }
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

/** シート3: 解像度比較。各行はプレビュー / フル縮小 / フル等倍 / フルmaskBlurScaleByRes */
export function buildCaptureDataCollectSheet3(rows: SkImage[][]): SkImage {
  const usable = rows.filter((row) => row.length === SHEET3_COLS);
  if (usable.length < 1) throw new Error('解像度比較シートの行がありません');
  const blockHeights = usable.map((row) => panelHeightsForImages(row, COL_W_SHEET3));
  const sectionGap = 6;
  const totalH =
    blockHeights.reduce((a, b) => a + b, 0) + sectionGap * Math.max(0, blockHeights.length - 1);
  const surface = Skia.Surface.MakeOffscreen(CAPTURE_COLLECT_SHEET_WIDTH, totalH);
  if (!surface) throw new Error('撮影データ収集シート3の作成に失敗しました');
  const canvas = surface.getCanvas();
  const bg = Skia.Paint();
  bg.setColor(Skia.Color('#0a0a0a'));
  canvas.drawRect(Skia.XYWHRect(0, 0, CAPTURE_COLLECT_SHEET_WIDTH, totalH), bg);
  let y = 0;
  for (let i = 0; i < usable.length; i += 1) {
    const row = usable[i]!;
    const panelH = blockHeights[i]!;
    for (let c = 0; c < SHEET3_COLS; c += 1) {
      drawIntoPanel(canvas, row[c]!, c * COL_W_SHEET3, y, COL_W_SHEET3, panelH);
    }
    y += panelH + (i < usable.length - 1 ? sectionGap : 0);
  }
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

/** シート2でマスク行を描かなかった領域 */
export function collectMaskRowOmissions(
  regions: CaptureCollectRegion[],
  maskCols: (SkImage | null)[],
): { slot: string; reason: string }[] {
  const failures: { slot: string; reason: string }[] = [];
  if (maskCols.every((m) => !m)) {
    for (const r of regions) {
      failures.push({ slot: r.label, reason: '3列ともマスク未取得' });
    }
    return failures;
  }
  const drawable = maskCols.filter((m): m is SkImage => m != null);
  if (drawable.length === 0) {
    for (const r of regions) {
      failures.push({ slot: r.label, reason: 'マスク画像なし' });
    }
  }
  return failures;
}