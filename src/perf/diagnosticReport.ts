import type { CaptureSegmentTimings } from '@/perf/timelineSegments';
import { formatFloodRejectShortLine } from '@/fusion/floodFillDiag';
import { formatSilhouetteStageLine } from '@/fusion/maskSilhouetteDiag';
import {
  formatLocalPointAlignShortLine,
  formatLocalPointAlignTextLines,
} from '@/perf/localPointAlignDiag';
import type {
  ClosedLoopRetryReport,
  FocusABeforeShotReport,
  FusionParams,
  FusionTimings,
  HoldBackgroundFocusSessionStats,
  MaskDiagnostics,
  RangeStats,
  FusionLoadDetail,
  PostScaleTranslationProbe,
  ScaleCorrectionReport,
} from '@/types';
import type {
  DiagnosticPointLayout,
  FusionQualityTable,
  MaskBucketStats,
} from '@/perf/fusionDiagnostics';
import type { FocusVerifyResult } from '@/perf/focusVerify';
import { captureOrderLabel, captureShotPlan } from '@/camera/captureOrder';
import { clearReasonLabel } from '@/imaging/preloadLabels';
import type { CaptureOrder } from '@/config/constants';
import type { AlignScaleDiagnostic } from '@/perf/alignScaleDiagnostic';

export function sharpnessRatioPct(output: number, reference: number): number {
  if (reference <= 0) return output <= 0 ? 100 : 0;
  return (output / reference) * 100;
}

export type PassthroughSharpnessReport = {
  forceNear: {
    subjectVsNearOrigPct: number;
    backgroundVsNearOrigPct: number;
    subjectVsNormalFusedPct: number;
    backgroundVsNormalFusedPct: number;
  };
  forceFar: {
    subjectVsFarOrigPct: number;
    backgroundVsFarOrigPct: number;
    subjectVsNormalFusedPct: number;
    backgroundVsNormalFusedPct: number;
  };
};

/** 通常合成の画質表と、パススルー出力の画質表から鮮鋭度比（％）を算出 */
export function buildPassthroughSharpnessReport(
  normal: FusionQualityTable,
  forceNear: FusionQualityTable,
  forceFar: FusionQualityTable,
): PassthroughSharpnessReport {
  return {
    forceNear: {
      subjectVsNearOrigPct: sharpnessRatioPct(
        forceNear.atSubjectPoint.fused,
        normal.atSubjectPoint.near,
      ),
      backgroundVsNearOrigPct: sharpnessRatioPct(
        forceNear.atBackgroundPoint.fused,
        normal.atBackgroundPoint.near,
      ),
      subjectVsNormalFusedPct: sharpnessRatioPct(
        forceNear.atSubjectPoint.fused,
        normal.atSubjectPoint.fused,
      ),
      backgroundVsNormalFusedPct: sharpnessRatioPct(
        forceNear.atBackgroundPoint.fused,
        normal.atBackgroundPoint.fused,
      ),
    },
    forceFar: {
      subjectVsFarOrigPct: sharpnessRatioPct(
        forceFar.atSubjectPoint.fused,
        normal.atSubjectPoint.far,
      ),
      backgroundVsFarOrigPct: sharpnessRatioPct(
        forceFar.atBackgroundPoint.fused,
        normal.atBackgroundPoint.far,
      ),
      subjectVsNormalFusedPct: sharpnessRatioPct(
        forceFar.atSubjectPoint.fused,
        normal.atSubjectPoint.fused,
      ),
      backgroundVsNormalFusedPct: sharpnessRatioPct(
        forceFar.atBackgroundPoint.fused,
        normal.atBackgroundPoint.fused,
      ),
    },
  };
}

