import {
  AlphaType,
  ColorType,
  ImageFormat,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import * as FileSystem from 'expo-file-system/legacy';
import { JPEG_QUALITY } from '@/config/constants';
import { loadImage } from '@/imaging/loadImage';
import { colorizeMaskMidHighlightRgba } from '@/imaging/maskMidHighlightCore';
import { logUri } from '@/util/log';

/** マスク URI から中間値強調 JPEG をキャッシュに書き出す（診断専用） */
export async function encodeMaskMidHighlightJpeg(maskUri: string): Promise<string> {
  const { image } = await loadImage(maskUri);
  const w = image.width();
  const h = image.height();
  const info = image.getImageInfo();
  const bytes = image.readPixels(0, 0, info);
  if (!bytes) throw new Error('マスク画素の読取に失敗しました');
  const src =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const colored = colorizeMaskMidHighlightRgba(src, w, h);
  const data = Skia.Data.fromBytes(colored);
  const outImg = Skia.Image.MakeImage(
    {
      width: w,
      height: h,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Opaque,
    },
    data,
    w * 4,
  );
  if (!outImg) throw new Error('中間値強調マスクの生成に失敗しました');
  return writeCacheJpeg(outImg, `mask_mid_${Date.now()}.jpg`);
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
  logUri('imaging', 'mask-mid-highlight', uri);
  return uri;
}