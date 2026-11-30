import { FilterMode, MipmapMode, Skia, TileMode } from '@shopify/react-native-skia';
import * as FileSystem from 'expo-file-system/legacy';
import type { ImageLoadTiming, LoadedImageInfo } from '@/types';
import { IMAGE_READ_API, IMAGE_READ_BUFFER_NOTE } from '@/imaging/loadImageConstants';
import { logUri } from '@/util/log';

export type LoadImageProgress = (stage: string) => void;

export { IMAGE_READ_API, IMAGE_READ_BUFFER_NOTE };

const NEAR_REPEAT_READ_THRESHOLD_MS = 200;

export type LoadImageOptions = {
  role?: 'near' | 'far';
  /** NEAR で readMs が閾値超のとき 2 回目読込を計測 */
  measureRepeatRead?: boolean;
};

function toFileUri(pathOrUri: string): string {
  if (pathOrUri.startsWith('file://') || pathOrUri.startsWith('content://')) {
    return pathOrUri;
  }
  return `file://${pathOrUri}`;
}

async function statFileSizeBytes(loadUri: string): Promise<number | null> {
  try {
    const info = await FileSystem.getInfoAsync(loadUri);
    if (info.exists && typeof info.size === 'number') {
      return info.size;
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function measureRepeatFromUri(loadUri: string): Promise<number> {
  const t = performance.now();
  await Skia.Data.fromURI(loadUri);
  return performance.now() - t;
}

export async function loadImage(
  uri: string,
  orientation?: unknown,
  onProgress?: LoadImageProgress,
  options?: LoadImageOptions,
): Promise<LoadedImageInfo> {
  // EXIF は Skia が適用する。向き文字列で先に回すと二重回転になる。
  void orientation;
  const loadUri = toFileUri(uri);
  logUri('imaging', 'loadImage', loadUri);
  let fileSizeBytes = await statFileSizeBytes(loadUri);
  const tRead = performance.now();
  const data = await Skia.Data.fromURI(loadUri);
  const readMs = performance.now() - tRead;
  onProgress?.('decode');
  const tDecode = performance.now();
  const image = Skia.Image.MakeImageFromEncoded(data);
  const decodeMs = performance.now() - tDecode;
  if (!image) {
    throw new Error('画像のデコードに失敗しました');
  }
  const tGpu = performance.now();
  const shader = image.makeShaderOptions(
    TileMode.Clamp,
    TileMode.Clamp,
    FilterMode.Nearest,
    MipmapMode.None,
  );
  shader.dispose();
  const gpuMs = performance.now() - tGpu;

  const wantRepeat =
    options?.measureRepeatRead === true ||
    (options?.role === 'near' && readMs > NEAR_REPEAT_READ_THRESHOLD_MS);
  let repeatReadMs: number | null = null;
  if (wantRepeat) {
    repeatReadMs = await measureRepeatFromUri(loadUri);
  }

  const loadTiming: ImageLoadTiming = {
    readMs,
    decodeMs,
    orientationMs: 0,
    gpuMs,
    orientationIncludedInDecode: true,
    fileSizeBytes,
    readApi: IMAGE_READ_API,
    bufferNote: IMAGE_READ_BUFFER_NOTE,
    repeatReadMs,
  };
  onProgress?.('ready');
  return {
    image,
    width: image.width(),
    height: image.height(),
    uri: loadUri,
    orientation: 'up',
    loadTiming,
  };
}