export type DiagnosticReportData = {
  generatedAtIso: string;
  sourceFrom: 'capture' | 'import';
  strategyId?: string;
  captureOrder?: CaptureOrder;
  captureMs?: number;
  focusVerify?: FocusVerifyResult | null;
  captureSize?: { width: number; height: number };
  outputPreview: { width: number; height: number };
  /** ギャラリー保存時と同じフル解像度 fuse の出力寸法（想定） */
  outputFull: { width: number; height: number } | null;
  previewLongSide: number;
  workLongSide: number;
  captureSegments: CaptureSegmentTimings | null;
  closedLoop: ClosedLoopRetryReport | null;
  pointLayout: DiagnosticPointLayout | null;
  align: {
    dx: number;
    dy: number;
    estimatedDx: number;
    estimatedDy: number;
    offsetApplied: boolean;
    confidence: number;
    warning: boolean;
    performanceNote?: string;
    subpixelNote?: string;
  };
  /** 同時探索を設定で有効にしたときだけ入る */
  alignScaleProbe: AlignScaleDiagnostic | null;
  /** 合成に適用した拡大率と、適用前後の NCC */
  scaleCorrection: ScaleCorrectionReport | null;
  /** 拡大率適用後の平行移動探索（診断のみ） */
  postScaleTranslation: PostScaleTranslationProbe | null;
  loadDetail: FusionLoadDetail | null;
  focusABeforeShot: FocusABeforeShotReport | null;
  holdBackgroundFocus: HoldBackgroundFocusSessionStats | null;
  quality: FusionQualityTable | null;
  mask: MaskBucketStats | null;
  /** 鮮鋭度マップ S_near・S_far と正規化差 d の値域（作業解像度） */
  maskInputs: MaskDiagnostics | null;
  fusionParams: FusionParams;
  timings?: FusionTimings;
  maskPostProcess?: import('@/types').MaskPostProcessRuntime | null;
  maskOverride?: import('@/types').MaskOverrideReport | null;
  maskSilhouette?: import('@/types').MaskSilhouetteReport | null;
  localPointAlign?: import('@/perf/localPointAlignDiag').LocalPointAlignDiagnostic | null;
  passthrough: PassthroughSharpnessReport | null;
};

function fmtVar(v: number): string {
  return v < 0.0001 ? v.toExponential(2) : v.toFixed(5);
}

function fmtRange(r: RangeStats, digits: number): string {
  return `最小 ${r.min.toFixed(digits)} / 中央値 ${r.median.toFixed(digits)} / 最大 ${r.max.toFixed(digits)}`;
}

function pct(v: number): string {
  return `${v.toFixed(1)}%`;
}

function fmtFocusSeg(label: string, seg: { executed: boolean; ms?: number }): string {
  const ms = seg.ms != null ? `${Math.round(seg.ms)}ms` : '—';
  return `${label}: ${seg.executed ? '実行' : 'スキップ'} ${ms}`;
}

function formatGrid4x4(title: string, grid: number[][], w: number, h: number): string[] {
  const out = [`${title}（分析 ${w}×${h}px、行=上→下 / 列=左→右）`];
  grid.forEach((row, ri) => {
    const cells = row.map((v) => fmtVar(v).padStart(9)).join(' ');
    out.push(`  行${ri + 1}: ${cells}`);
  });
  return out;
}

export function diagnosticReportJson(data: DiagnosticReportData): Record<string, unknown> {
  return {
    generatedAt: data.generatedAtIso,
    capture: {
      sourceFrom: data.sourceFrom,
      strategyId: data.strategyId,
      captureMs: data.captureMs,
      focusVerify: data.focusVerify,
      captureSize: data.captureSize,
    },
    resolution: {
      outputPreview: data.outputPreview,
      outputFull: data.outputFull,
      previewLongSide: data.previewLongSide,
      workLongSide: data.workLongSide,
    },
    captureSegmentsMs: data.captureSegments,
    closedLoopCapture: data.closedLoop,
    focusPoints: data.pointLayout,
    align: data.align,
    alignScaleProbe: data.alignScaleProbe,
    scaleCorrection: data.scaleCorrection,
    postScaleTranslation: data.postScaleTranslation,
    loadDetail: data.loadDetail,
    focusABeforeShot: data.focusABeforeShot,
    holdBackgroundFocus: data.holdBackgroundFocus,
    qualityLaplacianVariance: data.quality,
    maskDistribution: data.mask,
    maskInputs: data.maskInputs,
    fusionParams: data.fusionParams,
    fusionTimingsMs: data.timings,
    maskPostProcess: data.maskPostProcess,
    maskOverride: data.maskOverride,
    maskSilhouette: data.maskSilhouette,
    localPointAlign: data.localPointAlign,
    passthroughSharpnessPct: data.passthrough,
  };
}

