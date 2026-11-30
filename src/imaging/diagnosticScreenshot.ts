import {
  FontSlant,
  FontWeight,
  ImageFormat,
  Skia,
  type SkFont,
  type SkImage,
  type SkTypeface,
} from '@shopify/react-native-skia';
import * as FileSystem from 'expo-file-system/legacy';
import { JPEG_QUALITY } from '@/config/constants';
import { loadImage } from '@/imaging/loadImage';
import type { DiagnosticReportData } from '@/perf/diagnosticReport';
import {
  buildCaptionLines,
  buildScreenshotFilename,
  estimateCaptionCharsPerLine,
  formatCaptureTimeHms,
  wrapCaptionLines,
  type DiagnosticScreenshotMeta,
} from '@/imaging/diagnosticScreenshotCore';
import { logError, logUri } from '@/util/log';

function makeCaptionFont(fontSize: number): SkFont {
  const mgr = Skia.FontMgr.System();
  const tryFamilies = ['Noto Sans CJK JP', 'Noto Sans JP', 'Roboto', 'sans-serif'];
  for (const family of tryFamilies) {
    try {
      const face = mgr.matchFamilyStyle(family, {
        weight: FontWeight.Normal,
        slant: FontSlant.Upright,
      });
      if (face) return Skia.Font(face, fontSize);
    } catch {
      // next family
    }
  }
  let fallback: SkTypeface | undefined;
  try {
    fallback = mgr.matchFamilyStyle('sans-serif', {
      weight: FontWeight.Normal,
      slant: FontSlant.Upright,
    });
  } catch {
    fallback = undefined;
  }
  return Skia.Font(fallback, fontSize);
}

function measureLineWidth(line: string, font: SkFont): number {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  try {
    return font.measureText(line, paint).width;
  } catch {
    return line.length * font.getSize() * 0.55;
  }
}

const MAX_CAPTION_WRAP_PARTS = 48;

function splitLineToFitWidth(
  line: string,
  font: SkFont,
  maxWidth: number,
  depth = 0,
): string[] {
  if (!line) return [];
  if (depth >= MAX_CAPTION_WRAP_PARTS) return [line];
  if (measureLineWidth(line, font) <= maxWidth) return [line];
  let low = 1;
  let high = line.length;
  let best = 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const chunk = line.slice(0, mid);
    if (measureLineWidth(chunk, font) <= maxWidth) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const cut = Math.max(1, best);
  const head = line.slice(0, cut);
  const tail = line.slice(cut).trimStart();
  if (!tail) return [head];
  return [head, ...splitLineToFitWidth(tail, font, maxWidth, depth + 1)];
}

