import { Skia, type SkImage, type SkShader } from '@shopify/react-native-skia';
import { imageShaderBilinear } from '@/imaging/downscale';
import { renderMaskRawPass1 } from '@/fusion/maskRawPassPreview';
import { blurSingleChannel, windowRadiusToSigma } from '@/fusion/sharpness';
import { MASK_FILL_SKSL } from '@/fusion/shaders/mask';
import {
  MASK_FILL_BLUR_RADIUS,
  MASK_FILL_PRIOR,
} from '@/config/constants';
import { fillFallbackForRuntime, type MaskPostProcessRuntime } from '@/fusion/maskPostProcessStage';
import type { FusionParams } from '@/types';

function drawShaderToImage(shader: SkShader, w: number, h: number): SkImage {
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) throw new Error('mask surface failed');
  const paint = Skia.Paint();
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}

/** パス1＋低テクスチャ補完まで（ぼかし・CPU 後処理の前） */
export function renderMaskThroughFill(
  sharpNear: SkImage,
  sharpFar: SkImage,
  params: FusionParams,
  maskRuntime: MaskPostProcessRuntime,
): { mask: SkImage; raw: SkImage; fillMs: number } {
  const w = sharpNear.width();
  const h = sharpNear.height();
  const raw = renderMaskRawPass1(sharpNear, sharpFar, params);
  const tFill = performance.now();
  const wide = blurSingleChannel(raw, windowRadiusToSigma(MASK_FILL_BLUR_RADIUS));
  const fillEffect = Skia.RuntimeEffect.Make(MASK_FILL_SKSL);
  if (!fillEffect) throw new Error('mask fill SkSL compile failed');
  const mask = drawShaderToImage(
    fillEffect.makeShaderWithChildren(
      [MASK_FILL_PRIOR, fillFallbackForRuntime(maskRuntime)],
      [imageShaderBilinear(raw, w, h), imageShaderBilinear(wide, w, h)],
    ),
    w,
    h,
  );
  const fillMs = performance.now() - tFill;
  return { mask, raw, fillMs };
}