export function formatDiagnosticReportText(data: DiagnosticReportData): string {
  const lines: string[] = [];
  lines.push('=== ぬいぐるみ合成 診断レポート ===');
  lines.push(`生成: ${data.generatedAtIso}`);
  lines.push('');
  lines.push('【撮影情報】');
  lines.push(`ソース: ${data.sourceFrom === 'capture' ? 'カメラ撮影' : 'ギャラリー'}`);
  if (data.strategyId) lines.push(`撮影戦略: ${data.strategyId}`);
  if (data.captureOrder) {
    const plan = captureShotPlan(data.captureOrder);
    lines.push(`撮影順: ${captureOrderLabel(data.captureOrder)}`);
    lines.push(`  撮影1=${plan.shot1Label} / 撮影2=${plan.shot2Label}`);
  }
  if (data.captureMs != null) lines.push(`撮影時間: ${Math.round(data.captureMs)} ms`);
  if (data.focusVerify) lines.push(`ピント検証: ${data.focusVerify}`);
  if (data.captureSize) {
    lines.push(`撮影解像度: ${data.captureSize.width}×${data.captureSize.height}px`);
  } else {
    lines.push('撮影解像度: 不明（ギャラリー等）');
  }
  if (data.focusABeforeShot) {
    const f = data.focusABeforeShot;
    lines.push('');
    lines.push('【撮影1前フォーカス（スマート）】');
    lines.push(`  実行: ${f.executed ? 'あり' : 'スキップ'} / 理由: ${f.reason}`);
    const shot1 =
      f.shot1Target === 'subject' ? 'ぬい点' : f.shot1Target === 'background' ? '背景点' : '—';
    lines.push(`  撮影1の対象: ${shot1}`);
    const freshMax = f.focusFreshMaxMs ?? 4000;
    lines.push(
      `  fresh許容: ${freshMax} ms / 直近フォーカスからの経過: ${f.elapsedSinceFocusMs} ms`,
    );
    lines.push(`  直近フォーカス対象: ${f.lastFocusTarget}`);
  }
  if (data.holdBackgroundFocus?.enabled) {
    const h = data.holdBackgroundFocus;
    const rate =
      h.capturesWhileEnabled > 0
        ? (h.focusASkippedCount / h.capturesWhileEnabled) * 100
        : 0;
    lines.push('');
    lines.push('【ピント維持（背景点）】');
    lines.push(
      `  撮影1前フォーカススキップ: ${h.focusASkippedCount}/${h.capturesWhileEnabled}（${rate.toFixed(1)}%）`,
    );
  }
  if (data.captureSegments) {
    lines.push('');
    lines.push('【撮影シーケンス ms】');
    const s = data.captureSegments;
    const ms = (v: number | undefined) => (v != null ? String(Math.round(v)) : '—');
    lines.push(`  ${fmtFocusSeg('撮影1前フォーカス', s.focusA)}`);
    const shotLabels = data.captureOrder
      ? captureShotPlan(data.captureOrder)
      : { shot1Label: '撮影1', shot2Label: '撮影2' };
    lines.push(`  撮影1（${shotLabels.shot1Label}）: ${ms(s.photoA)}`);
    lines.push(`  待ち（S3等）: ${ms(s.delay)}`);
    lines.push(`  ${fmtFocusSeg('撮影2前フォーカス', s.focusB)}`);
    lines.push(`  撮影2（${shotLabels.shot2Label}）: ${ms(s.photoB)}`);
    if (s.retryFar?.executed || s.retryNear?.executed) {
      lines.push(
        `  閉ループ再撮: FAR ${s.retryFar?.executed ? `あり ${ms(s.retryFar.ms)}` : 'なし'} / NEAR ${s.retryNear?.executed ? `あり ${ms(s.retryNear.ms)}` : 'なし'}`,
      );
    }
  }
  if (data.closedLoop) {
    const cl = data.closedLoop;
    if (cl.enabled) {
      lines.push(
        `  閉ループ: FAR再撮=${cl.farRetried ? 'あり' : 'なし'} NEAR再撮=${cl.nearRetried ? 'あり' : 'なし'}${cl.retryTotalMs != null ? ` 追加 ${cl.retryTotalMs}ms` : ''}`,
      );
    }
  }
  lines.push('');
  lines.push('【寸法・解像度】');
  lines.push(
    `表示中合成JPEG: ${data.outputPreview.width}×${data.outputPreview.height}px（プレビュー長辺 ${data.previewLongSide}px）`,
  );
  if (data.outputFull) {
    lines.push(
      `保存時フル解像度合成: ${data.outputFull.width}×${data.outputFull.height}px`,
    );
  } else {
    lines.push('保存時フル解像度合成: （未取得）');
  }
  lines.push(`作業解像度（FusionParams）: 長辺 ${data.workLongSide}px`);
  lines.push('');
  lines.push('【位置合わせ】');
  lines.push(
    `適用 offset: dx ${data.align.dx.toFixed(2)} / dy ${data.align.dy.toFixed(2)}（適用=${data.align.offsetApplied ? 'あり' : 'なし・0固定'}）`,
  );
  lines.push(
    `推定 offset: dx ${data.align.estimatedDx.toFixed(2)} / dy ${data.align.estimatedDy.toFixed(2)}`,
  );
  lines.push(`信頼度: ${(data.align.confidence * 100).toFixed(1)}%`);
  lines.push(`警告: ${data.align.warning ? 'あり' : 'なし'}`);
  if (data.align.performanceNote) lines.push(`調査: ${data.align.performanceNote}`);
  if (data.align.subpixelNote) lines.push(`粗さ: ${data.align.subpixelNote}`);
  if (data.scaleCorrection) {
    const s = data.scaleCorrection;
    const sourceLabel =
      s.scaleSource === 'coarse'
        ? '粗探索の最良値'
        : s.scaleSource === 'fine'
          ? '精密探索の最良値'
          : s.scaleSource === 'recent'
            ? '直近の推定値'
            : '固定値';
    lines.push('');
    lines.push('【拡大率補正】');
    lines.push(
      `  mode=${s.mode} 適用=${s.appliedScale.toFixed(3)} 出所=${sourceLabel} fallback=${s.fellBack ? 'あり' : 'なし'} 採用範囲=${s.adoptMin.toFixed(3)}〜${s.adoptMax.toFixed(3)}`,
    );
    const fineLine = s.fineSkipped
      ? '精密探索: スキップ'
      : `精密探索 長辺=${s.analysisLongSide}px ${Math.round(s.fineMs)} ms`;
    lines.push(
      `  粗探索 長辺=${s.coarseLongSide}px ${Math.round(s.coarseMs)} ms / ${fineLine}（合計 ${Math.round(s.ms)} ms）`,
    );
    lines.push(
      `  粗最良 scale=${s.coarseBestScale.toFixed(3)} NCC=${s.coarseBestNcc.toFixed(4)}`,
    );
    if (s.fineBestScale != null && s.fineBestNcc != null) {
      lines.push(
        `  精密最良 scale=${s.fineBestScale.toFixed(3)} NCC=${s.fineBestNcc.toFixed(4)}（精密採用しきい値 +${s.fineAdoptMinNcc.toFixed(3)} NCC）`,
      );
    }
    lines.push(
      `  補正前NCC=${s.nccBefore.toFixed(4)} 適用scaleのNCC=${s.nccAtEstimate.toFixed(4)} 適用後NCC=${s.nccAfter.toFixed(4)}`,
    );
    if (s.coarseTopNcc.length > 0) {
      const top = s.coarseTopNcc
        .map((p) => `${p.scale.toFixed(3)}:${p.ncc.toFixed(4)}`)
        .join('  ');
      lines.push(`  粗探索NCC上位: ${top}`);
    }
    lines.push(
      `  ピークの鋭さ=${s.peakSharpness.toFixed(4)}（閾値 ${s.peakSharpnessMin.toFixed(3)}、${s.peakSharpness >= s.peakSharpnessMin ? '信頼' : '平坦'}）`,
    );
  }
  if (data.postScaleTranslation) {
    const t = data.postScaleTranslation;
    lines.push('');
    lines.push(
      `【拡大率適用後の平行移動】 ${t.applied ? '合成に適用' : '未適用（0固定）'}`,
    );
    lines.push(
      `  粗 長辺=${t.coarseLongSide}px ±${t.translationRangePx}px step=${t.translationStepPx}px  dx=${t.coarseDx} dy=${t.coarseDy} / ${Math.round(t.coarseMs)} ms`,
    );
    lines.push(
      `  精密 長辺=${t.analysisLongSide}px ±${t.fineRadiusPx}px  dx=${t.bestDx.toFixed(2)} dy=${t.bestDy.toFixed(2)} / ${Math.round(t.fineMs)} ms`,
    );
    lines.push(
      `  出力 ${t.outputWidth}×${t.outputHeight}px 換算 dx=${t.dxOutput.toFixed(2)} dy=${t.dyOutput.toFixed(2)}`,
    );
    lines.push(
      `  移動0のNCC=${t.nccAtScaleZeroShift.toFixed(4)} 最良NCC=${t.bestNcc.toFixed(4)} 改善量=${t.nccGain >= 0 ? '+' : ''}${t.nccGain.toFixed(4)} / 合計 ${Math.round(t.ms)} ms`,
    );
    lines.push(
      `  適用前NCC=${t.nccBefore.toFixed(4)} 適用後NCC=${t.nccAfter.toFixed(4)} 適用した移動量 dx=${t.appliedDx.toFixed(2)} dy=${t.appliedDy.toFixed(2)}（しきい値 ${t.minGain.toFixed(3)}）`,
    );
  }
  if (data.localPointAlign) {
    lines.push('');
    lines.push(...formatLocalPointAlignTextLines(data.localPointAlign));
  }
  const joint = data.alignScaleProbe?.joint;
  if (joint) {
    const j = joint;
    lines.push('');
    lines.push('【拡大率×平行移動（診断のみ・設定で有効）】');
    lines.push(
      `  scale=${j.bestScale.toFixed(3)} dx=${j.bestDx}px dy=${j.bestDy}px NCC=${j.bestNcc.toFixed(4)} 差=${j.nccGainVsUnity >= 0 ? '+' : ''}${j.nccGainVsUnity.toFixed(4)} / ${Math.round(j.ms)} ms`,
    );
  }
  lines.push('');
  if (data.pointLayout) {
    lines.push('');
    lines.push('【フォーカス点座標】（分析解像度上）');
    const pl = data.pointLayout;
    const fmtPt = (name: string, p: typeof pl.subject) =>
      `${name}: 正規化 (${p.normalized.x.toFixed(4)}, ${p.normalized.y.toFixed(4)}) → ピクセル (${p.pixelCenter.x}, ${p.pixelCenter.y})`;
    lines.push(`  ${fmtPt('被写体点', pl.subject)}`);
    lines.push(`  ${fmtPt('背景点', pl.background)}`);
    lines.push('');
    lines.push('【4×4 ラプラシアン分散】');
    const { width: aw, height: ah } = pl.grids.analysisSize;
    lines.push(...formatGrid4x4('NEAR 画像', pl.grids.near, aw, ah));
    lines.push(...formatGrid4x4('FAR 画像', pl.grids.far, aw, ah));
  }
  lines.push('');
  lines.push('【画質比較】ラプラシアン分散（高いほどシャープ）');
  if (data.quality) {
    const q = data.quality;
    lines.push('[被写体点周辺]');
    lines.push(
      `  NEAR元 ${fmtVar(q.atSubjectPoint.near)} | FAR元 ${fmtVar(q.atSubjectPoint.far)} | 合成 ${fmtVar(q.atSubjectPoint.fused)}`,
    );
    lines.push('[背景点周辺]');
    lines.push(
      `  NEAR元 ${fmtVar(q.atBackgroundPoint.near)} | FAR元 ${fmtVar(q.atBackgroundPoint.far)} | 合成 ${fmtVar(q.atBackgroundPoint.fused)}`,
    );
  } else {
    lines.push('  （未取得）');
  }
  lines.push('');
  lines.push('【マスク分布】');
  if (data.mask) {
    lines.push(`  FAR寄り (<0.1): ${pct(data.mask.below01 * 100)}`);
    lines.push(`  混合 (0.1〜0.9) 全体: ${pct(data.mask.mid * 100)}`);
    if (data.mask.midAtSubject != null) {
      lines.push(`  混合 被写体周辺: ${pct(data.mask.midAtSubject * 100)}`);
    }
    if (data.mask.midAtBackground != null) {
      lines.push(`  混合 背景周辺: ${pct(data.mask.midAtBackground * 100)}`);
    }
    lines.push(`  NEAR寄り (>0.9): ${pct(data.mask.above09 * 100)}`);
    lines.push(`  ピクセル数: ${data.mask.sampleCount}`);
  } else {
    lines.push('  （未取得）');
  }
  lines.push('');
  lines.push('【鮮鋭度マップ・正規化差】（作業解像度。S はラプラシアン絶対値の窓平均）');
  if (data.maskInputs) {
    const mi = data.maskInputs;
    lines.push(`  S_near: ${fmtRange(mi.sNear, 4)}`);
    lines.push(`  S_far : ${fmtRange(mi.sFar, 4)}`);
    lines.push(`  d = (sN-sF)/(sN+sF+eps): ${fmtRange(mi.d, 3)}`);
    lines.push(`  低テクスチャ画素: ${pct(mi.lowTextureRatio * 100)}（サンプル数 ${mi.sampleCount}）`);
    if (mi.quantizationAnalysis) {
      lines.push(`  量子化調査: ${mi.quantizationAnalysis}`);
    }
  } else {
    lines.push('  （未取得）');
  }
  lines.push('');
  lines.push('【FusionParams】');
  const p = data.fusionParams;
  lines.push(
    `  workLongSide=${p.workLongSide} sharpR=${p.sharpWindowRadius} maskBlur=${p.maskBlurRadius} threshold=${p.threshold}`,
  );
  lines.push(
    `  nearBias=${p.nearBias} haloShrink=${p.haloShrink} colorMatch=${p.colorMatch} align=${p.align}`,
  );
  if (data.timings) {
    lines.push('');
    lines.push('【合成タイミング ms】');
    lines.push(
      `  load ${Math.round(data.timings.loadMs)} align ${Math.round(data.timings.alignMs)} sharp ${Math.round(data.timings.sharpnessMs)} blend ${Math.round(data.timings.blendMs)} encode ${Math.round(data.timings.encodeMs)} total ${Math.round(data.timings.totalMs)}`,
    );
  }
  if (data.loadDetail) {
    const ld = data.loadDetail;
    const fmtMem = (b: number | null) => (b == null ? '取得不可' : `${Math.round(b / (1024 * 1024))} MB`);
    const fmtSize = (b: number | null) =>
      b == null ? 'サイズ不明' : `${(b / 1024).toFixed(1)} KiB (${b} B)`;
    const fmtLoad = (label: string, t: FusionLoadDetail['near']) =>
      `${label} ファイル ${Math.round(t.readMs)} / デコード ${Math.round(t.decodeMs)} / 向き ${Math.round(t.orientationMs)}${t.orientationIncludedInDecode ? '（デコードに含む）' : ''} / GPU ${Math.round(t.gpuMs)}`;
    lines.push('');
    lines.push('【読み込み内訳】');
    lines.push(`  ${fmtLoad('NEAR', ld.near)}`);
    lines.push(`  ${fmtLoad('FAR', ld.far)}`);
    lines.push(
      `  NEAR 読込方法: ${ld.near.readApi} / ${fmtSize(ld.near.fileSizeBytes)} / ${ld.near.bufferNote}`,
    );
    lines.push(
      `  FAR 読込方法: ${ld.far.readApi} / ${fmtSize(ld.far.fileSizeBytes)} / ${ld.far.bufferNote}`,
    );
    if (ld.near.repeatReadMs != null) {
      lines.push(
        `  NEAR 2回目ファイル読込（1回目>${200}ms・キャッシュ確認）: ${Math.round(ld.near.repeatReadMs)} ms`,
      );
    }
    lines.push(`  メモリ 前 ${fmtMem(ld.memoryBeforeBytes)} / 後 ${fmtMem(ld.memoryAfterBytes)}`);
    lines.push(
      `  撮影完了→読込開始: ${ld.msFromCaptureToLoadStart == null ? '撮影なし' : `${Math.round(ld.msFromCaptureToLoadStart)} ms`}`,
    );
    lines.push(
      `  直前の撮影から（参考）: ${ld.msSincePreviousCapture == null ? '撮影なし' : `${Math.round(ld.msSincePreviousCapture)} ms`}`,
    );
    const pl = ld.nearPreload;
    if (pl.enabled) {
      lines.push(
        `  NEAR事前読込: 利用=${pl.used ? 'はい' : 'いいえ'} / 完了=${pl.totalMs == null ? '—' : `${Math.round(pl.totalMs)} ms`} / 合成前完了=${pl.completedBeforeFuse == null ? '—' : pl.completedBeforeFuse ? 'はい' : 'いいえ'}`,
      );
      lines.push(
        `  事前読込の効果（合成内読込短縮推定）: ${pl.estimatedLoadSavedMs == null ? '—' : `${Math.round(pl.estimatedLoadSavedMs)} ms`}`,
      );
      const fmtPreloadMs = (v: number | null) => (v == null ? '—' : `${Math.round(v)} ms`);
      lines.push(
        `  プリロード開始（撮影完了から）: ${fmtPreloadMs(pl.msFromCaptureToPreloadStart)} / 完了から: ${fmtPreloadMs(pl.msFromCaptureToPreloadComplete)}`,
      );
      lines.push(
        `  プリロード破棄理由: ${pl.lastClearReason === 'none' ? 'なし' : clearReasonLabel(pl.lastClearReason)} / consume状態: ${pl.consumeState}`,
      );
      lines.push(
        `  consume時 エントリ=${pl.consumeHadEntry ? 'あり' : 'なし'} / 要求URIと一致=${pl.consumeEntryUri != null && pl.consumeRequestedUri != null && pl.consumeEntryUri === pl.consumeRequestedUri ? 'はい' : pl.consumeEntryUri == null ? '—' : 'いいえ'}`,
      );
      if (pl.loadError) lines.push(`  プリロード読込エラー: ${pl.loadError}`);
      if (pl.discardSite) lines.push(`  破棄された箇所: ${pl.discardSite}`);
      if (!pl.used && pl.unusedReason) lines.push(`  未使用の理由: ${pl.unusedReason}`);
      lines.push(`  startNearPreload回数: ${pl.startCount}`);
    }
  }
  lines.push('');
  lines.push('【パススルー鮮鋭度比（％・元画像／通常合成に対する分散比）】');
  if (data.passthrough) {
    const pt = data.passthrough;
    lines.push('強制 NEAR:');
    lines.push(
      `  被写体点 vs NEAR元 ${pct(pt.forceNear.subjectVsNearOrigPct)} / vs 通常合成 ${pct(pt.forceNear.subjectVsNormalFusedPct)}`,
    );
    lines.push(
      `  背景点 vs NEAR元 ${pct(pt.forceNear.backgroundVsNearOrigPct)} / vs 通常合成 ${pct(pt.forceNear.backgroundVsNormalFusedPct)}`,
    );
    lines.push('強制 FAR:');
    lines.push(
      `  被写体点 vs FAR元 ${pct(pt.forceFar.subjectVsFarOrigPct)} / vs 通常合成 ${pct(pt.forceFar.subjectVsNormalFusedPct)}`,
    );
    lines.push(
      `  背景点 vs FAR元 ${pct(pt.forceFar.backgroundVsFarOrigPct)} / vs 通常合成 ${pct(pt.forceFar.backgroundVsNormalFusedPct)}`,
    );
  } else {
    lines.push('  （未取得）');
  }
  return lines.join('\n');
}

