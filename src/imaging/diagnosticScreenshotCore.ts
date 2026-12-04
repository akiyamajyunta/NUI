import { captureOrderLabel } from '@/camera/captureOrder';
import type { DiagnosticReportData } from '@/perf/diagnosticReport';
import type { LocalPointAlignSample } from '@/perf/localPointAlignDiag';
import type { ResultViewMode } from '@/types';

export type DiagnosticScreenshotMeta = {
  appVersion: string;
  captureSerial: number;
  tabLabel: string;
  viewMode: ResultViewMode;
  maskConnectedOverride: boolean;
  maskSilhouetteEnabled: boolean;
  subjectLocalAlign: boolean;
  subjectLocalWide16Preview: boolean;
  noTranslationPreview: boolean;
  nearFallbackOffPreview: boolean;
  /** 診断プレビュー時の鮮鋭度窓（本番既定と異なるときのみ） */
  sharpWindowRadiusPreview: number | null;
  sharpFarAlignedPreview: boolean;
  nearMaskExpandPreview: boolean;
  subjectInteriorNearPreview: boolean;
  thinLineNearPreview: boolean;
  nearBias010Preview: boolean;
  appliedScale: number | null;
  viewScope: '全体' | '表示範囲' | 'マスク矩形' | '点中心';
  fusionTotalMs: number | null;
  captureTimeHms: string;
  switchedAtHms: string;
};

