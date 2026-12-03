import { fillInteriorHolesInComponent } from '@/fusion/maskSubjectInteriorNearCore';

describe('fillInteriorHolesInComponent', () => {
  it('外周から届かない穴を内部で埋める', () => {
    const w = 5;
    const h = 5;
    const comp = new Uint8Array(w * h);
    const ring = [
      '.....',
      '.###.',
      '.#.#.',
      '.###.',
      '.....',
    ];
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (ring[y]![x] === '#') comp[y * w + x] = 1;
      }
    }
    const filled = fillInteriorHolesInComponent(comp, w, h);
    expect(filled[2 * w + 2]).toBe(1);
    expect(filled[0]).toBe(0);
  });
});