function drawOutlinedCaptionLine(
  canvas: import('@shopify/react-native-skia').SkCanvas,
  line: string,
  x: number,
  y: number,
  font: SkFont,
): void {
  const outline = Skia.Paint();
  outline.setColor(Skia.Color('#000000'));
  outline.setAntiAlias(true);
  const fill = Skia.Paint();
  fill.setColor(Skia.Color('#FFFFFF'));
  fill.setAntiAlias(true);
  const offsets: [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  try {
    for (const [dx, dy] of offsets) {
      canvas.drawText(line, x + dx, y + dy, outline, font);
    }
    canvas.drawText(line, x, y, fill, font);
  } catch (e) {
    logError('imaging', 'diag screenshot text draw failed', e);
  }
}

export function makeSolidGrayBaseImage(w: number, h: number): SkImage {
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) throw new Error('ベース画像サーフェース作成失敗');
  const paint = Skia.Paint();
  paint.setColor(Skia.Color('#3a3a3a'));
  surface.getCanvas().drawPaint(paint);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

export async function writeCacheJpegNamed(image: SkImage, basename: string): Promise<string> {
  const base64 = image.encodeToBase64(ImageFormat.JPEG, JPEG_QUALITY);
  const dir = FileSystem.cacheDirectory;
  if (!dir) throw new Error('キャッシュディレクトリがありません');
  const path = `${dir}${basename}`;
  await FileSystem.writeAsStringAsync(path, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const uri = path.startsWith('file://') ? path : `file://${path}`;
  logUri('imaging', 'diag-screenshot-named', uri);
  return uri;
}

const SHORT_REPORT_BURN_MAX_LINES = 64;

/** 短縮診断フォールバック: 全面に文字（上の無地グレー＋下帯では文字が見えないケース対策） */
export function burnDiagnosticTextDocument(
  lines: readonly string[],
  width = 720,
): SkImage {
  const fontSize = Math.max(12, Math.min(18, Math.round(width / 48)));
  const font = makeCaptionFont(fontSize);
  const lineGap = Math.round(fontSize * 1.32);
  const pad = Math.round(fontSize * 0.7);
  const maxTextW = Math.max(8, width - pad * 2);
  const maxChars = estimateCaptionCharsPerLine(width, fontSize);
  const wrapped = wrapCaptionLines(lines, maxChars)
    .flatMap((line) => splitLineToFitWidth(line, font, maxTextW))
    .slice(0, SHORT_REPORT_BURN_MAX_LINES);
  const height = Math.min(4096, Math.max(240, pad * 2 + lineGap * Math.max(1, wrapped.length)));
  const surface = Skia.Surface.MakeOffscreen(width, height);
  if (!surface) throw new Error('短縮診断画像サーフェース作成失敗');
  const canvas = surface.getCanvas();
  const bg = Skia.Paint();
  bg.setColor(Skia.Color('#1c1c1c'));
  canvas.drawRect(Skia.XYWHRect(0, 0, width, height), bg);
  let y = pad + fontSize;
  for (const line of wrapped) {
    drawOutlinedCaptionLine(canvas, line, pad, y, font);
    y += lineGap;
  }
  if (lines.length > 0 && wrapped.length >= SHORT_REPORT_BURN_MAX_LINES) {
    drawOutlinedCaptionLine(canvas, '…（続き省略）', pad, y, font);
  }
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

export function burnCaptionBand(image: SkImage, lines: readonly string[]): SkImage {
  const w = image.width();
  const h = image.height();
  const fontSize = Math.max(11, Math.min(22, Math.round(w / 42)));
  const font = makeCaptionFont(fontSize);
  const lineGap = Math.round(fontSize * 1.35);
  const pad = Math.round(fontSize * 0.55);
  const maxTextW = Math.max(8, w - pad * 2);
  const maxChars = estimateCaptionCharsPerLine(w, fontSize);
  const wrapped = wrapCaptionLines(lines, maxChars).flatMap((line) =>
    splitLineToFitWidth(line, font, maxTextW),
  );
  const bandH = pad * 2 + lineGap * wrapped.length;
  const surface = Skia.Surface.MakeOffscreen(w, h + bandH);
  if (!surface) throw new Error('診断スクショ用サーフェース作成失敗');
  const canvas = surface.getCanvas();
  canvas.drawImage(image, 0, 0);
  const bandPaint = Skia.Paint();
  bandPaint.setColor(Skia.Color('#000000'));
  bandPaint.setAlphaf(0.88);
  canvas.drawRect(Skia.XYWHRect(0, h, w, bandH), bandPaint);
  let y = h + pad + fontSize;
  for (const line of wrapped) {
    drawOutlinedCaptionLine(canvas, line, pad, y, font);
    y += lineGap;
  }
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

async function writeCacheJpeg(image: SkImage, basename: string): Promise<string> {
  const base64 = image.encodeToBase64(ImageFormat.JPEG, JPEG_QUALITY);
  const dir = FileSystem.cacheDirectory;
  if (!dir) throw new Error('キャッシュディレクトリがありません');
  const path = `${dir}${basename}`;
  await FileSystem.writeAsStringAsync(path, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const uri = path.startsWith('file://') ? path : `file://${path}`;
  logUri('imaging', 'diag-screenshot', uri);
  return uri;
}

/** プレビュー URI からラベル焼き込み JPEG をキャッシュに書き出す（診断専用） */
export async function encodeDiagnosticScreenshot(
  previewUri: string,
  meta: DiagnosticScreenshotMeta,
  report: DiagnosticReportData | null = null,
  conditionTag?: string,
): Promise<string> {
  const loaded = await loadImage(previewUri);
  const lines = buildCaptionLines(meta, report);
  let stamped: SkImage;
  try {
    stamped = burnCaptionBand(loaded.image, lines);
  } catch (e) {
    logError('imaging', 'burnCaptionBand failed', e);
    throw new Error('状態ラベルの描画に失敗しました');
  }
  const at = new Date();
  const name = buildScreenshotFilename(meta, at, conditionTag);
  return writeCacheJpeg(stamped, name);
}

export async function captureTimeFromNearUri(nearUri: string | undefined): Promise<string> {
  if (!nearUri) return formatCaptureTimeHms(new Date());
  try {
    const info = await FileSystem.getInfoAsync(nearUri);
    if (info.exists && 'modificationTime' in info && typeof info.modificationTime === 'number') {
      return formatCaptureTimeHms(new Date(info.modificationTime * 1000));
    }
  } catch {
    // fall through
  }
  return formatCaptureTimeHms(new Date());
}