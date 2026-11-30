/** 洪水塗りの画素分類（1 バイト） */
export const FLOOD_REASON = {
  NONE: 0,
  FLOODED: 1,
  ALREADY: 2,
  DISTANCE: 3,
  FAR_SHARP: 4,
  NEAR_SHARP: 5,
  COLOR: 6,
} as const;

export type FloodReasonCode = (typeof FLOOD_REASON)[keyof typeof FLOOD_REASON];

export type FloodRejectBreakdown = {
  diskPixels: number;
  flooded: number;
  already: number;
  distance: number;
  color: number;
  farSharp: number;
  nearSharp: number;
  unreachable: number;
};

export type FloodRejectPct = {
  flooded: number;
  already: number;
  distance: number;
  color: number;
  farSharp: number;
  nearSharp: number;
  unreachable: number;
};

export function floodReasonToRgba(reason: FloodReasonCode): [number, number, number] {
  switch (reason) {
    case FLOOD_REASON.FLOODED:
      return [255, 255, 255];
    case FLOOD_REASON.ALREADY:
      return [40, 40, 40];
    case FLOOD_REASON.DISTANCE:
      return [140, 140, 140];
    case FLOOD_REASON.FAR_SHARP:
      return [60, 120, 255];
    case FLOOD_REASON.NEAR_SHARP:
      return [255, 220, 60];
    case FLOOD_REASON.COLOR:
      return [255, 70, 70];
    default:
      return [30, 30, 30];
  }
}

export function reasonMapToRgba(reasonMap: Uint8Array, w: number, h: number): Uint8Array {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    const [r, g, b] = floodReasonToRgba(reasonMap[i] as FloodReasonCode);
    const o = i * 4;
    rgba[o] = r;
    rgba[o + 1] = g;
    rgba[o + 2] = b;
    rgba[o + 3] = 255;
  }
  return rgba;
}

export function breakdownToPercent(b: FloodRejectBreakdown): FloodRejectPct {
  const total = b.diskPixels > 0 ? b.diskPixels : 1;
  return {
    flooded: b.flooded / total,
    already: b.already / total,
    distance: b.distance / total,
    color: b.color / total,
    farSharp: b.farSharp / total,
    nearSharp: b.nearSharp / total,
    unreachable: b.unreachable / total,
  };
}

export function formatFloodRejectShortLine(pct: FloodRejectPct): string {
  const p = (v: number) => `${(v * 100).toFixed(1)}%`;
  return (
    `洪水拒否 塗り${p(pct.flooded)} 済み${p(pct.already)} 距離${p(pct.distance)} ` +
    `FAR尖${p(pct.farSharp)} NEAR尖${p(pct.nearSharp)} 色${p(pct.color)} 未接続${p(pct.unreachable)}`
  );
}