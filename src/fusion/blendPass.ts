import { Skia, type SkImage } from '@shopify/react-native-skia';
import { imageShaderBilinear, imageShaderForFar } from '@/imaging/downscale';
import { BLEND_SKSL } from '@/fusion/shaders/blend';
import {
  SUBJECT_LOCAL_MASK_HI,
  SUBJECT_LOCAL_MASK_LO,
  type SubjectLocalResidual,
} from '@/fusion/subjectLocalAlign';
import type { FusionParams } from '@/types';

export function blendImages(
  near: SkImage,
  far: SkImage,
  mask: SkImage,
  params: FusionParams,
  colorGain: [number, number, number],
  colorBias: [number, number, number],
  align: { dx: number; dy: number },
  farScale: number,
  farShift: { dx: number; dy: number },
  subjectLocalResidual?: SubjectLocalResidual | null,
): SkImage {
  const effect = Skia.RuntimeEffect.Make(BLEND_SKSL);
  if (!effect) throw new Error('blend SkSL compile failed');
  const w = near.width();
  const h = near.height();
  const mw = mask.width();
  const mh = mask.height();
  const farDx = align.dx + farShift.dx;
  const farDy = align.dy + farShift.dy;
  const localDx = subjectLocalResidual?.dx ?? 0;
  const localDy = subjectLocalResidual?.dy ?? 0;
  const useLocal = Math.abs(localDx) > 1e-4 || Math.abs(localDy) > 1e-4;
  const shader = effect.makeShaderWithChildren(
    [
      farDx,
      farDy,
      farScale,
      w / 2,
      h / 2,
      mw / w,
      mh / h,
      colorGain[0],
      colorGain[1],
      colorGain[2],
      colorBias[0],
      colorBias[1],
      colorBias[2],
      useLocal ? localDx : 0,
      useLocal ? localDy : 0,
      SUBJECT_LOCAL_MASK_LO,
      SUBJECT_LOCAL_MASK_HI,
    ],
    [
      imageShaderBilinear(near, w, h),
      imageShaderForFar(
        far,
        farScale,
        Math.abs(farShift.dx) > 1e-3 ||
          Math.abs(farShift.dy) > 1e-3 ||
          useLocal,
      ),
      imageShaderBilinear(mask, mw, mh),
    ],
  );
  const surface = Skia.Surface.MakeOffscreen(w, h);
  if (!surface) throw new Error('blend surface failed');
  const paint = Skia.Paint();
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}