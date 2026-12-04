export type NormalizedPoint = { x: number; y: number };

export type CapturedPhoto = {
  uri: string;
  width: number;
  height: number;
  orientation: string;
  focusPoint: NormalizedPoint;
  role: 'NEAR' | 'FAR';
};

export type TimelineMark = { label: string; t: number };

export type ClosedLoopRetryReport = {
  enabled: boolean;
  farRetried: boolean;
  nearRetried: boolean;
  retryTotalMs?: number;
};

export type FocusABeforeShotReport = {
  executed: boolean;
  reason: 'forced' | 'not_shot1_target' | 'not_background' | 'stale' | 'fresh';
  lastFocusTarget: 'subject' | 'background' | 'none';
  elapsedSinceFocusMs: number;
  /** 撮影1のフォーカス対象 */
  shot1Target?: 'subject' | 'background';
  /** fresh 判定の許容時間（ms） */
  focusFreshMaxMs?: number;
};

export type HoldBackgroundFocusSessionStats = {
  enabled: boolean;
  capturesWhileEnabled: number;
  focusASkippedCount: number;
};

export type CaptureResult = {
  near: CapturedPhoto;
  far: CapturedPhoto;
  timeline: TimelineMark[];
  totalMs: number;
  strategyId: string;
  closedLoop?: ClosedLoopRetryReport;
  focusABeforeShot?: FocusABeforeShotReport;
  holdBackgroundFocus?: HoldBackgroundFocusSessionStats;
};

export type ScaleCorrectionMode = 'off' | 'estimate' | 'fixed';

export type ScaleNccSample = { scale: number; ncc: number };

export type ScaleEstimateSource = 'coarse' | 'fine' | 'recent' | 'fixed';

export type ScaleCorrectionReport = {
  mode: ScaleCorrectionMode;
  estimatedScale: number;
  appliedScale: number;
  nccBefore: number;
  /** 推定 scale の NCC。fallback しても消さない */
  nccAtEstimate: number;
  nccAfter: number;
  fellBack: boolean;
  minGain: number;
  /** 精密探索の長辺 */
  analysisLongSide: number;
  coarseLongSide: number;
  ms: number;
  coarseMs: number;
  fineMs: number;
  /** 粗探索 NCC 上位（最大5点） */
  coarseTopNcc: ScaleNccSample[];
  peakSharpness: number;
  peakSharpnessMin: number;
  scaleSource: ScaleEstimateSource;
  /** 範囲外等で精密探索しなかった */
  fineSkipped: boolean;
  coarseBestScale: number;
  coarseBestNcc: number;
  fineBestScale: number | null;
  fineBestNcc: number | null;
  adoptMin: number;
  adoptMax: number;
  fineAdoptMinNcc: number;
};

/** 拡大率適用後の平行移動。分析pxは精密段（長辺160）の座標 */
export type PostScaleTranslationProbe = {
  analysisLongSide: number;
  coarseLongSide: number;
  translationRangePx: number;
  translationStepPx: number;
  fineRadiusPx: number;
  appliedScale: number;
  coarseDx: number;
  coarseDy: number;
  coarseMs: number;
  /** サブピクセル込みの精密結果（分析px） */
  bestDx: number;
  bestDy: number;
  fineMs: number;
  /** 出力画像のpxに換算した推定移動（適用前の値） */
  dxOutput: number;
  dyOutput: number;
  outputWidth: number;
  outputHeight: number;
  /** scale 適用・平行移動 0 の NCC */
  nccAtScaleZeroShift: number;
  bestNcc: number;
  /** bestNcc − nccAtScaleZeroShift */
  nccGain: number;
  ms: number;
  /** これ未満の改善量では平行移動を適用しない */
  minGain: number;
  applied: boolean;
  /** 出力px。未適用のときは 0 */
  appliedDx: number;
  appliedDy: number;
  nccBefore: number;
  nccAfter: number;
};

