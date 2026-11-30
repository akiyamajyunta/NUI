/** マスク値がこの範囲で局所 FAR 平行移動を付与（smoothstep） */
export const SUBJECT_LOCAL_MASK_LO = 0.5;
export const SUBJECT_LOCAL_MASK_HI = 0.85;

export type SubjectLocalResidual = { dx: number; dy: number };

export function scaleSubjectLocalResidualToOutput(
  dx: number,
  dy: number,
  previewW: number,
  previewH: number,
  outW: number,
  outH: number,
): SubjectLocalResidual {
  if (previewW <= 0 || previewH <= 0) return { dx: 0, dy: 0 };
  return {
    dx: dx * (outW / previewW),
    dy: dy * (outH / previewH),
  };
}