export function formatCaptureTimeHms(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

export function formatFilenameTimeHms(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

export function formatCaptureSerialLabel(serial: number): string {
  return `#${String(Math.max(0, serial)).padStart(2, '0')}`;
}

export function sanitizeFilenamePart(s: string): string {
  return s.replace(/[/\\?%*:|"<>]/g, '_').replace(/\s+/g, '');
}

function sw(on: boolean): string {
  return on ? 'ON' : 'OFF';
}

function pct01(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function signedInt(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(0)}`;
}

function stuckShort(s: LocalPointAlignSample): string {
  if (!s.stuckX && !s.stuckY) return '張付なし';
  const p: string[] = [];
  if (s.stuckX) p.push('X端');
  if (s.stuckY) p.push('Y端');
  return `張付${p.join('+')}`;
}

function fmtLocalSample(
  label: string,
  narrow: LocalPointAlignSample,
  wide: LocalPointAlignSample,
  narrowRange: number,
  wideRange: number,
): string {
  const core = (s: LocalPointAlignSample) =>
    `dx${signedInt(s.dx)} dy${signedInt(s.dy)} NCC${s.ncc.toFixed(3)} ${stuckShort(s)}`;
  return `${label}±${narrowRange} ${core(narrow)} [広±${wideRange} ${core(wide)}]`;
}

function shortFocusABeforeShot(data: DiagnosticReportData): string {
  if (data.focusABeforeShot) {
    return data.focusABeforeShot.executed ? 'あり' : 'スキップ';
  }
  const fa = data.captureSegments?.focusA;
  if (fa) return fa.executed ? 'あり' : 'スキップ';
  return '—';
}

export function maskPostConditionBreak(timings: DiagnosticReportData['timings']): boolean {
  if (!timings) return false;
  return timings.maskOverrideMs > 0 || timings.maskSilhouetteMs > 0;
}

/** ギャラリー用ファイル名（MediaStore 向け ASCII・例: 1126-16_n07_result_notrans_210627.jpg） */
export function buildScreenshotFilename(
  m: DiagnosticScreenshotMeta,
  at: Date,
  conditionTag?: string,
): string {
  const serial = String(Math.max(0, m.captureSerial)).padStart(2, '0');
  const tab = sanitizeFilenamePart(m.viewMode);
  const cond =
    conditionTag ??
    (m.noTranslationPreview ? 'notrans' : 'trans');
  const t = formatFilenameTimeHms(at);
  return `${sanitizeFilenamePart(m.appVersion)}_n${serial}_${tab}_${sanitizeFilenamePart(cond)}_${t}.jpg`;
}

export function buildDiagnosticArtifactFilename(
  m: DiagnosticScreenshotMeta,
  at: Date,
  tag: string,
  ext: string,
): string {
  const serial = String(Math.max(0, m.captureSerial)).padStart(2, '0');
  const t = formatFilenameTimeHms(at);
  const safeExt = ext.replace(/^\./, '');
  return `${sanitizeFilenamePart(m.appVersion)}_n${serial}_${sanitizeFilenamePart(tag)}_${t}.${safeExt}`;
}

/**
 * 状態つきスクショ黒帯用の論理行（描画側で幅に応じて折り返す）。
 * 画面表示・診断コピー用テキストは変更しない。
 */
export function buildCaptionLines(
  m: DiagnosticScreenshotMeta,
  report: DiagnosticReportData | null,
): string[] {
  const lines: string[] = [];
  const condBreak = report?.timings ? maskPostConditionBreak(report.timings) : false;
  const serial = formatCaptureSerialLabel(m.captureSerial);

  const scalePart =
    m.appliedScale != null
      ? `scale${m.appliedScale.toFixed(3)} ${m.viewScope}`
      : `scale? ${m.viewScope}`;
  const head =
    `${serial} ${m.tabLabel} | 連結上書き${sw(m.maskConnectedOverride)} シルエット${sw(m.maskSilhouetteEnabled)} ` +
    `局所補正${sw(m.subjectLocalAlign)} 被写体±16${sw(m.subjectLocalWide16Preview)} 平行移動なし${sw(m.noTranslationPreview)} NEARfbOFF${sw(m.nearFallbackOffPreview)}` +
    `${m.sharpWindowRadiusPreview != null ? ` 窓R${m.sharpWindowRadiusPreview}` : ''}` +
    `${m.sharpFarAlignedPreview ? ' FAR鮮鋭度合わせ後OFF比較' : ''}` +
    `${m.nearMaskExpandPreview ? ' NEAR拡大ON' : ''}` +
    `${m.subjectInteriorNearPreview ? ' 被写体内部NEARON' : ''}` +
    `${m.thinLineNearPreview ? ' 細線NEARON' : ''}` +
    `${m.nearBias010Preview ? ' nearBias010' : ''} | ${scalePart}`;
  lines.push(condBreak ? `条件崩れ ${head}` : head);

  if (report?.postScaleTranslation) {
    const t = report.postScaleTranslation;
    const sc = report.scaleCorrection;
    const ncc =
      sc != null
        ? `全体NCC ${sc.nccBefore.toFixed(4)}→${sc.nccAfter.toFixed(4)}`
        : `移動NCC ${t.nccBefore.toFixed(4)}→${t.nccAfter.toFixed(4)}`;
    lines.push(
      `平行移動 ${t.applied ? '適用' : '未適用'} dx=${t.appliedDx.toFixed(2)} dy=${t.appliedDy.toFixed(2)} | ${ncc}`,
    );
  } else if (report?.scaleCorrection) {
    const s = report.scaleCorrection;
    lines.push(
      `平行移動 — | 全体NCC ${s.nccBefore.toFixed(4)}→${s.nccAfter.toFixed(4)} | scale${s.appliedScale.toFixed(3)}`,
    );
  } else {
    lines.push('平行移動 — | 全体NCC —');
  }

  if (report?.localPointAlign) {
    const d = report.localPointAlign;
    lines.push(
      `局所ズレ ${fmtLocalSample('被写体', d.subject, d.subjectWide, d.searchRangePx, d.searchRangeWidePx)} / ` +
        fmtLocalSample('背景', d.background, d.backgroundWide, d.searchRangePx, d.searchRangeWidePx),
    );
  } else {
    lines.push('局所ズレ —');
  }

  const capMs = report?.captureMs != null ? `${Math.round(report.captureMs)}ms` : '—';
  const order = report?.captureOrder ? captureOrderLabel(report.captureOrder) : '—';
  const focus = report?.focusVerify ?? '—';
  lines.push(
    `ピント ${focus} | 撮影 ${capMs} | 順 ${order} | 撮影1前フォーカス ${report ? shortFocusABeforeShot(report) : '—'}`,
  );

  if (report?.mask) {
    const mask = report.mask;
    lines.push(
      `マスク混合 全体${pct01(mask.mid)} 被写体${
        mask.midAtSubject != null ? pct01(mask.midAtSubject) : '—'
      } 背景${mask.midAtBackground != null ? pct01(mask.midAtBackground) : '—'}`,
    );
  } else {
    lines.push('マスク混合 —');
  }

  if (report?.timings) {
    const tm = report.timings;
    const r = (v: number) => Math.round(v);
    lines.push(
      `後処理 lowTex${r(tm.maskLowTextureFillMs)}ms 穴${r(tm.maskHoleFillMs)}ms closing${r(tm.maskMorphCloseMs)}ms ` +
        `連結${r(tm.maskOverrideMs)}ms シルエット${r(tm.maskSilhouetteMs)}ms`,
    );
  } else {
    lines.push('後処理 —');
  }

  const fus =
    m.fusionTotalMs != null ? `fusion ${Math.round(m.fusionTotalMs)}ms` : 'fusion ?ms';
  lines.push(
    `JS ${m.appVersion} | ${fus} | 撮影${m.captureTimeHms} | 保存${m.switchedAtHms}`,
  );

  return lines;
}

/** 折り返し用: 優先的に切れる区切り文字 */
const WRAP_BREAK_CHARS = [' / ', ' | ', ' '];

export function wrapCaptionLogicalLine(line: string, maxChars: number): string[] {
  if (maxChars < 8) return [line];
  if (line.length <= maxChars) return [line];

  const out: string[] = [];
  let rest = line;
  while (rest.length > maxChars) {
    let cut = -1;
    for (const sep of WRAP_BREAK_CHARS) {
      const idx = rest.lastIndexOf(sep, maxChars);
      if (idx > maxChars * 0.35) {
        cut = idx + (sep === ' ' ? 1 : sep.length);
        break;
      }
    }
    if (cut < 0) cut = maxChars;
    out.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest.length > 0) out.push(rest);
  return out;
}

export function wrapCaptionLines(lines: readonly string[], maxChars: number): string[] {
  const wrapped: string[] = [];
  for (const line of lines) {
    wrapped.push(...wrapCaptionLogicalLine(line, maxChars));
  }
  return wrapped;
}

export function estimateCaptionCharsPerLine(imageWidth: number, fontSize: number): number {
  return Math.max(12, Math.floor(imageWidth / Math.max(8, fontSize * 0.58)));
}