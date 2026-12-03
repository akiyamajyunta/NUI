import { formatCaptureSerialLabel } from '@/imaging/diagnosticScreenshotCore';
import type { CompareRegion } from '@/fusion/sharpFarAlignCompareDiffCore';

export function formatSharpFarAlignCompareReport(
  captureSerial: number,
  runs: { sharpFarAfterAlign: boolean; totalMs: number }[],
): string {
  const lines: string[] = [];
  lines.push('=== FAR鮮鋭度 本番比較 ===');
  lines.push(`連番 ${formatCaptureSerialLabel(captureSerial)}`);
  for (const r of runs) {
    lines.push(
      `sharpFarAfterAlign ${r.sharpFarAfterAlign ? 'ON' : 'OFF'} / 合成 total ${Math.round(r.totalMs)}ms`,
    );
  }
  return lines.join('\n');
}

function formatRegionLine(r: CompareRegion): string {
  return `${r.label} x=${r.x} y=${r.y} w=${r.width} h=${r.height}`;
}

/** 短縮診断＋比較タイミング＋領域座標 */
export function formatSharpFarAlignCompareClipboard(
  shortDiagnostic: string,
  captureSerial: number,
  runs: { sharpFarAfterAlign: boolean; totalMs: number }[],
  regions: CompareRegion[],
): string {
  const extra = [
    '',
    formatSharpFarAlignCompareReport(captureSerial, runs),
    '【比較領域・出力座標】',
    ...regions.map(formatRegionLine),
  ];
  return `${shortDiagnostic.trim()}\n${extra.join('\n')}`;
}