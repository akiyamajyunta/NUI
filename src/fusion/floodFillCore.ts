import { MASK_LOW_TEXTURE_HI, MASK_OVERRIDE_NEAR_SHARP_MAX } from '@/config/constants';
import { decodeSharpness } from '@/fusion/maskCore';
import { FLOOD_REASON, type FloodReasonCode, type FloodRejectBreakdown } from '@/fusion/floodFillDiag';
import type { NormalizedPoint } from '@/types';

function rgbAt(bytes: Uint8Array, w: number, x: number, y: number): [number, number, number] {
  const i = (y * w + x) * 4;
  return [bytes[i] / 255, bytes[i + 1] / 255, bytes[i + 2] / 255];
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function sharpAt(bytes: Uint8Array, w: number, x: number, y: number): number {
  return decodeSharpness(bytes[(y * w + x) * 4] / 255);
}

function lowTexture(
  nearSharp: Uint8Array,
  farSharp: Uint8Array,
  w: number,
  x: number,
  y: number,
): boolean {
  const sN = sharpAt(nearSharp, w, x, y);
  const sF = sharpAt(farSharp, w, x, y);
  return sN + sF < MASK_LOW_TEXTURE_HI;
}

function withinRadius(
  x: number,
  y: number,
  sx: number,
  sy: number,
  maxRadiusPx: number,
): boolean {
  const dx = x - sx;
  const dy = y - sy;
  return dx * dx + dy * dy <= maxRadiusPx * maxRadiusPx;
}

export function subjectPixel(point: NormalizedPoint, w: number, h: number): { x: number; y: number } {
  return {
    x: Math.min(w - 1, Math.max(0, Math.floor(point.x * w))),
    y: Math.min(h - 1, Math.max(0, Math.floor(point.y * h))),
  };
}

export type FloodFillInput = {
  nearBytes: Uint8Array;
  nearSharp: Uint8Array;
  farSharp: Uint8Array;
  w: number;
  h: number;
  subjectPoint: NormalizedPoint;
  colorDistMax: number;
  maxRadiusPx: number;
  farSharpMax: number;
};

export type FloodFillResult = {
  flood: Uint8Array;
  reasonMap: Uint8Array;
  breakdown: FloodRejectBreakdown;
};

function rejectReasonForNeighbor(
  input: FloodFillInput,
  seedColor: [number, number, number],
  sx: number,
  sy: number,
  nx: number,
  ny: number,
): FloodReasonCode {
  if (!withinRadius(nx, ny, sx, sy, input.maxRadiusPx)) return FLOOD_REASON.DISTANCE;
  const sF = sharpAt(input.farSharp, input.w, nx, ny);
  if (sF > input.farSharpMax) return FLOOD_REASON.FAR_SHARP;
  const sN = sharpAt(input.nearSharp, input.w, nx, ny);
  if (sN > MASK_OVERRIDE_NEAR_SHARP_MAX) return FLOOD_REASON.NEAR_SHARP;
  if (!lowTexture(input.nearSharp, input.farSharp, input.w, nx, ny)) {
    return FLOOD_REASON.NEAR_SHARP;
  }
  const c = rgbAt(input.nearBytes, input.w, nx, ny);
  if (colorDist(c, seedColor) > input.colorDistMax) return FLOOD_REASON.COLOR;
  return FLOOD_REASON.NONE;
}

function classifyInDisk(
  input: FloodFillInput,
  seedColor: [number, number, number],
  sx: number,
  sy: number,
  x: number,
  y: number,
  flooded: Uint8Array,
): FloodReasonCode {
  if (flooded[y * input.w + x]) return FLOOD_REASON.FLOODED;
  return rejectReasonForNeighbor(input, seedColor, sx, sy, x, y);
}

export function floodFillFromSubject(input: FloodFillInput): FloodFillResult {
  const n = input.w * input.h;
  const flood = new Uint8Array(n);
  const reasonMap = new Uint8Array(n);
  const { x: sx, y: sy } = subjectPixel(input.subjectPoint, input.w, input.h);
  const seedColor = rgbAt(input.nearBytes, input.w, sx, sy);

  const q: number[] = [sy * input.w + sx];
  flood[q[0]] = 1;
  reasonMap[q[0]] = FLOOD_REASON.FLOODED;
  let head = 0;
  while (head < q.length) {
    const idx = q[head];
    head += 1;
    const x = idx % input.w;
    const y = (idx - x) / input.w;
    const neighbors: [number, number][] = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || ny < 0 || nx >= input.w || ny >= input.h) continue;
      const ni = ny * input.w + nx;
      if (flood[ni]) continue;
      const reason = rejectReasonForNeighbor(input, seedColor, sx, sy, nx, ny);
      if (reason !== FLOOD_REASON.NONE) continue;
      flood[ni] = 1;
      reasonMap[ni] = FLOOD_REASON.FLOODED;
      q.push(ni);
    }
  }

  const breakdown: FloodRejectBreakdown = {
    diskPixels: 0,
    flooded: 0,
    already: 0,
    distance: 0,
    color: 0,
    farSharp: 0,
    nearSharp: 0,
    unreachable: 0,
  };
  for (let y = 0; y < input.h; y += 1) {
    for (let x = 0; x < input.w; x += 1) {
      if (!withinRadius(x, y, sx, sy, input.maxRadiusPx)) continue;
      breakdown.diskPixels += 1;
      const reason = classifyInDisk(input, seedColor, sx, sy, x, y, flood);
      reasonMap[y * input.w + x] = reason;
      switch (reason) {
        case FLOOD_REASON.FLOODED:
          breakdown.flooded += 1;
          break;
        case FLOOD_REASON.DISTANCE:
          breakdown.distance += 1;
          break;
        case FLOOD_REASON.COLOR:
          breakdown.color += 1;
          break;
        case FLOOD_REASON.FAR_SHARP:
          breakdown.farSharp += 1;
          break;
        case FLOOD_REASON.NEAR_SHARP:
          breakdown.nearSharp += 1;
          break;
        case FLOOD_REASON.NONE:
          breakdown.unreachable += 1;
          break;
        default:
          breakdown.already += 1;
          break;
      }
    }
  }
  return { flood, reasonMap, breakdown };
}