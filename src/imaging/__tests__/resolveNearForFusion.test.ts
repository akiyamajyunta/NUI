/* eslint-disable import/first -- jest.mock must precede imports */
jest.mock('@/imaging/nearPreload', () => ({
  consumeNearPreload: jest.fn(),
}));

jest.mock('@/imaging/loadImage', () => ({
  loadImage: jest.fn(),
}));

import { loadImage } from '@/imaging/loadImage';
import { consumeNearPreload } from '@/imaging/nearPreload';
import { resolveNearForFusion } from '@/imaging/resolveNearForFusion';

const mockedConsume = consumeNearPreload as jest.MockedFunction<typeof consumeNearPreload>;
const mockedLoad = loadImage as jest.MockedFunction<typeof loadImage>;

const nearUri = 'file:///near.jpg';
const fallbackLoaded = {
  image: { id: 'fallback' },
  width: 1,
  height: 1,
  uri: nearUri,
  orientation: 'up',
} as never;
const preloaded = {
  image: { id: 'preloaded' },
  width: 1,
  height: 1,
  uri: nearUri,
  orientation: 'up',
} as never;

describe('resolveNearForFusion', () => {
  beforeEach(() => {
    mockedConsume.mockReset();
    mockedLoad.mockReset();
    mockedLoad.mockResolvedValue(fallbackLoaded);
  });

  it('プリロード有効かつ consume 成功なら loadImage を呼ばず再利用する', async () => {
    mockedConsume.mockResolvedValue({
      loaded: preloaded,
      totalMs: 100,
      completedBeforeFuse: true,
    });
    const out = await resolveNearForFusion(nearUri, performance.now(), true);
    expect(out.preloadUsed).toBe(true);
    expect(out.loaded).toBe(preloaded);
    expect(out.preloadTotalMs).toBe(100);
    expect(out.preloadCompletedBeforeFuse).toBe(true);
    expect(mockedLoad).not.toHaveBeenCalled();
  });

  it('プリロード有効だが consume が null なら通常の loadImage に戻る', async () => {
    mockedConsume.mockResolvedValue(null);
    const out = await resolveNearForFusion(nearUri, performance.now(), true);
    expect(out.preloadUsed).toBe(false);
    expect(out.loaded).toBe(fallbackLoaded);
    expect(mockedLoad).toHaveBeenCalledTimes(1);
    expect(mockedLoad.mock.calls[0][0]).toBe(nearUri);
  });

  it('プリロード中の loadImage 失敗なら通常の loadImage に戻る', async () => {
    mockedConsume.mockRejectedValue(new Error('preload read failed'));
    const out = await resolveNearForFusion(nearUri, performance.now(), true);
    expect(out.preloadUsed).toBe(false);
    expect(out.loaded).toBe(fallbackLoaded);
    expect(mockedLoad).toHaveBeenCalledTimes(1);
  });

  it('プリロード無効なら常に loadImage のみ', async () => {
    const out = await resolveNearForFusion(nearUri, performance.now(), false);
    expect(out.preloadUsed).toBe(false);
    expect(mockedConsume).not.toHaveBeenCalled();
    expect(mockedLoad).toHaveBeenCalledTimes(1);
  });
});