export type FusionParams = {
  workLongSide: number;
  sharpWindowRadius: number;
  maskBlurRadius: number;
  threshold: number;
  nearBias: number;
  haloShrink: number;
  colorMatch: boolean;
  align: boolean;
  /** 拡大率補正。既定は毎回推定 */
  scaleMode: ScaleCorrectionMode;
  /** scaleMode が fixed のとき FAR に掛ける倍率 */
  scaleFixed: number;
  /** 推定 NCC の改善がこれ未満なら scale=1。既定 0.001 */
  scaleMinGain: number;
  /** 粗最良 scale の採用下限（これ未満ならフォールバック）。既定 1.0 */
  scaleAdoptMin: number;
  /** 粗最良 scale の採用上限（これ超ならフォールバック）。既定 1.08 */
  scaleAdoptMax: number;
  /** 平行移動の NCC 改善がこれ未満なら適用しない。既定 0.003 */
  translationMinGain: number;
  /**
   * FAR 鮮鋭度を拡大率・平行移動後の作業解像度 FAR から生成（マスク全工程で同一マップ）。
   * 既定 ON。OFF は未ワープ FAR から生成。
   */
  sharpFarAfterAlign: boolean;
  /** 連結上書き（被写体点・色差） */
  maskConnectedOverride: boolean;
  maskOverrideColorDist: number;
  maskOverrideMaxRadiusPx: number;
  maskOverrideFarSharpMax: number;
  maskSilhouetteEnabled: boolean;
  maskSilhouetteCloseRadius: number;
  maskSilhouetteShrinkPx: number;
  /**
   * 実験: 作業マスクぼかしを 出力長辺 でスケール（sigma_work = maskBlur × 作業長辺/出力長辺）。既定 OFF。
   */
  maskBlurScaleByRes: boolean;
};

export type FloodRejectPct = import('@/fusion/floodFillDiag').FloodRejectPct;

export type MaskOverrideReport = {
  ms: number;
  overrideRatio: number;
  floodCount: number;
  colorFixCount: number;
  floodRejectPct: FloodRejectPct;
};

export type MaskSilhouetteStageMs = {
  down: number;
  bin: number;
  cc: number;
  close: number;
  hole: number;
  shrink: number;
  blur: number;
  merge: number;
  readback?: number;
  upload?: number;
};

export type MaskSilhouetteReport = {
  ms: number;
  addedRatio: number;
  regionRatio: number;
  lowW: number;
  lowH: number;
  stages: MaskSilhouetteStageMs;
};

export type ImageLoadTiming = {
  readMs: number;
  decodeMs: number;
  orientationMs: number;
  gpuMs: number;
  /** true のとき向きの適用はデコード内（Skia が EXIF を適用） */
  orientationIncludedInDecode: boolean;
  fileSizeBytes: number | null;
  readApi: string;
  bufferNote: string;
  /** 1回目が遅いときの2回目 fromURI 時間（NEAR のみ・キャッシュ判別） */
  repeatReadMs: number | null;
};

export type NearPreloadClearReason =
  | 'none'
  | 're_shutter'
  | 'result_unmount'
  | 'home_screen'
  | 'superseded';

export type NearPreloadConsumeState =
  | 'not_attempted'
  | 'no_entry'
  | 'uri_mismatch'
  | 'consumed'
  | 'load_failed'
  | 'disabled';

export type NearPreloadTrace = {
  msFromCaptureToPreloadStart: number | null;
  msFromCaptureToPreloadComplete: number | null;
  lastClearReason: NearPreloadClearReason;
  consumeState: NearPreloadConsumeState;
  consumeHadEntry: boolean;
  consumeEntryUri: string | null;
  consumeRequestedUri: string | null;
  loadError: string | null;
  unusedReason: string | null;
  /** 破棄／消費が起きた箇所（診断用） */
  discardSite: string | null;
  /** セッション内の startNearPreload 呼び出し回数 */
  startCount: number;
};

export type NearPreloadDiagnostic = NearPreloadTrace & {
  enabled: boolean;
  used: boolean;
  totalMs: number | null;
  completedBeforeFuse: boolean | null;
  /** 合成ブロック内で省けた NEAR ファイル読込相当（ms） */
  estimatedLoadSavedMs: number | null;
};

