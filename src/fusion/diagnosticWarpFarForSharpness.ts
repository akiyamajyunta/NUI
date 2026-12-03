import { Skia, type SkImage } from '@shopify/react-native-skia';
import { imageShaderForFar } from '@/imaging/downscale';
import type { PostScaleTranslationProbe, ScaleCorrectionReport } from '@/types';

/** ブレンドと同じ FAR 幾何（作業解像度へのスケール換算に出力サイズを使用） */
export type FarSharpAlignGeometry = {
  width: number;
  height: number;
  alignOffset: { dx: number; dy: number };
  scaleCorrection?: ScaleCorrectionReport;
  postScaleTranslation?: PostScaleTranslationProbe | null;
};

const FAR_ALIGN_FOR_SHARPNESS_SKSL = `
uniform shader imgFar;
uniform float farDx;
uniform float farDy;
uniform float farScale;
uniform float centerX;
uniform float centerY;

half4 main(float2 coord) {
  float2 center = float2(centerX, centerY);
  float2 shifted = coord - float2(farDx, farDy);
  float2 src = (shifted - center) / farScale + center;
  return imgFar.eval(src);
}
`;

/** 合成ブレンドと同じ拡大率・平行移動・alignOffset で FAR を NEAR 作業グリッドに再サンプル（診断専用） */
export function warpFarToNearWorkGrid(
  farWork: SkImage,
  workW: number,
  workH: number,
  geom: FarSharpAlignGeometry,
): SkImage {
  const sx = workW / geom.width;
  const sy = workH / geom.height;
  const post = geom.postScaleTranslation;
  const farDx = (geom.alignOffset.dx + (post?.applied ? post.appliedDx : 0)) * sx;
  const farDy = (geom.alignOffset.dy + (post?.applied ? post.appliedDy : 0)) * sy;
  const farScale = geom.scaleCorrection?.appliedScale ?? 1;
  const effect = Skia.RuntimeEffect.Make(FAR_ALIGN_FOR_SHARPNESS_SKSL);
  if (!effect) throw new Error('FAR align for sharpness SkSL failed');
  const centerX = workW / 2;
  const centerY = workH / 2;
  const hasTranslation = Math.abs(farDx) > 1e-3 || Math.abs(farDy) > 1e-3;
  const shader = effect.makeShaderWithChildren(
    [farDx, farDy, farScale, centerX, centerY],
    [imageShaderForFar(farWork, farScale, hasTranslation || Math.abs(farScale - 1) > 1e-3)],
  );
  const surface = Skia.Surface.MakeOffscreen(workW, workH);
  if (!surface) throw new Error('FAR align surface failed');
  const paint = Skia.Paint();
  paint.setShader(shader);
  surface.getCanvas().drawPaint(paint);
  const out = surface.makeImageSnapshot();
  surface.dispose();
  return out;
}