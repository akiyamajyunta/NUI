export const LOCAL_ALIGN_WINDOW_PX = 160;
export const LOCAL_ALIGN_SEARCH_RANGE_PX = 8;
/** 診断専用: ±8 張り付き疑い時に併記する広い探索 */
export const LOCAL_ALIGN_SEARCH_RANGE_WIDE_PX = 16;

/** dx/dy の符号: NEAR 固定・FAR を +dx 右・+dy 下へ平行移動したときの残り合わせ */
export const LOCAL_ALIGN_DX_DY_CONVENTION =
  'NEAR固定・FAR移動(+dx=右,+dy=下,farSampleAt準拠)';

export type LocalPointAlignSample = {
  dx: number;
  dy: number;
  ncc: number;
  /** 探索が ±range の X 端に張り付いた */
  stuckX: boolean;
  /** 探索が ±range の Y 端に張り付いた */
  stuckY: boolean;
};

export type LocalPointAlignDiagnostic = {
  windowPx: number;
  /** 合成プレビュー出力の分析長辺（作業解像度 workLongSide ではない） */
  analysisLongSide: number;
  previewW: number;
  previewH: number;
  searchRangePx: number;
  searchRangeWidePx: number;
  appliedScale: number;
  globalDx: number;
  globalDy: number;
  subject: LocalPointAlignSample;
  background: LocalPointAlignSample;
  /** 診断専用 ±16px 探索 */
  subjectWide: LocalPointAlignSample;
  backgroundWide: LocalPointAlignSample;
};

function stuckLabel(s: LocalPointAlignSample): string {
  if (!s.stuckX && !s.stuckY) return '張付なし';
  const parts: string[] = [];
  if (s.stuckX) parts.push('X端');
  if (s.stuckY) parts.push('Y端');
  return `張付${parts.join('+')}`;
}

function formatSamplePair(narrow: LocalPointAlignSample, wide: LocalPointAlignSample, wideRange: number): string {
  const core = (s: LocalPointAlignSample) =>
    `dx${s.dx >= 0 ? '+' : ''}${s.dx.toFixed(0)} dy${s.dy >= 0 ? '+' : ''}${s.dy.toFixed(0)} NCC${s.ncc.toFixed(3)} ${stuckLabel(s)}`;
  return `${core(narrow)} [広±${wideRange}:${core(wide)}]`;
}

export function formatLocalPointAlignShortLine(d: LocalPointAlignDiagnostic): string {
  const meta =
    `符号${LOCAL_ALIGN_DX_DY_CONVENTION} / 窓${d.windowPx}px@${d.previewW}×${d.previewH}(合成プレビュー出力・非作業解像度) / 探索±${d.searchRangePx}px・診断広±${d.searchRangeWidePx}px`;
  return `局所ズレ（scale${d.appliedScale.toFixed(3)} gdx${d.globalDx.toFixed(1)} gdy${d.globalDy.toFixed(1)}）被写体 ${formatSamplePair(d.subject, d.subjectWide, d.searchRangeWidePx)} / 背景 ${formatSamplePair(d.background, d.backgroundWide, d.searchRangeWidePx)} | ${meta}`;
}

export function formatLocalPointAlignTextLines(d: LocalPointAlignDiagnostic): string[] {
  const row = (label: string, s: LocalPointAlignSample, sw: LocalPointAlignSample) =>
    `  ${label}: ±${d.searchRangePx} 残dx=${s.dx.toFixed(2)} dy=${s.dy.toFixed(2)} NCC=${s.ncc.toFixed(4)} (${stuckLabel(s)}) / 広±${d.searchRangeWidePx} dx=${sw.dx.toFixed(2)} dy=${sw.dy.toFixed(2)} NCC=${sw.ncc.toFixed(4)} (${stuckLabel(sw)})`;
  return [
    `【局所ズレ（補正後）】`,
    `  符号: ${LOCAL_ALIGN_DX_DY_CONVENTION}`,
    `  窓 ${d.windowPx}px on 合成プレビュー出力 ${d.previewW}×${d.previewH}px（作業解像度ではない・分析長辺${d.analysisLongSide}）`,
    `  局所探索 ±${d.searchRangePx}px（端ヒット=張り付き）・診断併記 ±${d.searchRangeWidePx}px`,
    `  全体補正 scale=${d.appliedScale.toFixed(4)} dx=${d.globalDx.toFixed(2)} dy=${d.globalDy.toFixed(2)}`,
    row('被写体点', d.subject, d.subjectWide),
    row('背景点', d.background, d.backgroundWide),
  ];
}