export type FusionLoadDetail = {
  near: ImageLoadTiming;
  far: ImageLoadTiming;
  memoryBeforeBytes: number | null;
  memoryAfterBytes: number | null;
  /** 直前の撮影完了からの経過。撮影していないときは null */
  msSincePreviousCapture: number | null;
  /** 撮影完了から合成側のファイル読込開始まで */
  msFromCaptureToLoadStart: number | null;
  nearPreload: NearPreloadDiagnostic;
};

export type FusionTimings = {
  loadMs: number;
  alignMs: number;
  sharpnessMs: number;
  blendMs: number;
  encodeMs: number;
  totalMs: number;
  /** 広域ぼかし＋低テクスチャ補完パス（NEAR フォールバック含む） */
  maskLowTextureFillMs: number;
  /** CPU 穴埋め（オフ時 0） */
  maskHoleFillMs: number;
  /** CPU morph closing（オフ時 0） */
  maskMorphCloseMs: number;
  /** 連結上書き（オフ時 0） */
  maskOverrideMs: number;
  /** シルエット内側 NEAR 固定（オフ時 0） */
  maskSilhouetteMs: number;
};

export type FusionDebugUris = {
  nearUri?: string;
  farUri?: string;
  maskUri?: string;
  sharpNearUri?: string | undefined;
  sharpFarUri?: string | undefined;
};

export type RangeStats = { min: number; median: number; max: number };

/** 鮮鋭度マップ S_near・S_far（ラプラシアン絶対値の単位）と正規化差 d の値域 */
export type MaskDiagnostics = {
  sNear: RangeStats;
  sFar: RangeStats;
  d: RangeStats;
  /** sN + sF が低テクスチャのしきい値未満だった画素の割合（0〜1） */
  lowTextureRatio: number;
  sampleCount: number;
  /** S_near/S_far の min・median 一致など 8bit 量子化の調査（修正なし） */
  quantizationAnalysis?: string;
};

export type MaskPostProcessStage = import('@/fusion/maskPostProcessStage').MaskPostProcessStage;
export type MaskPostProcessRuntime = import('@/fusion/maskPostProcessStage').MaskPostProcessRuntime;

export type FusionResult = {
  imageUri: string;
  width: number;
  height: number;
  timings: FusionTimings;
  /** 合成時に使ったマスク後処理段階（結果画面の切替） */
  maskPostProcess?: MaskPostProcessRuntime;
  maskOverride?: MaskOverrideReport | null;
  maskSilhouette?: MaskSilhouetteReport | null;
  /** ブレンドに実際に適用した offset */
  alignOffset: { dx: number; dy: number };
  /** 探索で得た offset（信頼度不足時も保持） */
  alignEstimatedOffset: { dx: number; dy: number };
  alignOffsetApplied: boolean;
  alignConfidence: number;
  alignWarning: boolean;
  debug?: FusionDebugUris;
  maskDiagnostics?: MaskDiagnostics;
  psnrDb?: number;
  scaleCorrection?: ScaleCorrectionReport;
  postScaleTranslation?: PostScaleTranslationProbe | null;
  loadDetail?: FusionLoadDetail | null;
  /** 実際に blurSingleChannel に渡した半径（maskBlurScale 換算後。ぼかし無しは null） */
  maskBlurSigmaWork?: number | null;
};

export type SyntheticSession = {
  referenceUri: string;
};

export type ResultViewMode =
  | 'result'
  | 'near'
  | 'far'
  | 'mask'
  | 'sharpNear'
  | 'sharpFar'
  | 'maskConf'
  | 'maskM0'
  | 'maskOverride'
  | 'maskSilhouette'
  | 'blink'
  | 'edgeOverlay';

export type FusionPreviewImages = {
  nearUri?: string;
  farUri?: string;
  maskPreviewUri?: string;
};

export type FusionInput = {
  nearUri: string;
  farUri: string;
  params: FusionParams;
  outputLongSide?: number;
};

export type LoadedImageInfo = {
  image: import('@shopify/react-native-skia').SkImage;
  width: number;
  height: number;
  uri: string;
  orientation: string;
  loadTiming?: ImageLoadTiming;
};