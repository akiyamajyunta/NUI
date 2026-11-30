import { Skia, type SkImage } from '@shopify/react-native-skia';
import {
  computeSubjectCropRect,
  computeSubjectCropRectFromMaskAtPoint,
  scaleSubjectCropRectToImage,
  type SubjectCropFromMaskMode,
  type SubjectCropRect,
} from '@/imaging/diagnosticSubjectCropCore';
import { loadImage } from '@/imaging/loadImage';
import { encodeToCacheJpeg } from '@/imaging/saveImage';
import type { NormalizedPoint } from '@/types';

export type SubjectCropRectFromMask = {
  maskW: number;
  maskH: number;
  rect: SubjectCropRect;
  mode: SubjectCropFromMaskMode;
};

export async function loadSubjectCropRectFromMaskUri(
  maskUri: string,
  nearPoint: NormalizedPoint,
): Promise<SubjectCropRectFromMask | null> {
  const { image } = await loadImage(maskUri);
  const maskW = image.width();
  const maskH = image.height();
  const info = image.getImageInfo();
  const bytes = image.readPixels(0, 0, info);
  if (!bytes) return null;
  const rgba =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fromMask = computeSubjectCropRectFromMaskAtPoint(maskW, maskH, rgba, nearPoint);
  if (!fromMask) return null;
  return { maskW, maskH, rect: fromMask.rect, mode: fromMask.mode };
}

export async function cropSubjectPreviewUri(
  imageUri: string,
  cachePrefix: string,
  cropFromMask: SubjectCropRectFromMask | null,
  nearPoint: NormalizedPoint,
): Promise<string> {
  const { image } = await loadImage(imageUri);
  const w = image.width();
  const h = image.height();
  const rect =
    cropFromMask != null
      ? scaleSubjectCropRectToImage(cropFromMask.rect, cropFromMask.maskW, cropFromMask.maskH, w, h)
      : computeSubjectCropRect(w, h, nearPoint);
  const cropped = cropSkImageRect(image, rect);
  return encodeToCacheJpeg(cropped, cachePrefix);
}

export function cropSkImageRect(image: SkImage, rect: SubjectCropRect): SkImage {
  const surface = Skia.Surface.MakeOffscreen(rect.width, rect.height);
  if (!surface) throw new Error('被写体切り出しサーフェース作成失敗');
  const canvas = surface.getCanvas();
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const src = Skia.XYWHRect(rect.x, rect.y, rect.width, rect.height);
  const dst = Skia.XYWHRect(0, 0, rect.width, rect.height);
  canvas.drawImageRect(image, src, dst, paint);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}