export function formatDiagnosticReportClipboard(data: DiagnosticReportData): string {
  const text = formatDiagnosticReportText(data);
  const json = JSON.stringify(diagnosticReportJson(data), null, 2);
  return `${text}\n\n--- JSON ---\n${json}`;
}

function shortFocusABeforeShot(data: DiagnosticReportData): string {
  if (data.focusABeforeShot) {
    return data.focusABeforeShot.executed ? 'あり' : 'スキップ';
  }
  const fa = data.captureSegments?.focusA;
  if (fa) return fa.executed ? 'あり' : 'スキップ';
  return '—';
}

/** クリップボード用。JSON なし・15 行以内 */
export function formatDiagnosticReportShort(data: DiagnosticReportData): string {
  const lines: string[] = [];
  lines.push('=== 診断（短縮） ===');
  const capMs = data.captureMs != null ? `${Math.round(data.captureMs)}ms` : '—';
  lines.push(`撮影 ${capMs} / ピント ${data.focusVerify ?? '—'}`);
  const order = data.captureOrder ? captureOrderLabel(data.captureOrder) : '—';
  lines.push(`撮影順 ${order} / 撮影1前フォーカス ${shortFocusABeforeShot(data)}`);

  if (data.scaleCorrection) {
    const s = data.scaleCorrection;
    lines.push(
      `拡大率 scale=${s.appliedScale.toFixed(3)} NCC ${s.nccBefore.toFixed(4)}→${s.nccAfter.toFixed(4)}`,
    );
  } else {
    lines.push('拡大率 —（未補正または未取得）');
  }

  if (data.postScaleTranslation) {
    const t = data.postScaleTranslation;
    lines.push(
      `平行移動 ${t.applied ? '適用' : '未適用'} dx=${t.appliedDx.toFixed(2)} dy=${t.appliedDy.toFixed(2)} 改善 ${t.nccGain >= 0 ? '+' : ''}${t.nccGain.toFixed(4)}`,
    );
  } else {
    lines.push('平行移動 —（未取得）');
  }

  lines.push(`FAR鮮鋭度合わせ後 ${data.fusionParams.sharpFarAfterAlign ? 'ON' : 'OFF'}`);

  if (data.localPointAlign) {
    lines.push(formatLocalPointAlignShortLine(data.localPointAlign));
  } else {
    lines.push('局所ズレ —（未取得）');
  }

  if (data.quality) {
    const q = data.quality;
    lines.push(
      `被写体点 N/F/合 ${fmtVar(q.atSubjectPoint.near)}/${fmtVar(q.atSubjectPoint.far)}/${fmtVar(q.atSubjectPoint.fused)}`,
    );
    lines.push(
      `背景点 N/F/合 ${fmtVar(q.atBackgroundPoint.near)}/${fmtVar(q.atBackgroundPoint.far)}/${fmtVar(q.atBackgroundPoint.fused)}`,
    );
  } else {
    lines.push('画質比較 —（未取得）');
  }

  if (data.mask) {
    const m = data.mask;
    lines.push(
      `マスク混合 全体${pct(m.mid * 100)} 被写体${m.midAtSubject != null ? pct(m.midAtSubject * 100) : '—'} 背景${m.midAtBackground != null ? pct(m.midAtBackground * 100) : '—'}`,
    );
  } else {
    lines.push('マスク混合 —（未取得）');
  }

  const tm = data.timings;
  const total = tm ? `${Math.round(tm.totalMs)}ms` : '—';
  const load = tm ? `${Math.round(tm.loadMs)}ms` : '—';
  const pl = data.loadDetail?.nearPreload;
  const preload =
    pl?.enabled === true ? (pl.used ? '利用' : '未利用') : pl?.enabled === false ? 'オフ' : '—';
  const discard =
    pl?.enabled === true && !pl.used
      ? pl.discardSite
        ? ` / 破棄箇所:${pl.discardSite}`
        : pl.unusedReason
          ? ` / ${pl.unusedReason}`
          : ''
      : '';
  lines.push(`合成 total ${total} / 読込 ${load} / プリロード ${preload}${discard}`);

  if (tm) {
    const mp = data.maskPostProcess;
    const onOff = (b: boolean) => (b ? 'ON' : 'OFF');
    lines.push(
      `マスク後処理 lowTexFill ${Math.round(tm.maskLowTextureFillMs)}ms(NEARfb ${onOff(mp?.nearFallbackEnabled ?? true)}) 穴埋め ${Math.round(tm.maskHoleFillMs)}ms(${onOff(mp?.holeFillEnabled ?? true)}) closing ${Math.round(tm.maskMorphCloseMs)}ms(${onOff(mp?.morphCloseEnabled ?? true)})`,
    );
  }

  if (data.maskPostProcess) {
    const s = data.maskPostProcess;
    const off = (b: boolean) => (b ? 'ON' : 'OFF');
    lines.push(
      `マスク後処理段階 ${s.stage}（穴埋め${off(s.holeFillEnabled)} closing${off(s.morphCloseEnabled)} NEARfb${off(s.nearFallbackEnabled)}）`,
    );
  }

  if (data.maskOverride) {
    const o = data.maskOverride;
    lines.push(
      `連結上書き ${Math.round(o.ms)}ms / 上書き画素 ${(o.overrideRatio * 100).toFixed(1)}%（洪水 ${o.floodCount} 色差 ${o.colorFixCount}）`,
    );
    lines.push(formatFloodRejectShortLine(o.floodRejectPct));
  } else if (data.fusionParams.maskConnectedOverride) {
    lines.push('連結上書き ON（統計未取得）');
  }

  if (data.maskSilhouette) {
    const s = data.maskSilhouette;
    lines.push(
      formatSilhouetteStageLine(s.ms, s.stages, s.lowW, s.lowH) +
        ` NEAR+${(s.addedRatio * 100).toFixed(1)}%`,
    );
  } else if (data.fusionParams.maskSilhouetteEnabled) {
    lines.push('シルエット ON（統計未取得）');
  }

  const fp = data.fusionParams;
  lines.push(
    `設定 thr=${fp.threshold.toFixed(2)} maskBlur=${fp.maskBlurRadius} haloShrink=${fp.haloShrink}`,
  );

  if (lines.length > 22) {
    return lines.slice(0, 22).join('\n');
  }
  return lines.join('\n');
}