import { MASK_EPS } from '@/config/constants';
import { decodeSharpness, normalizedDiff, rawMaskValue } from '@/fusion/maskCore';
import type { FusionParams } from '@/types';

export type MaskPointSampleValues = {
  sN: number;
  sF: number;
  d: number;
  c: number;
  m0: number;
  m0FromFormula: number;
  mask: number | null;
  byteNear: number;
  byteFar: number;
};

export type MaskPointSampleMaps = {
  w: number;
  h: number;
  nearBytes: Uint8Array;
  farBytes: Uint8Array;
  rawBytes: Uint8Array;
  maskBytes: Uint8Array | null;
  params: FusionParams;
};

function readR(bytes: Uint8Array, w: number, x: number, y: number): number {
  return bytes[(y * w + x) * 4];
}

function readChannel(bytes: Uint8Array, w: number, x: number, y: number, off: number): number {
  return bytes[(y * w + x) * 4 + off] / 255;
}

function valuesAt(
  maps: MaskPointSampleMaps,
  x: number,
  y: number,
): MaskPointSampleValues {
  const bn = readR(maps.nearBytes, maps.w, x, y);
  const bf = readR(maps.farBytes, maps.w, x, y);
  const sN = decodeSharpness(bn / 255);
  const sF = decodeSharpness(bf / 255);
  const c = readChannel(maps.rawBytes, maps.w, x, y, 1);
  const m0Byte = readChannel(maps.rawBytes, maps.w, x, y, 2);
  const m0FromFormula = rawMaskValue(sN, sF, maps.params);
  let mask: number | null = null;
  if (maps.maskBytes) {
    mask = readR(maps.maskBytes, maps.w, x, y) / 255;
  }
  return {
    sN,
    sF,
    d: normalizedDiff(sN, sF, MASK_EPS),
    c,
    m0: m0Byte,
    m0FromFormula,
    mask,
    byteNear: bn,
    byteFar: bf,
  };
}

function averageValues(list: MaskPointSampleValues[]): MaskPointSampleValues {
  const n = list.length;
  if (n === 0) {
    return {
      sN: 0,
      sF: 0,
      d: 0,
      c: 0,
      m0: 0,
      m0FromFormula: 0,
      mask: null,
      byteNear: 0,
      byteFar: 0,
    };
  }
  const sum = list.reduce(
    (acc, v) => {
      acc.sN += v.sN;
      acc.sF += v.sF;
      acc.d += v.d;
      acc.c += v.c;
      acc.m0 += v.m0;
      acc.m0FromFormula += v.m0FromFormula;
      acc.byteNear += v.byteNear;
      acc.byteFar += v.byteFar;
      if (v.mask != null) acc.maskSum += v.mask;
      acc.maskCount += v.mask != null ? 1 : 0;
      return acc;
    },
    {
      sN: 0,
      sF: 0,
      d: 0,
      c: 0,
      m0: 0,
      m0FromFormula: 0,
      maskSum: 0,
      maskCount: 0,
      byteNear: 0,
      byteFar: 0,
    },
  );
  return {
    sN: sum.sN / n,
    sF: sum.sF / n,
    d: sum.d / n,
    c: sum.c / n,
    m0: sum.m0 / n,
    m0FromFormula: sum.m0FromFormula / n,
    mask: sum.maskCount > 0 ? sum.maskSum / sum.maskCount : null,
    byteNear: Math.round(sum.byteNear / n),
    byteFar: Math.round(sum.byteFar / n),
  };
}

export function sampleMaskPoint(
  maps: MaskPointSampleMaps,
  x: number,
  y: number,
): { center: MaskPointSampleValues; avg3x3: MaskPointSampleValues } {
  const list: MaskPointSampleValues[] = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const px = Math.min(maps.w - 1, Math.max(0, x + dx));
      const py = Math.min(maps.h - 1, Math.max(0, y + dy));
      list.push(valuesAt(maps, px, py));
    }
  }
  return { center: valuesAt(maps, x, y), avg3x3: averageValues(list) };
}

function fmt(v: number, digits: number): string {
  if (!Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

function formatBlock(label: string, v: MaskPointSampleValues): string[] {
  const mask =
    v.mask != null ? fmt(v.mask, 3) : '—';
  return [
    `${label} sN=${fmt(v.sN, 4)} sF=${fmt(v.sF, 4)} d=${fmt(v.d, 4)}`,
    `${label} c=${fmt(v.c, 3)} m0=${fmt(v.m0, 3)} 最終mask=${mask}`,
    `${label} 8bit NEAR=${v.byteNear} FAR=${v.byteFar}`,
  ];
}

export function formatMaskPointSampleText(
  x: number,
  y: number,
  center: MaskPointSampleValues,
  avg3x3: MaskPointSampleValues,
  workW: number,
  workH: number,
): string {
  const lines = [
    `タップ 作業座標 (${x},${y}) / ${workW}×${workH}`,
    ...formatBlock('中心', center),
    ...formatBlock('3×3平均', avg3x3),
  ];
  return lines.join('\n');
}