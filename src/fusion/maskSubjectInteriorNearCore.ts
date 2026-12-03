import { NEAR_MASK_ONE_THRESHOLD } from '@/fusion/maskNearExpandCore';

/** 成分外形(1)の内側で境界から到達不能な穴を 1 に埋める */
export function fillInteriorHolesInComponent(comp: Uint8Array, w: number, h: number): Uint8Array {
  const outside = new Uint8Array(w * h);
  const q: number[] = [];
  const enqueueOutside = (x: number, y: number) => {
    const i = y * w + x;
    if (comp[i]) return;
    if (outside[i]) return;
    outside[i] = 1;
    q.push(i);
  };
  for (let x = 0; x < w; x += 1) {
    enqueueOutside(x, 0);
    enqueueOutside(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    enqueueOutside(0, y);
    enqueueOutside(w - 1, y);
  }
  let head = 0;
  while (head < q.length) {
    const idx = q[head]!;
    head += 1;
    const x = idx % w;
    const y = (idx - x) / w;
    const push = (nx: number, ny: number) => {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
      const ni = ny * w + nx;
      if (comp[ni] || outside[ni]) return;
      outside[ni] = 1;
      q.push(ni);
    };
    push(x - 1, y);
    push(x + 1, y);
    push(x, y - 1);
    push(x, y + 1);
  }
  const filled = new Uint8Array(comp);
  for (let i = 0; i < w * h; i += 1) {
    if (!comp[i] && !outside[i]) {
      filled[i] = 1;
    }
  }
  return filled;
}

/** 穴埋め済み成分に NEAR=1 オーバーレイを載せ、マスクとチャネル max */
export function mergeMaskWithSubjectInteriorNear(
  rgba: Uint8Array,
  filledComponent: Uint8Array,
  w: number,
  h: number,
  stride = 4,
): Uint8Array {
  const out = new Uint8Array(rgba);
  for (let i = 0; i < w * h; i += 1) {
    if (!filledComponent[i]) continue;
    const o = i * stride;
    const nearOne = NEAR_MASK_ONE_THRESHOLD;
    const boosted = Math.max(out[o], nearOne);
    out[o] = boosted;
    out[o + 1] = boosted;
    out[o + 2] = boosted;
  }
  return out;
}