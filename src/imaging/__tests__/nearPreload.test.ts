/* eslint-disable import/first -- jest.mock must precede imports */
jest.mock('@/imaging/loadImage', () => ({
  loadImage: jest.fn(),
}));

import { loadImage } from '@/imaging/loadImage';
import {
  clearNearPreload,
  consumeNearPreload,
  getNearPreloadTraceSnapshot,
  startNearPreload,
} from '@/imaging/nearPreload';

const mockedLoad = loadImage as jest.MockedFunction<typeof loadImage>;

describe('nearPreload', () => {
  beforeEach(() => {
    clearNearPreload();
    mockedLoad.mockReset();
  });

  it('プリロードを再利用する（同一 URI で loadImage は1回だけ）', async () => {
    const loaded = {
      image: {},
      width: 1,
      height: 1,
      uri: 'file:///near.jpg',
      orientation: 'up',
      loadTiming: {
        readMs: 500,
        decodeMs: 10,
        orientationMs: 0,
        gpuMs: 1,
        orientationIncludedInDecode: true,
        fileSizeBytes: 100,
        readApi: 'Skia.Data.fromURI',
        bufferNote: 'test',
        repeatReadMs: null,
      },
    };
    mockedLoad.mockResolvedValue(loaded as never);
    startNearPreload('file:///near.jpg');
    await new Promise((r) => setTimeout(r, 0));
    const fuseStart = performance.now();
    const consumed = await consumeNearPreload('file:///near.jpg', fuseStart);
    expect(consumed?.loaded).toBe(loaded);
    expect(mockedLoad).toHaveBeenCalledTimes(1);
  });

  it('再撮影 clear 後は consume が no_entry', async () => {
    mockedLoad.mockResolvedValue({} as never);
    startNearPreload('file:///near.jpg');
    clearNearPreload('re_shutter');
    const consumed = await consumeNearPreload('file:///near.jpg', performance.now());
    expect(consumed).toBeNull();
    expect(getNearPreloadTraceSnapshot().consumeState).toBe('no_entry');
    expect(getNearPreloadTraceSnapshot().lastClearReason).toBe('re_shutter');
  });

  it('URI が違えば consume は null（合成側は通常読み込みへ）', async () => {
    mockedLoad.mockResolvedValue({} as never);
    startNearPreload('file:///a.jpg');
    const consumed = await consumeNearPreload('file:///b.jpg', performance.now());
    expect(consumed).toBeNull();
  });
});