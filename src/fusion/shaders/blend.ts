export const BLEND_SKSL = `
uniform shader imgNear;
uniform shader imgFar;
uniform shader maskImg;
uniform float farDx;
uniform float farDy;
uniform float farScale;
uniform float farCenterX;
uniform float farCenterY;
uniform float maskScaleX;
uniform float maskScaleY;
uniform half3 colorGain;
uniform half3 colorBias;
uniform float localFarDx;
uniform float localFarDy;
uniform float maskLocalLo;
uniform float maskLocalHi;

half4 main(float2 coord) {
  half4 n = imgNear.eval(coord);
  float2 center = float2(farCenterX, farCenterY);
  half m = maskImg.eval(coord * float2(maskScaleX, maskScaleY)).r;
  float mHigh = smoothstep(maskLocalLo, maskLocalHi, m);
  float2 extra = float2(localFarDx, localFarDy) * mHigh;
  float2 shifted = coord - float2(farDx, farDy) - extra;
  float2 src = (shifted - center) / farScale + center;
  half4 f = imgFar.eval(src);
  f.rgb = clamp(f.rgb * colorGain + colorBias, 0.0, 1.0);
  return mix(f, n, m);
}
`;