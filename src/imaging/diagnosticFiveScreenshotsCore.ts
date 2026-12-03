import type { FusionResult, ResultViewMode } from '@/types';

export const DIAG_FIVE_SHOT_SKIP_NOTRANS_REASON =
  '平行移動未適用のため2枚目（平行移動を使わない）を省略しました';

export type FiveScreenshotShotKind = 'preview' | 'subject_crop' | 'short_report';

export type FiveScreenshotShotSpec = {
  id: string;
  label: string;
  filenameTag: string;
  tabLabel: string;
  viewMode: ResultViewMode;
  noTranslationPreview: boolean;
  subjectLocalAlign: boolean;
  subjectLocalWide16?: boolean;
  nearFallbackOff?: boolean;
  sharpWindowRadius?: number;
  sharpFarAligned?: boolean;
  nearMaskExpand?: boolean;
  subjectInteriorNear?: boolean;
  thinLineNear?: boolean;
  nearBias010?: boolean;
  kind: FiveScreenshotShotKind;
};

export const FIVE_DIAG_SCREENSHOT_SPECS: readonly FiveScreenshotShotSpec[] = [
  {
    id: 'synth_alloff',
    label: '合成(全スイッチOFF)',
    filenameTag: 'synth_alloff',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'preview',
  },
  {
    id: 'synth_notrans',
    label: '合成(平行移動を使わないON)',
    filenameTag: 'synth_notrans',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: true,
    subjectLocalAlign: false,
    kind: 'preview',
  },
  {
    id: 'synth_subjlocal',
    label: '合成(被写体局所補正ON)',
    filenameTag: 'synth_subjlocal',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: true,
    kind: 'preview',
  },
  {
    id: 'synth_subjlocalwide16',
    label: '合成=被写体補正±16',
    filenameTag: 'synth_subjlocalwide16',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    subjectLocalWide16: true,
    kind: 'preview',
  },
  {
    id: 'synth_nofallback',
    label: '合成(NEARフォールバックOFF)',
    filenameTag: 'synth_nofallback',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    nearFallbackOff: true,
    kind: 'preview',
  },
  {
    id: 'synth_sharpr3',
    label: '合成(窓半径3)',
    filenameTag: 'synth_sharpr3',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    sharpWindowRadius: 3,
    kind: 'preview',
  },
  {
    id: 'synth_nearbias010',
    label: '合成(nearBias0.10)',
    filenameTag: 'nearBias010',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    nearBias010: true,
    kind: 'preview',
  },
  {
    id: 'synth_sharpfaralign',
    label: '合成(鮮鋭度FAR合わせ後)',
    filenameTag: 'synth_sharpfaralign',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    sharpFarAligned: true,
    kind: 'preview',
  },
  {
    id: 'synth_nearexpand',
    label: '合成=NEAR拡大',
    filenameTag: 'synth_nearexpand',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    nearMaskExpand: true,
    kind: 'preview',
  },
  {
    id: 'synth_subjinteriornear',
    label: '合成=被写体内部NEAR',
    filenameTag: 'synth_subjinteriornear',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    subjectInteriorNear: true,
    kind: 'preview',
  },
  {
    id: 'synth_thinline',
    label: '合成=細線NEAR',
    filenameTag: 'synth_thinline',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    thinLineNear: true,
    kind: 'preview',
  },
  {
    id: 'near',
    label: 'NEAR',
    filenameTag: 'near',
    tabLabel: 'NEAR',
    viewMode: 'near',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'preview',
  },
  {
    id: 'far',
    label: 'FAR',
    filenameTag: 'far',
    tabLabel: 'FAR',
    viewMode: 'far',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'preview',
  },
  {
    id: 'mask',
    label: 'マスク',
    filenameTag: 'mask',
    tabLabel: 'マスク',
    viewMode: 'mask',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'preview',
  },
  {
    id: 'mask_mid',
    label: 'マスク中間値強調',
    filenameTag: 'mask_mid',
    tabLabel: 'マスク',
    viewMode: 'mask',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'preview',
  },
  {
    id: 'crop_result',
    label: '被写体拡大(合成)',
    filenameTag: 'crop_result',
    tabLabel: '合成',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'subject_crop',
  },
  {
    id: 'crop_near',
    label: '被写体拡大(NEAR)',
    filenameTag: 'crop_near',
    tabLabel: 'NEAR',
    viewMode: 'near',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'subject_crop',
  },
  {
    id: 'crop_mask',
    label: '被写体拡大(マスク)',
    filenameTag: 'crop_mask',
    tabLabel: 'マスク',
    viewMode: 'mask',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'subject_crop',
  },
  {
    id: 'diag_short',
    label: '短縮診断テキスト',
    filenameTag: 'diag_short',
    tabLabel: '診断',
    viewMode: 'result',
    noTranslationPreview: false,
    subjectLocalAlign: false,
    kind: 'short_report',
  },
] as const;

export type PlannedFiveScreenshotShot = FiveScreenshotShotSpec & {
  index: number;
  skip: boolean;
  skipReason?: string;
};

export type FiveScreenshotUiSnapshot = {
  viewMode: ResultViewMode;
  subjectLocalAlign: boolean;
  subjectLocalWide16Preview: boolean;
  noTranslationPreview: boolean;
  nearFallbackOffPreview: boolean;
  sharpWindowRadiusPreview: number | null;
  sharpFarAlignedPreview: boolean;
  nearMaskExpandPreview: boolean;
  subjectInteriorNearPreview: boolean;
  thinLineNearPreview: boolean;
  nearBias010Preview: boolean;
};

export function shouldSkipNoTranslationReblendShot(result: FusionResult | null | undefined): boolean {
  return !result?.postScaleTranslation?.applied;
}

export function planFiveDiagnosticScreenshots(
  result: FusionResult | null | undefined,
): PlannedFiveScreenshotShot[] {
  const skipNotrans = shouldSkipNoTranslationReblendShot(result);
  return FIVE_DIAG_SCREENSHOT_SPECS.map((spec, i) => ({
    ...spec,
    index: i + 1,
    skip: spec.id === 'synth_notrans' && skipNotrans,
    skipReason: spec.id === 'synth_notrans' && skipNotrans ? DIAG_FIVE_SHOT_SKIP_NOTRANS_REASON : undefined,
  }));
}