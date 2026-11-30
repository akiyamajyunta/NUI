import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { saveImageToGallery } from '@/imaging/saveImage';
import { ensureFileUriForMediaLibrary } from '@/imaging/mediaLibraryUri';
import { burnDiagnosticTextDocument, writeCacheJpegNamed } from '@/imaging/diagnosticScreenshot';
import {
  buildDiagnosticArtifactFilename,
  type DiagnosticScreenshotMeta,
} from '@/imaging/diagnosticScreenshotCore';
import { formatDiagnosticReportShort } from '@/perf/diagnosticReport';
import type { DiagnosticReportData } from '@/perf/diagnosticReport';
import { logError } from '@/util/log';

export async function writeShortDiagnosticTxtToCache(
  text: string,
  filename: string,
): Promise<string> {
  const dir = FileSystem.cacheDirectory;
  if (!dir) throw new Error('キャッシュディレクトリがありません');
  const path = `${dir}${filename}`;
  await FileSystem.writeAsStringAsync(path, text, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  return path.startsWith('file://') ? path : `file://${path}`;
}

/** .txt をアルバム保存を試みる。失敗時は焼き込み画像 URI を返す */
export async function saveShortDiagnosticReportArtifact(
  report: DiagnosticReportData | null,
  meta: DiagnosticScreenshotMeta,
  at: Date,
): Promise<{ mode: 'txt' | 'image'; saved: boolean }> {
  const text =
    report != null
      ? formatDiagnosticReportShort(report)
      : '=== 診断（短縮） ===\n（診断データ未取得）';
  const baseName = buildDiagnosticArtifactFilename(meta, at, 'diag_short', 'txt');
  const cacheTxt = await writeShortDiagnosticTxtToCache(text, baseName);
  if (Platform.OS !== 'android') {
    try {
      await saveImageToGallery(cacheTxt);
      return { mode: 'txt', saved: true };
    } catch (e) {
      logError('imaging', 'diag short txt gallery save failed, burning image', e);
    }
  }
  try {
    const lines = [
      `${meta.captureSerial >= 0 ? `#${String(meta.captureSerial).padStart(2, '0')}` : '#--'} 短縮診断`,
      ...text.split('\n'),
    ];
    const stamped = burnDiagnosticTextDocument(lines);
    const jpgName = buildDiagnosticArtifactFilename(meta, at, 'diag_short', 'jpg');
    const dir = FileSystem.cacheDirectory;
    if (!dir) throw new Error('キャッシュディレクトリがありません');
    const jpgUri = await writeCacheJpegNamed(stamped, jpgName);
    await saveImageToGallery(ensureFileUriForMediaLibrary(jpgUri));
    return { mode: 'image', saved: true };
  } catch (e2) {
    logError('imaging', 'diag short burned image save failed', e2);
    return { mode: 'image', saved: false };
  }
}