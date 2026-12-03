import { formatCaptureSerialLabel } from '@/imaging/diagnosticScreenshotCore';
import type { CaptureCollectRegion } from '@/fusion/captureDataCollectRegions';
import type { FusionResult } from '@/types';

export type CaptureCollectColumn = 'allOff' | 'sharpFarAfterAlignOn' | 'nearBias010';

export type CaptureCollectRunMeta = {
  column: CaptureCollectColumn;
  label: string;
  sharpFarAfterAlign: boolean;
  nearBias: number;
  result: FusionResult;
};

function formatGain(result: FusionResult): string {
  const t = result.postScaleTranslation;
  if (t?.applied) return t.nccGain.toFixed(5);
  const s = result.scaleCorrection;
  if (s) return s.minGain.toFixed(4);
  return '—';
}

function formatTranslationApplied(result: FusionResult): string {
  const t = result.postScaleTranslation;
  if (!t) return '—';
  return t.applied ? 'あり' : 'なし';
}

function formatDxDy(result: FusionResult): { dx: string; dy: string } {
  const t = result.postScaleTranslation;
  if (t?.applied) {
    return { dx: t.appliedDx.toFixed(2), dy: t.appliedDy.toFixed(2) };
  }
  if (t) {
    return { dx: t.dxOutput.toFixed(2), dy: t.dyOutput.toFixed(2) };
  }
  return { dx: '—', dy: '—' };
}

function formatScale(result: FusionResult): string {
  const sc = result.scaleCorrection;
  if (sc) return sc.appliedScale.toFixed(4);
  return '—';
}

function formatSubjectShift(result: FusionResult): { dx: string; dy: string } {
  return {
    dx: result.alignOffset.dx.toFixed(2),
    dy: result.alignOffset.dy.toFixed(2),
  };
}

function formatColumnBlock(run: CaptureCollectRunMeta): string[] {
  const { dx, dy } = formatDxDy(run.result);
  const shift = formatSubjectShift(run.result);
  const lines = [
    `【${run.label}】`,
    `sharpFarAfterAlign=${run.sharpFarAfterAlign ? 'ON' : 'OFF'}`,
    `nearBias=${run.nearBias.toFixed(3)}`,
    `平行移動適用=${formatTranslationApplied(run.result)}`,
    `gain=${formatGain(run.result)}`,
    `dx=${dx}`,
    `dy=${dy}`,
    `scale=${formatScale(run.result)}`,
    `被写体ずれ dx=${shift.dx} dy=${shift.dy} 位置合わせ適用=${run.result.alignOffsetApplied ? 'あり' : 'なし'}`,
    `totalMs=${Math.round(run.result.timings.totalMs)}`,
  ];
  return lines;
}

function formatRegionLine(r: CaptureCollectRegion): string {
  return `${r.label} x=${r.x} y=${r.y} w=${r.width} h=${r.height}`;
}

export function formatCaptureDataCollectClipboard(
  captureSerial: number,
  runs: CaptureCollectRunMeta[],
  regions: CaptureCollectRegion[],
): string {
  const lines: string[] = ['=== 撮影データ収集 ===', `連番 ${formatCaptureSerialLabel(captureSerial)}`];
  for (const run of runs) {
    lines.push('');
    lines.push(...formatColumnBlock(run));
  }
  lines.push('', '【比較領域・出力座標】', ...regions.map(formatRegionLine));
  return lines.join('\n');
}
