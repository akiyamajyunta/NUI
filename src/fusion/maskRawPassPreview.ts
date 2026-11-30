import {
  AlphaType,
  ColorType,
  Skia,
  type SkImage,
  type SkShader,
} from '@shopify/react-native-skia';
import { loadImage } from '@/imaging/loadImage';
import { imageShaderBilinear, resizeSkImage } from '@/imaging/downscale';
import { fitLongSide } from '@/imaging/fitLongSide';
import { encodeToCacheJpeg } from '@/imaging/saveImage';
import { buildSharpnessMap } from '@/fusion/sharpness';
import { effectiveThreshold } from '@/fusion/maskCore';
import { MASK_RAW_SKSL } from '@/fusion/shaders/mask';
import {
  MASK_EPS,
  MASK_LOW_TEXTURE_HI,
  MASK_LOW_TEXTURE_LO,
  SHARPNESS_LAP_MAX,
} from '@/config/constants';
import {
  rgbaChannelToGrayscale,
  type MaskRawPassChannel,
} from '@/fusion/maskRawPassChannelCore';
import type { FusionParams } from '@/types';

export type { MaskRawPassChannel };

function drawShaderToImage(shader: SkShader, w: number, h: number): SkImage {
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) throw new Error('mask raw pass surface failed');
  const paint = Skia.Paint();
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

export function renderMaskRawPass1(
  sharpNear: SkImage,
  sharpFar: SkImage,
  params: FusionParams,
): SkImage {
  const w = sharpNear.width();
  const h = sharpNear.height();
  const rawEffect = Skia.RuntimeEffect.Make(MASK_RAW_SKSL);
  if (!rawEffect) throw new Error('mask SkSL compile failed');
  return drawShaderToImage(
    rawEffect.makeShaderWithChildren(
      [
        effectiveThreshold(params.threshold),
        params.nearBias,
        params.haloShrink,
        MASK_EPS,
        MASK_LOW_TEXTURE_LO,
        MASK_LOW_TEXTURE_HI,
        SHARPNESS_LAP_MAX,
      ],
      [imageShaderBilinear(sharpNear, w, h), imageShaderBilinear(sharpFar, w, h)],
    ),
    w,
    h,
  );
}

/** パス1 RGBA の G=confidence / B=m0 をグレースケール JPEG */
export function skImageChannelToGrayscale(raw: SkImage, channel: MaskRawPassChannel): SkImage {
  const w = raw.width();
  const h = raw.height();
  const info = {
    width: w,
    height: h,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  };
  const pixels = raw.readPixels(0, 0, info);
  if (!pixels) throw new Error('mask raw pass readPixels failed');
  const src = pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels.buffer);
  const out = rgbaChannelToGrayscale(src, w * h, channel);
  const data = Skia.Data.fromBytes(out);
  const image = Skia.Image.MakeImage(
    {
      width: w,
      height: h,
      alphaType: AlphaType.Opaque,
      colorType: ColorType.RGBA_8888,
    },
    data,
    w * 4,
  );
  if (!image) throw new Error('mask channel raster failed');
  return image;
}

export async function buildMaskRawPassPreviewUri(
  nearUri: string,
  farUri: string,
  params: FusionParams,
  channel: MaskRawPassChannel,
): Promise<string> {
  const [nearLoaded, farLoaded] = await Promise.all([loadImage(nearUri), loadImage(farUri)]);
  const work = fitLongSide(nearLoaded.width, nearLoaded.height, params.workLongSide);
  const nearWork = resizeSkImage(nearLoaded.image, work.width, work.height);
  const farWork = resizeSkImage(farLoaded.image, work.width, work.height);
  const sNear = buildSharpnessMap(nearWork, params.sharpWindowRadius);
  const sFar = buildSharpnessMap(farWork, params.sharpWindowRadius);
  const raw = renderMaskRawPass1(sNear, sFar, params);
  const gray = skImageChannelToGrayscale(raw, channel);
  const tag = channel === 'confidence' ? 'dbg-mask-c' : 'dbg-mask-m0';
  return encodeToCacheJpeg(gray, tag);
}