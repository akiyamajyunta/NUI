import { router, Stack, useFocusEffect, useIsFocused } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildAlignEdgeOverlayUri } from '@/perf/alignEdgeOverlay';
import { scaledFarPreviewUri } from '@/imaging/scaledFarPreview';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { defaultFusionParams } from '@/fusion/params';
import {
  MASK_POST_STAGE_BUTTON_LABEL,
  DEFAULT_MASK_POST_PROCESS_STAGE,
  nextMaskPostProcessStage,
} from '@/fusion/maskPostProcessStage';
import { exportFullFusionToCache, saveCacheUriToGallery } from '@/fusion/exportFullFusion';
import {
  captureTimeFromNearUri,
  encodeDiagnosticScreenshot,
} from '@/imaging/diagnosticScreenshot';
import { formatCaptureTimeHms, type DiagnosticScreenshotMeta } from '@/imaging/diagnosticScreenshotCore';
import {
  DIAG_FIVE_SHOT_SKIP_NOTRANS_REASON,
  FIVE_DIAG_SCREENSHOT_SPECS,
  planFiveDiagnosticScreenshots,
  resolveFiveShotPreviewUri,
  type FiveScreenshotUiSnapshot,
  type ResolveFiveShotContext,
} from '@/imaging/diagnosticFiveScreenshots';
import { saveShortDiagnosticReportArtifact } from '@/imaging/diagnosticReportSave';
import { collectDiagnosticReportData } from '@/perf/collectDiagnosticReport';
import { useFusionRunner } from '@/hooks/useFusionRunner';
import { PREVIEW_FUSION_LONG_SIDE } from '@/config/constants';
import { APP_DISPLAY_VERSION } from '@/config/displayVersion';
import { loadImage } from '@/imaging/loadImage';
import { clearNearPreload } from '@/imaging/nearPreload';
import { useAppState } from '@/state/AppState';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { LabeledSlider } from '@/ui/LabeledSlider';
import { MetricRow } from '@/ui/MetricRow';
import { PrimaryButton } from '@/ui/PrimaryButton';
import { MaskOverrideCompareGrid } from '@/ui/MaskOverrideCompareGrid';
import { MaskLegacyCompareGrid } from '@/ui/MaskLegacyCompareGrid';
import { runMaskOverrideCompare } from '@/fusion/runMaskOverrideCompare';
import { runMaskLegacyCompare } from '@/fusion/runMaskLegacyCompare';
import { runSharpFarAlignFuseCompare } from '@/fusion/runSharpFarAlignFuseCompare';
import { runCaptureDataCollect } from '@/fusion/runCaptureDataCollect';
import { ProgressOverlay } from '@/ui/ProgressOverlay';
import { ManualMaskEditor } from '@/ui/ManualMaskEditor';
import { ResultDiagnosticsPanel } from '@/ui/ResultDiagnosticsPanel';
import { useDiagnosticClipboard } from '@/hooks/useDiagnosticClipboard';
import { buildMaskRawPassPreviewUri } from '@/fusion/maskRawPassPreview';
import {
  buildMaskOverridePreviewUri,
  buildMaskOverrideReasonPreviewUri,
} from '@/fusion/maskOverridePreview';
import { formatFloodRejectShortLine } from '@/fusion/floodFillDiag';
import { buildMaskSilhouettePreviewUri } from '@/fusion/maskSilhouettePreview';
import { mapTapToImagePixel } from '@/fusion/mapTapToImagePixel';
import { buildMaskPointSampleMaps } from '@/fusion/maskPointSample';
import {
  formatMaskPointSampleText,
  sampleMaskPoint,
  type MaskPointSampleMaps,
} from '@/fusion/maskPointSampleCore';
import { fitLongSide } from '@/imaging/fitLongSide';
import {
  DIAG_MASK_SHARP_WINDOW_RADIUS,
  reblendPreviewWithoutNearFallback,
  reblendPreviewWithoutTranslation,
  reblendPreviewWithNearMaskExpand,
  reblendPreviewWithSubjectInteriorNear,
  reblendPreviewWithSubjectLocalWide16,
  reblendPreviewWithNearBias010,
  reblendPreviewWithThinLineNear,
  reblendPreviewWithSharpFarAligned,
  reblendPreviewWithSharpWindowRadius,
  reblendPreviewWithSubjectLocal,
} from '@/fusion/reblendSubjectLocal';
import { scaleSubjectLocalResidualToOutput } from '@/fusion/subjectLocalAlign';
import { measureSubjectLocalResidualOnly } from '@/perf/localPointAlignDiagnostic';
import type { CollectDiagnosticOpts } from '@/perf/collectDiagnosticReport';
import { logError } from '@/util/log';
import {
  formatDiagnosticReportShort,
  type PassthroughSharpnessReport,
} from '@/perf/diagnosticReport';
import { S } from '@/ui/strings';
import type { NormalizedPoint, ResultViewMode } from '@/types';

const DEFAULT_NEAR: NormalizedPoint = { x: 0.5, y: 0.45 };
const DEFAULT_FAR: NormalizedPoint = { x: 0.5, y: 0.72 };

const VIEW_TABS: { id: ResultViewMode; label: string }[] = [
  { id: 'result', label: '合成' },
  { id: 'mask', label: 'マスク' },
  { id: 'near', label: 'NEAR' },
  { id: 'far', label: 'FAR' },
  { id: 'sharpNear', label: '鮮鋭NEAR' },
  { id: 'sharpFar', label: '鮮鋭FAR' },
];

const MASK_DEBUG_TABS: { id: ResultViewMode; label: string }[] = [
  { id: 'maskConf', label: '信頼度c' },
  { id: 'maskM0', label: 'm0' },
  { id: 'maskOverride', label: '上書き領域' },
  { id: 'maskSilhouette', label: 'シルエット' },
];

const DEV_VIEW_TABS: { id: ResultViewMode; label: string }[] = [
  { id: 'blink', label: 'NEAR/FAR点滅' },
  { id: 'edgeOverlay', label: 'エッジ重ね' },
];

const DIAG_FULL_SCREENSHOT_LABEL = `診断フルスクショ（最大${FIVE_DIAG_SCREENSHOT_SPECS.length}枚）`;

export default function ResultScreen() {
  const { state, dispatch } = useAppState();
  const source = state.fusionSource;
  const params = state.fusionParams;
  const { width: winW } = useWindowDimensions();
  const [previewMode, setPreviewMode] = useState(true);
  const maskPostStage = state.maskPostProcessStage;
  const [viewMode, setViewMode] = useState<ResultViewMode>('result');
  const [maskEdit, setMaskEdit] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [diagCopyBusy, setDiagCopyBusy] = useState(false);
  const [passthroughReport, setPassthroughReport] = useState<PassthroughSharpnessReport | null>(null);
  const [notice, setNotice] = useState('');
  const [blinkShowNear, setBlinkShowNear] = useState(true);
  const [blinkScaleApplied, setBlinkScaleApplied] = useState(false);
  const [scaledFarUri, setScaledFarUri] = useState<string | null>(null);
  const [edgeAlignApplied, setEdgeAlignApplied] = useState(false);
  const [edgeOverlayUri, setEdgeOverlayUri] = useState<string | null>(null);
  const [edgeOverlayBusy, setEdgeOverlayBusy] = useState(false);
  const [maskOverridePreviewKind, setMaskOverridePreviewKind] = useState<'flags' | 'reason'>(
    'flags',
  );
  const [maskDebugCache, setMaskDebugCache] = useState<{
    key: string;
    conf: string | null;
    m0: string | null;
    override: string | null;
    overrideReason: string | null;
    silhouette: string | null;
  }>({ key: '', conf: null, m0: null, override: null, overrideReason: null, silhouette: null });
  const [maskDebugBusy, setMaskDebugBusy] = useState(false);
  const [pointSampleText, setPointSampleText] = useState<string | null>(null);
  const [pointSampleBusy, setPointSampleBusy] = useState(false);
  const [compareCells, setCompareCells] = useState<
    import('@/fusion/runMaskOverrideCompare').MaskOverrideCompareCell[] | null
  >(null);
  const [compareRunning, setCompareRunning] = useState(false);
  const [compareProgress, setCompareProgress] = useState('');
  const [legacyCompareCells, setLegacyCompareCells] = useState<
    import('@/fusion/runMaskLegacyCompare').MaskLegacyCompareCell[] | null
  >(null);
  const [legacyCompareRunning, setLegacyCompareRunning] = useState(false);
  const [legacyCompareProgress, setLegacyCompareProgress] = useState('');
  const [sharpFarFuseCompareRunning, setSharpFarFuseCompareRunning] = useState(false);
  const [sharpFarFuseCompareProgress, setSharpFarFuseCompareProgress] = useState('');
  const [sharpFarFuseCompareReport, setSharpFarFuseCompareReport] = useState<string | null>(null);
  const [captureDataCollectRunning, setCaptureDataCollectRunning] = useState(false);
  const [captureDataCollectProgress, setCaptureDataCollectProgress] = useState('');
  const [captureDataCollectReport, setCaptureDataCollectReport] = useState<string | null>(null);
  const [subjectLocalAlign, setSubjectLocalAlign] = useState(false);
  const [subjectLocalUri, setSubjectLocalUri] = useState<string | null>(null);
  const [subjectLocalResidualPx, setSubjectLocalResidualPx] = useState<{ dx: number; dy: number } | null>(
    null,
  );
  const [subjectLocalBusy, setSubjectLocalBusy] = useState(false);
  const [subjectLocalWide16Preview, setSubjectLocalWide16Preview] = useState(false);
  const [subjectLocalWide16Uri, setSubjectLocalWide16Uri] = useState<string | null>(null);
  const [subjectLocalWide16Busy, setSubjectLocalWide16Busy] = useState(false);
  const [noTranslationPreview, setNoTranslationPreview] = useState(false);
  const [noTranslationUri, setNoTranslationUri] = useState<string | null>(null);
  const [noTranslationBusy, setNoTranslationBusy] = useState(false);
  const [nearFallbackOffPreview, setNearFallbackOffPreview] = useState(false);
  const [nearFallbackOffUri, setNearFallbackOffUri] = useState<string | null>(null);
  const [nearFallbackOffBusy, setNearFallbackOffBusy] = useState(false);
  const [sharpWindowPreview, setSharpWindowPreview] = useState(false);
  const [sharpWindowUri, setSharpWindowUri] = useState<string | null>(null);
  const [sharpWindowBusy, setSharpWindowBusy] = useState(false);
  const [sharpFarAlignedPreview, setSharpFarAlignedPreview] = useState(false);
  const [sharpFarAlignedUri, setSharpFarAlignedUri] = useState<string | null>(null);
  const [sharpFarAlignedBusy, setSharpFarAlignedBusy] = useState(false);
  const [nearMaskExpandPreview, setNearMaskExpandPreview] = useState(false);
  const [nearMaskExpandUri, setNearMaskExpandUri] = useState<string | null>(null);
  const [nearMaskExpandBusy, setNearMaskExpandBusy] = useState(false);
  const [subjectInteriorNearPreview, setSubjectInteriorNearPreview] = useState(false);
  const [subjectInteriorNearUri, setSubjectInteriorNearUri] = useState<string | null>(null);
  const [subjectInteriorNearBusy, setSubjectInteriorNearBusy] = useState(false);
  const [thinLineNearPreview, setThinLineNearPreview] = useState(false);
  const [thinLineNearUri, setThinLineNearUri] = useState<string | null>(null);
  const [thinLineNearBusy, setThinLineNearBusy] = useState(false);
  const [nearBias010Preview, setNearBias010Preview] = useState(false);
  const [nearBias010Uri, setNearBias010Uri] = useState<string | null>(null);
  const [nearBias010Busy, setNearBias010Busy] = useState(false);
  const [diagExperimentExpanded, setDiagExperimentExpanded] = useState(false);
  const [diagScreenshotBusy, setDiagScreenshotBusy] = useState(false);
  const [diagFiveBusy, setDiagFiveBusy] = useState(false);
  const [diagFiveProgress, setDiagFiveProgress] = useState('');
  const pointSampleMapsRef = useRef<{ key: string; maps: MaskPointSampleMaps } | null>(null);
  const { copyReport, copyShortReport, tryAutoCopyAfterFusion } = useDiagnosticClipboard();
  const autoCopyTriggered = useRef<string | null>(null);
  const focused = useIsFocused();
  const wasFocusedRef = useRef(false);
  wasFocusedRef.current = focused;

  useFocusEffect(
    useCallback(() => {
      return () => {
        setMaskDebugBusy(false);
        setDiagCopyBusy(false);
        setPointSampleBusy(false);
        setCompareRunning(false);
        setLegacyCompareRunning(false);
        setSubjectLocalBusy(false);
        setDiagFiveBusy(false);
        setDiagFiveProgress('');
      };
    }, []),
  );

  const nearUri = source?.nearUri;
  const farUri = source?.farUri;
  const refPsnr = state.synthetic?.referenceUri;

  const { result, error, stage, running } = useFusionRunner(nearUri, farUri, params, previewMode, {
    referenceUriForPsnr: refPsnr,
    maskPostProcess: maskPostStage,
  });

  useEffect(() => {
    setSubjectLocalAlign(false);
    setSubjectLocalUri(null);
    setSubjectLocalResidualPx(null);
    setNoTranslationPreview(false);
    setNoTranslationUri(null);
    setNearFallbackOffPreview(false);
    setNearFallbackOffUri(null);
    setSharpWindowPreview(false);
    setSharpWindowUri(null);
    setSharpFarAlignedPreview(false);
    setSharpFarAlignedUri(null);
    setNearMaskExpandPreview(false);
    setNearMaskExpandUri(null);
    setSubjectInteriorNearPreview(false);
    setSubjectInteriorNearUri(null);
    setThinLineNearPreview(false);
    setThinLineNearUri(null);
    setSubjectLocalWide16Preview(false);
    setSubjectLocalWide16Uri(null);
  }, [result?.imageUri]);

  /** スイッチ ON 時のみ被写体±8を計測して再ブレンド（合成直後は走らせない） */
  useEffect(() => {
    if (
      !subjectLocalAlign ||
      subjectLocalWide16Preview ||
      !focused ||
      !nearUri ||
      !farUri ||
      !result ||
      !source
    ) {
      if (!subjectLocalAlign) setSubjectLocalUri(null);
      return undefined;
    }
    let alive = true;
    setSubjectLocalBusy(true);
    void (async () => {
      try {
        const measured = await measureSubjectLocalResidualOnly(
          nearUri,
          farUri,
          source.nearPoint ?? DEFAULT_NEAR,
          result,
        );
        if (!alive) return;
        if (!measured) {
          setSubjectLocalAlign(false);
          setNotice('被写体局所残差を取得できませんでした');
          return;
        }
        const residual = scaleSubjectLocalResidualToOutput(
          measured.dx,
          measured.dy,
          measured.previewW,
          measured.previewH,
          result.width,
          result.height,
        );
        setSubjectLocalResidualPx(residual);
        const uri = await reblendPreviewWithSubjectLocal(
          result,
          params,
          residual,
          noTranslationPreview,
        );
        if (alive) setSubjectLocalUri(uri);
      } catch (e) {
        if (alive) {
          setSubjectLocalAlign(false);
          setNotice(e instanceof Error ? e.message : '被写体局所補正に失敗しました');
        }
      } finally {
        if (alive) setSubjectLocalBusy(false);
      }
    })();
    return () => {
      alive = false;
      setSubjectLocalBusy(false);
    };
  }, [
    subjectLocalAlign,
    subjectLocalWide16Preview,
    focused,
    nearUri,
    farUri,
    result,
    source,
    params.colorMatch,
    noTranslationPreview,
  ]);

  useEffect(() => {
    if (
      !subjectLocalWide16Preview ||
      subjectLocalAlign ||
      !focused ||
      !nearUri ||
      !farUri ||
      !result ||
      !source
    ) {
      if (!subjectLocalWide16Preview) setSubjectLocalWide16Uri(null);
      return undefined;
    }
    let alive = true;
    setSubjectLocalWide16Busy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithSubjectLocalWide16(
          nearUri,
          farUri,
          result,
          params,
          source.nearPoint ?? DEFAULT_NEAR,
          noTranslationPreview,
        );
        if (alive) setSubjectLocalWide16Uri(uri);
      } catch (e) {
        if (alive) {
          setSubjectLocalWide16Preview(false);
          setNotice(e instanceof Error ? e.message : '被写体補正±16プレビューに失敗しました');
        }
      } finally {
        if (alive) setSubjectLocalWide16Busy(false);
      }
    })();
    return () => {
      alive = false;
      setSubjectLocalWide16Busy(false);
    };
  }, [
    subjectLocalWide16Preview,
    subjectLocalAlign,
    focused,
    nearUri,
    farUri,
    result,
    source,
    params,
    noTranslationPreview,
  ]);

  useEffect(() => {
    if (!noTranslationPreview || !focused || !result) {
      if (!noTranslationPreview) setNoTranslationUri(null);
      return undefined;
    }
    if (subjectLocalAlign || subjectLocalWide16Preview) {
      return undefined;
    }
    let alive = true;
    setNoTranslationBusy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithoutTranslation(result, params);
        if (alive) setNoTranslationUri(uri);
      } catch (e) {
        if (alive) {
          setNoTranslationPreview(false);
          setNotice(e instanceof Error ? e.message : '平行移動なしプレビューに失敗しました');
        }
      } finally {
        if (alive) setNoTranslationBusy(false);
      }
    })();
    return () => {
      alive = false;
      setNoTranslationBusy(false);
    };
  }, [noTranslationPreview, subjectLocalAlign, focused, result, params.colorMatch]);

  useEffect(() => {
    if (!nearFallbackOffPreview || !focused || !result || !source) {
      if (!nearFallbackOffPreview) setNearFallbackOffUri(null);
      return undefined;
    }
    if (
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      sharpWindowPreview ||
      sharpFarAlignedPreview ||
      nearMaskExpandPreview ||
      subjectInteriorNearPreview ||
      thinLineNearPreview ||
      nearBias010Preview
    ) {
      return undefined;
    }
    let alive = true;
    setNearFallbackOffBusy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithoutNearFallback(
          result,
          params,
          source.nearPoint ?? DEFAULT_NEAR,
        );
        if (alive) setNearFallbackOffUri(uri);
      } catch (e) {
        if (alive) {
          setNearFallbackOffPreview(false);
          setNotice(e instanceof Error ? e.message : 'NEARフォールバックOFFプレビューに失敗しました');
        }
      } finally {
        if (alive) setNearFallbackOffBusy(false);
      }
    })();
    return () => {
      alive = false;
      setNearFallbackOffBusy(false);
    };
  }, [
    nearFallbackOffPreview,
    sharpWindowPreview,
    sharpFarAlignedPreview,
    nearMaskExpandPreview,
    subjectInteriorNearPreview,
    thinLineNearPreview,
    subjectLocalAlign,
    subjectLocalWide16Preview,
    noTranslationPreview,
    focused,
    result,
    source,
    params,
  ]);

  useEffect(() => {
    if (!sharpWindowPreview || !focused || !result || !source) {
      if (!sharpWindowPreview) setSharpWindowUri(null);
      return undefined;
    }
    if (
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpFarAlignedPreview ||
      nearMaskExpandPreview ||
      subjectInteriorNearPreview ||
      thinLineNearPreview ||
      nearBias010Preview
    ) {
      return undefined;
    }
    let alive = true;
    setSharpWindowBusy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithSharpWindowRadius(
          result,
          params,
          DIAG_MASK_SHARP_WINDOW_RADIUS,
          source.nearPoint ?? DEFAULT_NEAR,
        );
        if (alive) setSharpWindowUri(uri);
      } catch (e) {
        if (alive) {
          setSharpWindowPreview(false);
          setNotice(e instanceof Error ? e.message : '窓半径3プレビューに失敗しました');
        }
      } finally {
        if (alive) setSharpWindowBusy(false);
      }
    })();
    return () => {
      alive = false;
      setSharpWindowBusy(false);
    };
  }, [
    sharpWindowPreview,
    subjectLocalAlign,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpFarAlignedPreview,
    nearMaskExpandPreview,
    subjectInteriorNearPreview,
    thinLineNearPreview,
    nearBias010Preview,
    focused,
    result,
    source,
    params,
  ]);

  useEffect(() => {
    if (!nearBias010Preview || !focused || !result || !source) {
      if (!nearBias010Preview) setNearBias010Uri(null);
      return undefined;
    }
    if (
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
      sharpFarAlignedPreview ||
      nearMaskExpandPreview ||
      subjectInteriorNearPreview ||
      thinLineNearPreview ||
      nearBias010Preview
    ) {
      return undefined;
    }
    let alive = true;
    setNearBias010Busy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithNearBias010(
          result,
          params,
          source.nearPoint ?? DEFAULT_NEAR,
        );
        if (alive) setNearBias010Uri(uri);
      } catch (e) {
        if (alive) {
          setNearBias010Preview(false);
          setNotice(e instanceof Error ? e.message : 'nearBias0.10プレビューに失敗しました');
        }
      } finally {
        if (alive) setNearBias010Busy(false);
      }
    })();
    return () => {
      alive = false;
      setNearBias010Busy(false);
    };
  }, [
    nearBias010Preview,
    subjectLocalAlign,
    subjectLocalWide16Preview,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpWindowPreview,
    sharpFarAlignedPreview,
    nearMaskExpandPreview,
    subjectInteriorNearPreview,
    thinLineNearPreview,
    focused,
    result,
    source,
    params,
  ]);

  useEffect(() => {
    if (!sharpFarAlignedPreview || !focused || !result || !source) {
      if (!sharpFarAlignedPreview) setSharpFarAlignedUri(null);
      return undefined;
    }
    if (
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
      nearMaskExpandPreview ||
      subjectInteriorNearPreview ||
      thinLineNearPreview ||
      nearBias010Preview
    ) {
      return undefined;
    }
    let alive = true;
    setSharpFarAlignedBusy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithSharpFarAligned(
          result,
          params,
          source.nearPoint ?? DEFAULT_NEAR,
        );
        if (alive) setSharpFarAlignedUri(uri);
      } catch (e) {
        if (alive) {
          setSharpFarAlignedPreview(false);
          setNotice(e instanceof Error ? e.message : 'sharpFarAfterAlign OFF比較に失敗しました');
        }
      } finally {
        if (alive) setSharpFarAlignedBusy(false);
      }
    })();
    return () => {
      alive = false;
      setSharpFarAlignedBusy(false);
    };
  }, [
    sharpFarAlignedPreview,
    subjectLocalAlign,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpWindowPreview,
    nearMaskExpandPreview,
    subjectInteriorNearPreview,
    thinLineNearPreview,
    focused,
    result,
    source,
    params,
  ]);

  useEffect(() => {
    if (!nearMaskExpandPreview || !focused || !result || !source) {
      if (!nearMaskExpandPreview) setNearMaskExpandUri(null);
      return undefined;
    }
    if (
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
      sharpFarAlignedPreview ||
      subjectInteriorNearPreview ||
      thinLineNearPreview ||
      nearBias010Preview
    ) {
      return undefined;
    }
    let alive = true;
    setNearMaskExpandBusy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithNearMaskExpand(
          result,
          params,
          source.nearPoint ?? DEFAULT_NEAR,
        );
        if (alive) setNearMaskExpandUri(uri);
      } catch (e) {
        if (alive) {
          setNearMaskExpandPreview(false);
          setNotice(e instanceof Error ? e.message : 'NEAR拡大プレビューに失敗しました');
        }
      } finally {
        if (alive) setNearMaskExpandBusy(false);
      }
    })();
    return () => {
      alive = false;
      setNearMaskExpandBusy(false);
    };
  }, [
    nearMaskExpandPreview,
    subjectLocalAlign,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpWindowPreview,
    sharpFarAlignedPreview,
    subjectInteriorNearPreview,
    thinLineNearPreview,
    focused,
    result,
    source,
    params,
  ]);

  useEffect(() => {
    if (!subjectInteriorNearPreview || !focused || !result || !source) {
      if (!subjectInteriorNearPreview) setSubjectInteriorNearUri(null);
      return undefined;
    }
    if (
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
      sharpFarAlignedPreview ||
      nearMaskExpandPreview ||
      thinLineNearPreview ||
      nearBias010Preview
    ) {
      return undefined;
    }
    let alive = true;
    setSubjectInteriorNearBusy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithSubjectInteriorNear(
          result,
          params,
          source.nearPoint ?? DEFAULT_NEAR,
        );
        if (alive) setSubjectInteriorNearUri(uri);
      } catch (e) {
        if (alive) {
          setSubjectInteriorNearPreview(false);
          setNotice(e instanceof Error ? e.message : '被写体内部NEARプレビューに失敗しました');
        }
      } finally {
        if (alive) setSubjectInteriorNearBusy(false);
      }
    })();
    return () => {
      alive = false;
      setSubjectInteriorNearBusy(false);
    };
  }, [
    subjectInteriorNearPreview,
    subjectLocalAlign,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpWindowPreview,
    sharpFarAlignedPreview,
    nearMaskExpandPreview,
    thinLineNearPreview,
    focused,
    result,
    source,
    params,
  ]);

  useEffect(() => {
    if (!thinLineNearPreview || !focused || !result || !source) {
      if (!thinLineNearPreview) setThinLineNearUri(null);
      return undefined;
    }
    if (
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
      sharpFarAlignedPreview ||
      nearMaskExpandPreview ||
      subjectInteriorNearPreview ||
      nearBias010Preview
    ) {
      return undefined;
    }
    let alive = true;
    setThinLineNearBusy(true);
    void (async () => {
      try {
        const uri = await reblendPreviewWithThinLineNear(
          result,
          params,
          source.nearPoint ?? DEFAULT_NEAR,
        );
        if (alive) setThinLineNearUri(uri);
      } catch (e) {
        if (alive) {
          setThinLineNearPreview(false);
          setNotice(e instanceof Error ? e.message : '細線NEAR化プレビューに失敗しました');
        }
      } finally {
        if (alive) setThinLineNearBusy(false);
      }
    })();
    return () => {
      alive = false;
      setThinLineNearBusy(false);
    };
  }, [
    thinLineNearPreview,
    subjectLocalAlign,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpWindowPreview,
    sharpFarAlignedPreview,
    nearMaskExpandPreview,
    subjectInteriorNearPreview,
    focused,
    result,
    source,
    params,
  ]);

  useEffect(() => {
    return () => {
      // 非フォーカスのスタック下結果画面が、次のプリロードを消さない
      if (wasFocusedRef.current) {
        clearNearPreload('result_unmount');
      }
    };
  }, []);

  const buildDiagnosticOpts = useCallback((): CollectDiagnosticOpts | null => {
    if (!source || !nearUri || !farUri || !result?.imageUri) return null;
    return {
      sourceFrom: source.from,
      nearUri,
      farUri,
      fusedUri: result.imageUri,
      nearPoint: source.nearPoint ?? DEFAULT_NEAR,
      farPoint: source.farPoint ?? DEFAULT_FAR,
      params,
      result,
      previewLongSide: PREVIEW_FUSION_LONG_SIDE,
      maskUri: result.debug?.maskUri,
      strategyId: state.captureResult?.strategyId,
      captureOrder: state.captureSettings.captureOrder,
      captureMs: state.captureResult?.totalMs,
      focusVerify: state.lastFocusVerify,
      captureWidth: source.captureWidth,
      captureHeight: source.captureHeight,
      captureTimeline: state.captureResult?.timeline,
      closedLoop: state.captureResult?.closedLoop,
      focusABeforeShot: state.captureResult?.focusABeforeShot,
      holdBackgroundFocus: state.captureResult?.holdBackgroundFocus,
      scaleJointSearch: state.captureSettings.scaleJointSearch,
      nearOrientation: source.nearOrientation,
      farOrientation: source.farOrientation,
      includePassthrough: true,
    };
  }, [
    farUri,
    nearUri,
    params,
    result,
    source,
    state.captureResult,
    state.captureSettings.captureOrder,
    state.captureSettings.scaleJointSearch,
    state.lastFocusVerify,
  ]);

  const onCopyDiagnostics = useCallback(async () => {
    const opts = buildDiagnosticOpts();
    if (!opts) return;
    setDiagCopyBusy(true);
    setNotice('');
    try {
      const data = await copyReport(opts);
      setPassthroughReport(data.passthrough);
      setNotice('診断レポートをコピーしました');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '診断のコピーに失敗しました');
    } finally {
      setDiagCopyBusy(false);
    }
  }, [buildDiagnosticOpts, copyReport]);

  const onCopyShortDiagnostics = useCallback(async () => {
    const opts = buildDiagnosticOpts();
    if (!opts) return;
    setDiagCopyBusy(true);
    setNotice('');
    try {
      await copyShortReport(opts);
      setNotice('短縮診断をコピーしました');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '短縮診断のコピーに失敗しました');
    } finally {
      setDiagCopyBusy(false);
    }
  }, [buildDiagnosticOpts, copyShortReport]);

  useEffect(() => {
    if (!__DEV__ || !state.captureSettings.autoCopyDiagnosticsAfterFusion) return;
    if (!result?.imageUri || running) return;
    if (autoCopyTriggered.current === result.imageUri) return;
    const opts = buildDiagnosticOpts();
    if (!opts) return;
    autoCopyTriggered.current = result.imageUri;
    void (async () => {
      setDiagCopyBusy(true);
      try {
        const data = await tryAutoCopyAfterFusion(opts, true);
        if (data) {
          setPassthroughReport(data.passthrough);
          setNotice('診断を自動コピーしました');
        }
      } catch {
        setNotice('診断の自動コピーに失敗しました');
      } finally {
        setDiagCopyBusy(false);
      }
    })();
  }, [
    buildDiagnosticOpts,
    result?.imageUri,
    running,
    state.captureSettings.autoCopyDiagnosticsAfterFusion,
    tryAutoCopyAfterFusion,
  ]);

  useEffect(() => {
    if (viewMode !== 'blink' || !nearUri || !farUri) return undefined;
    const id = setInterval(() => setBlinkShowNear((v) => !v), 500);
    return () => clearInterval(id);
  }, [viewMode, nearUri, farUri]);

  const blinkFarScale = result?.scaleCorrection?.appliedScale ?? 1;
  const blinkDx = result?.postScaleTranslation?.appliedDx ?? 0;
  const blinkDy = result?.postScaleTranslation?.appliedDy ?? 0;
  const blinkNeedsWarp =
    Math.abs(blinkFarScale - 1) >= 1e-4 || Math.abs(blinkDx) >= 1e-3 || Math.abs(blinkDy) >= 1e-3;
  useEffect(() => {
    if (viewMode !== 'blink' || !blinkScaleApplied || !blinkNeedsWarp) {
      return undefined;
    }
    const far = result?.debug?.farUri ?? farUri;
    if (!far) return undefined;
    let alive = true;
    void (async () => {
      try {
        const uri = await scaledFarPreviewUri(far, blinkFarScale, blinkDx, blinkDy);
        if (alive) setScaledFarUri(uri);
      } catch {
        if (alive) setScaledFarUri(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [
    blinkDx,
    blinkDy,
    blinkFarScale,
    blinkNeedsWarp,
    blinkScaleApplied,
    farUri,
    result?.debug?.farUri,
    viewMode,
  ]);

  useEffect(() => {
    if (viewMode !== 'edgeOverlay' || !nearUri || !farUri) return undefined;
    let alive = true;
    void (async () => {
      if (alive) setEdgeOverlayBusy(true);
      try {
        const est = result?.alignEstimatedOffset ?? { dx: 0, dy: 0 };
        const uri = await buildAlignEdgeOverlayUri({
          nearUri,
          farUri,
          alignDx: est.dx,
          alignDy: est.dy,
          applyAlignOffset: edgeAlignApplied,
        });
        if (alive) setEdgeOverlayUri(uri);
      } catch {
        if (alive) setEdgeOverlayUri(null);
      } finally {
        if (alive) setEdgeOverlayBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [viewMode, nearUri, farUri, edgeAlignApplied, result?.alignEstimatedOffset]);

  const maskPreviewKey = useMemo(
    () =>
      `${nearUri ?? ''}:${farUri ?? ''}:${params.threshold}:${params.nearBias}:${params.haloShrink}:${params.workLongSide}:${params.sharpWindowRadius}:${params.maskConnectedOverride}:${params.maskOverrideColorDist}:${params.maskOverrideMaxRadiusPx}:${params.maskOverrideFarSharpMax}:${params.maskSilhouetteEnabled}:${params.maskSilhouetteCloseRadius}:${params.maskSilhouetteShrinkPx}:${maskPostStage}`,
    [
      nearUri,
      farUri,
      params.threshold,
      params.nearBias,
      params.haloShrink,
      params.workLongSide,
      params.sharpWindowRadius,
      params.maskConnectedOverride,
      params.maskOverrideColorDist,
      params.maskOverrideMaxRadiusPx,
      params.maskOverrideFarSharpMax,
      params.maskSilhouetteEnabled,
      params.maskSilhouetteCloseRadius,
      params.maskSilhouetteShrinkPx,
      maskPostStage,
    ],
  );

  const pointSampleKey = `${maskPreviewKey}:${result?.debug?.maskUri ?? ''}`;

  useEffect(() => {
    pointSampleMapsRef.current = null;
  }, [pointSampleKey]);

  const previewBoxW = winW - 32;
  const previewBoxH = 280;

  const workProbeSize = useMemo(() => {
    const cw = source?.captureWidth ?? 1000;
    const ch = source?.captureHeight ?? 1000;
    return fitLongSide(cw, ch, params.workLongSide);
  }, [source?.captureWidth, source?.captureHeight, params.workLongSide]);

  const onPreviewTap = useCallback(
    (tapX: number, tapY: number) => {
      if (!nearUri || !farUri) return;
      const { x, y, inside } = mapTapToImagePixel(
        tapX,
        tapY,
        previewBoxW,
        previewBoxH,
        workProbeSize.width,
        workProbeSize.height,
      );
      if (!inside) {
        setPointSampleText('タップ位置がプレビュー外です');
        return;
      }
      void (async () => {
        setPointSampleBusy(true);
        try {
          let maps = pointSampleMapsRef.current?.key === pointSampleKey
            ? pointSampleMapsRef.current.maps
            : null;
          if (!maps) {
            maps = await buildMaskPointSampleMaps(
              nearUri,
              farUri,
              params,
              result?.debug?.maskUri,
            );
            pointSampleMapsRef.current = { key: pointSampleKey, maps };
          }
          const { center, avg3x3 } = sampleMaskPoint(maps, x, y);
          setPointSampleText(formatMaskPointSampleText(x, y, center, avg3x3, maps.w, maps.h));
        } catch (e) {
          setPointSampleText(e instanceof Error ? e.message : 'サンプル取得失敗');
        } finally {
          setPointSampleBusy(false);
        }
      })();
    },
    [farUri, nearUri, params, pointSampleKey, previewBoxH, previewBoxW, result, workProbeSize.height, workProbeSize.width],
  );

  const maskConfUri = maskDebugCache.key === maskPreviewKey ? maskDebugCache.conf : null;
  const maskM0Uri = maskDebugCache.key === maskPreviewKey ? maskDebugCache.m0 : null;
  const maskOverrideUri =
    maskDebugCache.key === maskPreviewKey ? maskDebugCache.override : null;
  const maskOverrideReasonUri =
    maskDebugCache.key === maskPreviewKey ? maskDebugCache.overrideReason : null;
  const maskSilhouetteUri =
    maskDebugCache.key === maskPreviewKey ? maskDebugCache.silhouette : null;

  useEffect(() => {
    if (
      (viewMode !== 'maskConf' &&
        viewMode !== 'maskM0' &&
        viewMode !== 'maskOverride' &&
        viewMode !== 'maskSilhouette') ||
      !nearUri ||
      !farUri
    ) {
      return undefined;
    }
    if (viewMode === 'maskOverride' && !params.maskConnectedOverride) return undefined;
    if (viewMode === 'maskSilhouette' && !params.maskSilhouetteEnabled) return undefined;
    const channel = viewMode === 'maskConf' ? 'confidence' : 'm0';
    const wantReasonPreview = viewMode === 'maskOverride' && maskOverridePreviewKind === 'reason';
    const cached =
      viewMode === 'maskConf'
        ? maskConfUri
        : viewMode === 'maskM0'
          ? maskM0Uri
          : viewMode === 'maskSilhouette'
            ? maskSilhouetteUri
            : wantReasonPreview
              ? maskOverrideReasonUri
              : maskOverrideUri;
    if (cached) return undefined;
    let alive = true;
    void (async () => {
      if (alive) setMaskDebugBusy(true);
      try {
        const uri =
          viewMode === 'maskSilhouette'
            ? await buildMaskSilhouettePreviewUri(
                nearUri,
                farUri,
                params,
                source?.nearPoint ?? DEFAULT_NEAR,
                maskPostStage,
              )
            : viewMode === 'maskOverride'
              ? maskOverridePreviewKind === 'reason'
                ? await buildMaskOverrideReasonPreviewUri(
                    nearUri,
                    farUri,
                    params,
                    source?.nearPoint ?? DEFAULT_NEAR,
                  )
                : await buildMaskOverridePreviewUri(
                    nearUri,
                    farUri,
                    params,
                    source?.nearPoint ?? DEFAULT_NEAR,
                    maskPostStage,
                  )
              : await buildMaskRawPassPreviewUri(nearUri, farUri, params, channel);
        if (!alive) return;
        setMaskDebugCache((prev) => ({
          key: maskPreviewKey,
          conf: viewMode === 'maskConf' ? uri : prev.key === maskPreviewKey ? prev.conf : null,
          m0: viewMode === 'maskM0' ? uri : prev.key === maskPreviewKey ? prev.m0 : null,
          override:
            viewMode === 'maskOverride' && maskOverridePreviewKind === 'flags'
              ? uri
              : prev.key === maskPreviewKey
                ? prev.override
                : null,
          overrideReason:
            viewMode === 'maskOverride' && maskOverridePreviewKind === 'reason'
              ? uri
              : prev.key === maskPreviewKey
                ? prev.overrideReason
                : null,
          silhouette:
            viewMode === 'maskSilhouette'
              ? uri
              : prev.key === maskPreviewKey
                ? prev.silhouette
                : null,
        }));
      } catch {
        if (!alive) return;
        setMaskDebugCache((prev) => ({
          key: maskPreviewKey,
          conf: viewMode === 'maskConf' ? null : prev.key === maskPreviewKey ? prev.conf : null,
          m0: viewMode === 'maskM0' ? null : prev.key === maskPreviewKey ? prev.m0 : null,
          override:
            viewMode === 'maskOverride' && maskOverridePreviewKind === 'flags'
              ? null
              : prev.key === maskPreviewKey
                ? prev.override
                : null,
          overrideReason:
            viewMode === 'maskOverride' && maskOverridePreviewKind === 'reason'
              ? null
              : prev.key === maskPreviewKey
                ? prev.overrideReason
                : null,
          silhouette:
            viewMode === 'maskSilhouette'
              ? null
              : prev.key === maskPreviewKey
                ? prev.silhouette
                : null,
        }));
      } finally {
        if (alive) setMaskDebugBusy(false);
      }
    })();
    return () => {
      alive = false;
      setMaskDebugBusy(false);
    };
  }, [
    viewMode,
    nearUri,
    farUri,
    params,
    maskConfUri,
    maskM0Uri,
    maskOverrideUri,
    maskOverrideReasonUri,
    maskSilhouetteUri,
    maskOverridePreviewKind,
    maskPreviewKey,
    maskPostStage,
    source?.nearPoint,
  ]);

  const previewUri = useMemo(() => {
    if (viewMode === 'blink') {
      if (blinkShowNear) return result?.debug?.nearUri ?? nearUri ?? null;
      if (blinkScaleApplied && scaledFarUri) return scaledFarUri;
      return result?.debug?.farUri ?? farUri ?? null;
    }
    if (viewMode === 'edgeOverlay') return edgeOverlayUri;
    if (!result) return null;
    switch (viewMode) {
      case 'result':
        if (subjectLocalAlign && subjectLocalUri) return subjectLocalUri;
        if (subjectLocalWide16Preview && subjectLocalWide16Uri) return subjectLocalWide16Uri;
        if (noTranslationPreview && noTranslationUri) return noTranslationUri;
        if (nearFallbackOffPreview && nearFallbackOffUri) return nearFallbackOffUri;
        if (sharpWindowPreview && sharpWindowUri) return sharpWindowUri;
        if (sharpFarAlignedPreview && sharpFarAlignedUri) return sharpFarAlignedUri;
        if (nearMaskExpandPreview && nearMaskExpandUri) return nearMaskExpandUri;
        if (subjectInteriorNearPreview && subjectInteriorNearUri) return subjectInteriorNearUri;
        if (nearBias010Preview && nearBias010Uri) return nearBias010Uri;
        if (thinLineNearPreview && thinLineNearUri) return thinLineNearUri;
        return result.imageUri;
      case 'mask':
        return result.debug?.maskUri ?? null;
      case 'near':
        return result.debug?.nearUri ?? nearUri ?? null;
      case 'far':
        return result.debug?.farUri ?? farUri ?? null;
      case 'sharpNear':
        return result.debug?.sharpNearUri ?? null;
      case 'sharpFar':
        return result.debug?.sharpFarUri ?? null;
      case 'maskConf':
        return maskConfUri;
      case 'maskM0':
        return maskM0Uri;
      case 'maskOverride':
        if (!params.maskConnectedOverride) return null;
        return maskOverridePreviewKind === 'reason' ? maskOverrideReasonUri : maskOverrideUri;
      case 'maskSilhouette':
        return params.maskSilhouetteEnabled ? maskSilhouetteUri : null;
      default:
        return result.imageUri;
    }
  }, [
    blinkScaleApplied,
    blinkShowNear,
    edgeOverlayUri,
    farUri,
    maskConfUri,
    maskM0Uri,
    maskOverrideUri,
    maskOverrideReasonUri,
    maskOverridePreviewKind,
    maskSilhouetteUri,
    params.maskConnectedOverride,
    params.maskSilhouetteEnabled,
    nearUri,
    result,
    scaledFarUri,
    noTranslationPreview,
    noTranslationUri,
    nearFallbackOffPreview,
    nearFallbackOffUri,
    sharpWindowPreview,
    sharpWindowUri,
    sharpFarAlignedPreview,
    sharpFarAlignedUri,
    nearMaskExpandPreview,
    nearMaskExpandUri,
    subjectInteriorNearPreview,
    subjectInteriorNearUri,
    nearBias010Preview,
    nearBias010Uri,
    thinLineNearPreview,
    thinLineNearUri,
    subjectLocalAlign,
    subjectLocalUri,
    subjectLocalWide16Preview,
    subjectLocalWide16Uri,
    viewMode,
  ]);

  const tabLabelForView = useCallback((mode: ResultViewMode) => {
    const row = [...VIEW_TABS, ...MASK_DEBUG_TABS, ...(__DEV__ ? DEV_VIEW_TABS : [])].find(
      (t) => t.id === mode,
    );
    return row?.label ?? mode;
  }, []);

  const onDiagnosticScreenshot = useCallback(async () => {
    if (!previewUri || diagScreenshotBusy) return;
    setDiagScreenshotBusy(true);
    setNotice('');
    try {
      const captureHms = await captureTimeFromNearUri(nearUri);
      const diagOpts = buildDiagnosticOpts();
      let report = null;
      if (diagOpts != null) {
        setNotice('診断を取得中…');
        try {
          report = await collectDiagnosticReportData({ ...diagOpts, includePassthrough: false });
        } catch (collectErr) {
          logError('result', 'diag screenshot collect failed', collectErr);
          setNotice('診断の一部を省略して画像を生成中…');
        }
      }
      setNotice('画像を生成中…');
      const cacheUri = await encodeDiagnosticScreenshot(
        previewUri,
        {
          appVersion: APP_DISPLAY_VERSION,
          captureSerial: state.sessionCaptureSerial,
          tabLabel: tabLabelForView(viewMode),
          viewMode,
          maskConnectedOverride: params.maskConnectedOverride,
          maskSilhouetteEnabled: params.maskSilhouetteEnabled,
          subjectLocalAlign,
          subjectLocalWide16Preview,
          noTranslationPreview,
          nearFallbackOffPreview,
          sharpWindowRadiusPreview: sharpWindowPreview ? DIAG_MASK_SHARP_WINDOW_RADIUS : null,
          sharpFarAlignedPreview,
          nearMaskExpandPreview,
          subjectInteriorNearPreview,
          thinLineNearPreview,
          nearBias010Preview,
          appliedScale: result?.scaleCorrection?.appliedScale ?? null,
          viewScope: '全体',
          fusionTotalMs: result?.timings.totalMs ?? null,
          captureTimeHms: captureHms,
          switchedAtHms: formatCaptureTimeHms(new Date()),
        },
        report,
      );
      const dest = await saveCacheUriToGallery(cacheUri);
      setNotice(
        dest === 'gallery'
          ? '状態つきスクショをギャラリーに保存しました'
          : '権限がないため共有シートを開きました',
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '状態つきスクショの保存に失敗しました');
    } finally {
      setDiagScreenshotBusy(false);
    }
  }, [
    buildDiagnosticOpts,
    diagScreenshotBusy,
    nearUri,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpWindowPreview,
    sharpFarAlignedPreview,
    nearMaskExpandPreview,
    subjectInteriorNearPreview,
    thinLineNearPreview,
    params.maskConnectedOverride,
    params.maskSilhouetteEnabled,
    previewUri,
    result,
    state.sessionCaptureSerial,
    subjectLocalAlign,
    subjectLocalWide16Preview,
    subjectLocalWide16Uri,
    tabLabelForView,
    viewMode,
  ]);

  const onFiveDiagnosticScreenshots = useCallback(async () => {
    if (!result?.imageUri || !nearUri || !farUri || diagFiveBusy || diagScreenshotBusy || running) return;
    setDiagFiveBusy(true);
    setDiagFiveProgress('');
    setNotice('');
    const uiSaved: FiveScreenshotUiSnapshot = {
      viewMode,
      subjectLocalAlign,
      subjectLocalWide16Preview,
      noTranslationPreview,
      nearFallbackOffPreview,
      sharpWindowRadiusPreview: sharpWindowPreview ? DIAG_MASK_SHARP_WINDOW_RADIUS : null,
      sharpFarAlignedPreview,
      nearMaskExpandPreview,
      subjectInteriorNearPreview,
      thinLineNearPreview,
      nearBias010Preview,
    };
    const plan = planFiveDiagnosticScreenshots(result);
    const activeTotal = plan.filter((p) => !p.skip).length;
    let done = 0;
    const failures: string[] = [];
    const skipped: string[] = [];
    let report: import('@/perf/diagnosticReport').DiagnosticReportData | null = null;
    try {
      const captureHms = await captureTimeFromNearUri(nearUri);
      const diagOpts = buildDiagnosticOpts();
      if (diagOpts != null) {
        setNotice('診断を取得中…');
        try {
          report = await collectDiagnosticReportData({ ...diagOpts, includePassthrough: false });
        } catch (collectErr) {
          logError('result', 'diag five collect failed', collectErr);
        }
      }
      const resolveCtx: ResolveFiveShotContext = {
        result,
        params,
        nearUri,
        farUri,
        nearPoint: source?.nearPoint ?? DEFAULT_NEAR,
      };
      const metaBase = {
        appVersion: APP_DISPLAY_VERSION,
        captureSerial: state.sessionCaptureSerial,
        maskConnectedOverride: params.maskConnectedOverride,
        maskSilhouetteEnabled: params.maskSilhouetteEnabled,
        nearFallbackOffPreview: false,
        sharpWindowRadiusPreview: null,
        sharpFarAlignedPreview: false,
        nearMaskExpandPreview: false,
        subjectInteriorNearPreview: false,
        thinLineNearPreview: false,
        nearBias010Preview: false,
        subjectLocalWide16Preview: false,
        appliedScale: result.scaleCorrection?.appliedScale ?? null,
        viewScope: '全体' as const,
        fusionTotalMs: result.timings.totalMs ?? null,
        captureTimeHms: captureHms,
        switchedAtHms: formatCaptureTimeHms(new Date()),
      };
      for (const shot of plan) {
        setDiagFiveProgress(`${shot.index}/${plan.length} ${shot.label}`);
        if (shot.skip) {
          skipped.push(shot.label);
          continue;
        }
        try {
          if (shot.kind === 'short_report') {
            const at = new Date();
            const r = await saveShortDiagnosticReportArtifact(
              report,
              {
                ...metaBase,
                tabLabel: shot.tabLabel,
                viewMode: shot.viewMode,
                subjectLocalAlign: false,
                subjectLocalWide16Preview: false,
                noTranslationPreview: false,
                nearFallbackOffPreview: false,
                sharpWindowRadiusPreview: null,
                sharpFarAlignedPreview: false,
                nearMaskExpandPreview: false,
                subjectInteriorNearPreview: false,
                thinLineNearPreview: false,
                nearBias010Preview: false,
              },
              at,
            );
            if (!r.saved) failures.push(shot.label);
            else {
              done += 1;
              if (r.mode === 'image') skipped.push('短縮診断は画像に焼き込み保存');
            }
            continue;
          }
          const previewForShot = await resolveFiveShotPreviewUri(shot, resolveCtx);
          if (!previewForShot) {
            failures.push(shot.label);
            continue;
          }
          const cacheUri = await encodeDiagnosticScreenshot(
            previewForShot,
            {
              ...metaBase,
              tabLabel: shot.tabLabel,
              viewMode: shot.viewMode,
              subjectLocalAlign: shot.subjectLocalAlign,
              subjectLocalWide16Preview: shot.subjectLocalWide16 ?? false,
              noTranslationPreview: shot.noTranslationPreview,
              nearFallbackOffPreview: shot.nearFallbackOff ?? false,
              sharpWindowRadiusPreview: shot.sharpWindowRadius ?? null,
              sharpFarAlignedPreview: shot.sharpFarAligned ?? false,
              nearMaskExpandPreview: shot.nearMaskExpand ?? false,
              subjectInteriorNearPreview: shot.subjectInteriorNear ?? false,
              thinLineNearPreview: shot.thinLineNear ?? false,
              nearBias010Preview: shot.nearBias010 ?? false,
              viewScope:
                shot.kind === 'subject_crop'
                  ? (resolveCtx.subjectCropFromMask?.mode ?? '点中心')
                  : metaBase.viewScope,
            },
            report,
            shot.filenameTag,
          );
          await saveCacheUriToGallery(cacheUri);
          done += 1;
        } catch (e) {
          logError('result', `diag five shot failed: ${shot.id}`, e);
          failures.push(shot.label);
        }
      }
      const parts: string[] = [];
      parts.push(`診断スクショ: ${done}/${activeTotal} 枚をギャラリーに保存`);
      if (skipped.length > 0) parts.push(DIAG_FIVE_SHOT_SKIP_NOTRANS_REASON);
      if (failures.length > 0) parts.push(`失敗: ${failures.join('、')}`);
      setNotice(parts.join(' / '));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : `${DIAG_FULL_SCREENSHOT_LABEL}に失敗しました`);
    } finally {
      setViewMode(uiSaved.viewMode);
      setSubjectLocalAlign(uiSaved.subjectLocalAlign);
      setSubjectLocalWide16Preview(uiSaved.subjectLocalWide16Preview);
      setNoTranslationPreview(uiSaved.noTranslationPreview);
      setNearFallbackOffPreview(uiSaved.nearFallbackOffPreview);
      setSharpWindowPreview(uiSaved.sharpWindowRadiusPreview === DIAG_MASK_SHARP_WINDOW_RADIUS);
      setSharpFarAlignedPreview(uiSaved.sharpFarAlignedPreview);
      setNearMaskExpandPreview(uiSaved.nearMaskExpandPreview);
      setSubjectInteriorNearPreview(uiSaved.subjectInteriorNearPreview);
      setThinLineNearPreview(uiSaved.thinLineNearPreview);
      setNearBias010Preview(uiSaved.nearBias010Preview);
      setDiagFiveBusy(false);
      setDiagFiveProgress('');
    }
  }, [
    buildDiagnosticOpts,
    diagFiveBusy,
    diagScreenshotBusy,
    farUri,
    nearUri,
    params,
    result,
    running,
    source?.nearPoint,
    state.sessionCaptureSerial,
    subjectLocalAlign,
    noTranslationPreview,
    nearFallbackOffPreview,
    sharpWindowPreview,
    sharpFarAlignedPreview,
    nearMaskExpandPreview,
    subjectInteriorNearPreview,
    thinLineNearPreview,
    nearBias010Preview,
    viewMode,
  ]);

  const patch = useCallback(
    (p: Partial<typeof params>) => {
      dispatch({ type: 'PATCH_FUSION_PARAMS', payload: p });
      setPreviewMode(true);
    },
    [dispatch],
  );

  const runOverrideCompare = useCallback(async () => {
    if (!nearUri || !farUri || !source) return;
    setCompareRunning(true);
    setCompareProgress('比較 準備中…');
    try {
      let manualMask;
      if (state.manualMaskUri) {
        manualMask = (await loadImage(state.manualMaskUri)).image;
      }
      const cells = await runMaskOverrideCompare({
        nearUri,
        farUri,
        baseParams: params,
        outputLongSide: PREVIEW_FUSION_LONG_SIDE,
        fuseOptions: {
          referenceUriForPsnr: refPsnr,
          manualMask,
          subjectPoint: source.nearPoint ?? DEFAULT_NEAR,
          orientation: source.nearOrientation,
          maskPostProcess: DEFAULT_MASK_POST_PROCESS_STAGE,
          preloadNearBeforeFusion: state.captureSettings.preloadNearBeforeFusion,
        },
        onProgress: (index, total, preset) => {
          setCompareProgress(`比較 ${index}/${total}（${preset.label}）`);
        },
      });
      setCompareCells(cells);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '比較に失敗しました');
    } finally {
      setCompareRunning(false);
      setCompareProgress('');
    }
  }, [
    farUri,
    nearUri,
    params,
    refPsnr,
    source,
    state.captureSettings.preloadNearBeforeFusion,
    state.manualMaskUri,
  ]);

  const runLegacyCompare = useCallback(async () => {
    if (!nearUri || !farUri || !source) return;
    setLegacyCompareRunning(true);
    setLegacyCompareProgress('旧設定比較 準備中…');
    try {
      let manualMask;
      if (state.manualMaskUri) {
        manualMask = (await loadImage(state.manualMaskUri)).image;
      }
      const cells = await runMaskLegacyCompare({
        nearUri,
        farUri,
        baseParams: params,
        outputLongSide: PREVIEW_FUSION_LONG_SIDE,
        subjectPoint: source.nearPoint ?? DEFAULT_NEAR,
        backgroundPoint: source.farPoint ?? DEFAULT_FAR,
        fuseOptions: {
          referenceUriForPsnr: refPsnr,
          manualMask,
          orientation: source.nearOrientation,
          preloadNearBeforeFusion: state.captureSettings.preloadNearBeforeFusion,
        },
        onProgress: (index, total, preset) => {
          setLegacyCompareProgress(`旧設定比較 ${index}/${total}（${preset.label}）`);
        },
      });
      setLegacyCompareCells(cells);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '旧設定比較に失敗しました');
    } finally {
      setLegacyCompareRunning(false);
      setLegacyCompareProgress('');
    }
  }, [
    farUri,
    nearUri,
    params,
    refPsnr,
    source,
    state.captureSettings.preloadNearBeforeFusion,
    state.manualMaskUri,
  ]);

  const runCaptureDataCollectJob = useCallback(async () => {
    if (!nearUri || !farUri || !source) return;
    setCaptureDataCollectRunning(true);
    setCaptureDataCollectProgress('撮影データ収集 準備中…');
    setCaptureDataCollectReport(null);
    try {
      let manualMask;
      if (state.manualMaskUri) {
        manualMask = (await loadImage(state.manualMaskUri)).image;
      }
      const at = new Date();
      const captureHms = (await captureTimeFromNearUri(nearUri)) ?? formatCaptureTimeHms(at);
      const filenameMeta: DiagnosticScreenshotMeta = {
        appVersion: APP_DISPLAY_VERSION,
        captureSerial: state.sessionCaptureSerial,
        tabLabel: '比較',
        viewMode: 'result',
        maskConnectedOverride: params.maskConnectedOverride,
        maskSilhouetteEnabled: params.maskSilhouetteEnabled,
        subjectLocalAlign: false,
        subjectLocalWide16Preview: false,
        noTranslationPreview: false,
        nearFallbackOffPreview: false,
        sharpWindowRadiusPreview: null,
        sharpFarAlignedPreview: false,
        nearMaskExpandPreview: false,
        subjectInteriorNearPreview: false,
        thinLineNearPreview: false,
        nearBias010Preview: false,
        appliedScale: result?.scaleCorrection?.appliedScale ?? null,
        viewScope: '全体',
        fusionTotalMs: result?.timings.totalMs ?? null,
        captureTimeHms: captureHms,
        switchedAtHms: formatCaptureTimeHms(at),
      };
      const outcome = await runCaptureDataCollect({
        nearUri,
        farUri,
        baseParams: params,
        filenameMeta,
        at,
        subjectPoint: source.nearPoint ?? DEFAULT_NEAR,
        fuseOptions: {
          manualMask,
          referenceUriForPsnr: refPsnr,
          subjectPoint: source.nearPoint ?? DEFAULT_NEAR,
          orientation: source.nearOrientation,
          maskPostProcess: maskPostStage,
        },
        onProgress: (label) => setCaptureDataCollectProgress(label),
      });
      await Clipboard.setStringAsync(outcome.clipboardText);
      setCaptureDataCollectReport(outcome.clipboardText);
      setNotice(
        outcome.sheet3Uri
          ? '撮影データ収集: シート3枚と解像度比較クロップを保存・クリップボードにコピーしました（設定未変更）'
          : '撮影データ収集: シート2枚を保存。解像度比較は失敗（クリップボードに理由）',
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '撮影データ収集に失敗しました');
    } finally {
      setCaptureDataCollectRunning(false);
      setCaptureDataCollectProgress('');
    }
  }, [
    farUri,
    nearUri,
    params,
    refPsnr,
    source,
    state.manualMaskUri,
    state.sessionCaptureSerial,
    result?.scaleCorrection?.appliedScale,
    result?.timings.totalMs,
    maskPostStage,
  ]);

  const runSharpFarFuseCompare = useCallback(async () => {
    if (!nearUri || !farUri || !source) return;
    setSharpFarFuseCompareRunning(true);
    setSharpFarFuseCompareProgress('FAR鮮鋭度 本番比較 準備中…');
    setSharpFarFuseCompareReport(null);
    try {
      let manualMask;
      if (state.manualMaskUri) {
        manualMask = (await loadImage(state.manualMaskUri)).image;
      }
      const at = new Date();
      const captureHms = (await captureTimeFromNearUri(nearUri)) ?? formatCaptureTimeHms(at);
      const filenameMeta: DiagnosticScreenshotMeta = {
        appVersion: APP_DISPLAY_VERSION,
        captureSerial: state.sessionCaptureSerial,
        tabLabel: '比較',
        viewMode: 'result',
        maskConnectedOverride: params.maskConnectedOverride,
        maskSilhouetteEnabled: params.maskSilhouetteEnabled,
        subjectLocalAlign: false,
        subjectLocalWide16Preview: false,
        noTranslationPreview: false,
        nearFallbackOffPreview: false,
        sharpWindowRadiusPreview: null,
        sharpFarAlignedPreview: false,
        nearMaskExpandPreview: false,
        subjectInteriorNearPreview: false,
        thinLineNearPreview: false,
        nearBias010Preview: false,
        appliedScale: result?.scaleCorrection?.appliedScale ?? null,
        viewScope: '全体',
        fusionTotalMs: result?.timings.totalMs ?? null,
        captureTimeHms: captureHms,
        switchedAtHms: formatCaptureTimeHms(at),
      };
      const diagOpts = buildDiagnosticOpts();
      let shortDiagnostic = '=== 診断（短縮） ===\n（診断データ未取得）';
      if (diagOpts) {
        const data = await collectDiagnosticReportData({
          ...diagOpts,
          includePassthrough: false,
        });
        shortDiagnostic = formatDiagnosticReportShort(data);
      }
      const outcome = await runSharpFarAlignFuseCompare({
        nearUri,
        farUri,
        baseParams: params,
        filenameMeta,
        at,
        subjectPoint: source.nearPoint ?? DEFAULT_NEAR,
        shortDiagnosticText: shortDiagnostic,
        fuseOptions: {
          manualMask,
          referenceUriForPsnr: refPsnr,
          subjectPoint: source.nearPoint ?? DEFAULT_NEAR,
          orientation: source.nearOrientation,
          maskPostProcess: maskPostStage,
        },
        onProgress: (label) => setSharpFarFuseCompareProgress(label),
      });
      await Clipboard.setStringAsync(outcome.clipboardText);
      setSharpFarFuseCompareReport(outcome.clipboardText);
      setNotice(
        'シート2枚を保存し、短縮診断＋比較結果をクリップボードにコピーしました（設定トグル未変更）',
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'FAR鮮鋭度比較に失敗しました');
    } finally {
      setSharpFarFuseCompareRunning(false);
      setSharpFarFuseCompareProgress('');
    }
  }, [
    farUri,
    nearUri,
    params,
    refPsnr,
    source,
    state.manualMaskUri,
    state.sessionCaptureSerial,
    result?.scaleCorrection?.appliedScale,
    result?.timings.totalMs,
    maskPostStage,
    buildDiagnosticOpts,
  ]);

  const onSave = async () => {
    if (!nearUri || !farUri) return;
    setSaveBusy(true);
    setNotice('');
    try {
      setPreviewMode(false);
      let manualMask;
      if (state.manualMaskUri) {
        manualMask = (await loadImage(state.manualMaskUri)).image;
      }
      const cacheUri = await exportFullFusionToCache({
        nearUri,
        farUri,
        params,
        manualMask,
        referenceUriForPsnr: refPsnr,
        subjectPoint: source?.nearPoint,
        orientation: source?.nearOrientation,
        maskPostProcess: maskPostStage,
      });
      await loadImage(cacheUri);
      const dest = await saveCacheUriToGallery(cacheUri);
      setNotice(dest === 'gallery' ? 'ギャラリーに保存しました' : '権限がないため共有シートを開きました');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '保存に失敗しました');
    } finally {
      setSaveBusy(false);
    }
  };

  if (!source) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: '合成結果' }} />
        <Text style={styles.msg}>合成する画像がありません</Text>
        <PrimaryButton label="ホーム" onPress={() => router.replace('/')} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: `合成結果 ${APP_DISPLAY_VERSION}`,
          headerBackVisible: true,
          gestureEnabled: true,
        }}
      />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.versionTag}>JS {APP_DISPLAY_VERSION}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabRow}>
          {VIEW_TABS.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setViewMode(t.id)}
              style={[styles.tab, viewMode === t.id && styles.tabActive]}
            >
              <Text style={styles.tabText}>{t.label}</Text>
            </Pressable>
          ))}
          {MASK_DEBUG_TABS.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setViewMode(t.id)}
              style={[styles.tab, styles.tabDev, viewMode === t.id && styles.tabActive]}
            >
              <Text style={styles.tabText}>{t.label}</Text>
            </Pressable>
          ))}
          {__DEV__
            ? DEV_VIEW_TABS.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => setViewMode(t.id)}
                  style={[styles.tab, styles.tabDev, viewMode === t.id && styles.tabActive]}
                >
                  <Text style={styles.tabText}>{t.label}</Text>
                </Pressable>
              ))
            : null}
        </ScrollView>

        {previewUri ? (
          <Pressable
            onPress={(e) => onPreviewTap(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            style={[styles.preview, { width: previewBoxW, height: previewBoxH }]}
          >
            <Image source={{ uri: previewUri }} style={styles.previewFill} resizeMode="contain" />
          </Pressable>
        ) : (
          <View style={[styles.preview, styles.previewEmpty]}>
            <Text style={styles.msg}>
              {viewMode === 'edgeOverlay' && edgeOverlayBusy
                ? 'エッジ画像を生成中…'
                : (viewMode === 'maskConf' ||
                      viewMode === 'maskM0' ||
                      viewMode === 'maskOverride' ||
                      viewMode === 'maskSilhouette') &&
                    maskDebugBusy
                  ? 'マスク中間画像を生成中…'
                  : viewMode === 'maskOverride' && !params.maskConnectedOverride
                    ? '連結上書きを ON にしてください'
                    : viewMode === 'maskSilhouette' && !params.maskSilhouetteEnabled
                      ? 'シルエットを ON にしてください'
                      : 'プレビューを生成中…'}
            </Text>
          </View>
        )}

        {viewMode === 'maskOverride' && params.maskConnectedOverride ? (
          <View style={styles.overrideKindRow}>
            <Pressable
              onPress={() => setMaskOverridePreviewKind('flags')}
              style={[
                styles.overrideKindBtn,
                maskOverridePreviewKind === 'flags' && styles.overrideKindBtnActive,
              ]}
            >
              <Text style={styles.tabText}>上書きマップ</Text>
            </Pressable>
            <Pressable
              onPress={() => setMaskOverridePreviewKind('reason')}
              style={[
                styles.overrideKindBtn,
                maskOverridePreviewKind === 'reason' && styles.overrideKindBtnActive,
              ]}
            >
              <Text style={styles.tabText}>拒否理由</Text>
            </Pressable>
          </View>
        ) : null}
        {viewMode === 'maskOverride' && maskOverridePreviewKind === 'reason' ? (
          <Text style={styles.hintDev}>
            白=塗り / 赤=色 / 青=FAR尖 / 黄=NEAR尖 / 灰=距離 / 黒=未接続
          </Text>
        ) : null}

        <Text style={styles.hintProbe}>画像タップで作業解像度のマスク指標（中心・3×3平均）</Text>
        {pointSampleText ? (
          <Text selectable style={styles.pointSample}>
            {pointSampleText}
          </Text>
        ) : null}

        {__DEV__ && viewMode === 'edgeOverlay' ? (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              {edgeAlignApplied ? '位置合わせ後（推定 offset 適用）' : '位置合わせ前'}
            </Text>
            <Switch value={edgeAlignApplied} onValueChange={setEdgeAlignApplied} />
          </View>
        ) : null}
        {__DEV__ && viewMode === 'blink' ? (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              {blinkScaleApplied ? 'FARは補正後（拡大率・平行移動）' : 'FARは補正前'}
            </Text>
            <Switch value={blinkScaleApplied} onValueChange={setBlinkScaleApplied} />
          </View>
        ) : null}
        {__DEV__ && viewMode === 'blink' ? (
          <Text style={styles.hintDev}>0.5秒ごとに NEAR / FAR を自動切替</Text>
        ) : null}
        {__DEV__ && viewMode === 'edgeOverlay' ? (
          <Text style={styles.hintDev}>赤=NEARエッジ / 青=FARエッジ（Sobel勾配、長辺256px）</Text>
        ) : null}

        <ErrorBanner message={error ?? ''} />
        {result?.psnrDb != null && (
          <MetricRow label="PSNR（M3）" value={`${result.psnrDb.toFixed(2)} dB`} />
        )}
        {result?.alignOffset && (
          <MetricRow
            label="位置合わせ"
            value={`dx ${result.alignOffset.dx.toFixed(1)} dy ${result.alignOffset.dy.toFixed(1)} conf ${(result.alignConfidence * 100).toFixed(0)}%`}
          />
        )}
        {result?.alignWarning && (
          <ErrorBanner message="位置合わせの信頼度が低い可能性があります。手動マスクで補正できます（M9）。" />
        )}

        <View style={styles.timings}>
          {result &&
            Object.entries(result.timings).map(([k, v]) => (
              <MetricRow key={k} label={k} value={`${Math.round(v)} ms`} />
            ))}
        </View>

        <PrimaryButton
          label={MASK_POST_STAGE_BUTTON_LABEL[maskPostStage]}
          onPress={() => {
            dispatch({
              type: 'SET_MASK_POST_PROCESS_STAGE',
              payload: nextMaskPostProcessStage(maskPostStage),
            });
            setPreviewMode(true);
          }}
          disabled={running}
          style={{ marginBottom: 8, backgroundColor: '#2a3a4a' }}
        />

        <Pressable
          style={styles.diagExperimentHeader}
          onPress={() => setDiagExperimentExpanded((v) => !v)}
        >
          <Text style={styles.diagExperimentHeaderText}>
            診断(実験) {diagExperimentExpanded ? '▲' : '▼'}
          </Text>
        </Pressable>
        {diagExperimentExpanded ? (
          <>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            被写体局所補正
            {subjectLocalBusy
              ? '（計測中…）'
              : subjectLocalResidualPx
                ? ` dx${subjectLocalResidualPx.dx >= 0 ? '+' : ''}${subjectLocalResidualPx.dx.toFixed(1)} dy${subjectLocalResidualPx.dy >= 0 ? '+' : ''}${subjectLocalResidualPx.dy.toFixed(1)}px`
                : '（OFF時は未計測）'}
          </Text>
          <Switch
            value={subjectLocalAlign}
            onValueChange={setSubjectLocalAlign}
            disabled={
              !result ||
              subjectLocalBusy ||
              running ||
              subjectLocalWide16Preview ||
              nearFallbackOffPreview ||
              sharpWindowPreview ||
              sharpFarAlignedPreview ||
              nearMaskExpandPreview ||
              subjectInteriorNearPreview ||
              thinLineNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {subjectLocalAlign ? (
          <Text style={styles.hintProbe}>
            合成タブで表示のみ変更（マスク0.5〜0.85でFARに局所ズレ160の被写体残差を追加）
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            FAR被写体補正を±16まで
            {subjectLocalWide16Busy ? '（再ブレンド中…）' : '（±8張り付き時は広±16・診断）'}
          </Text>
          <Switch
            value={subjectLocalWide16Preview}
            onValueChange={setSubjectLocalWide16Preview}
            disabled={
              !result ||
              !nearUri ||
              !farUri ||
              subjectLocalWide16Busy ||
              running ||
              subjectLocalAlign ||
              subjectLocalBusy ||
              nearFallbackOffPreview ||
              sharpWindowPreview ||
              sharpFarAlignedPreview ||
              nearMaskExpandPreview ||
              subjectInteriorNearPreview ||
              thinLineNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {subjectLocalWide16Preview && !subjectLocalAlign ? (
          <Text style={styles.hintProbe}>
            合成タブ: 被写体±8が端張り付きなら広±16残差で mask0.5〜0.85 にFAR平行移動して再ブレンド
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            平行移動を使わない
            {noTranslationBusy
              ? '（再ブレンド中…）'
              : result?.postScaleTranslation?.applied
                ? `（本番 dx${result.postScaleTranslation.appliedDx.toFixed(1)} dy${result.postScaleTranslation.appliedDy.toFixed(1)}→0）`
                : '（本番も平行移動なし）'}
          </Text>
          <Switch
            value={noTranslationPreview}
            onValueChange={setNoTranslationPreview}
            disabled={
              !result || noTranslationBusy || running || subjectLocalBusy || subjectLocalWide16Busy
            }
          />
        </View>
        {noTranslationPreview && !subjectLocalAlign && !subjectLocalWide16Preview ? (
          <Text style={styles.hintProbe}>
            合成タブ: 拡大率のみで再ブレンド（postScaleTranslation 未適用・診断プレビュー）
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            NEARフォールバックOFF
            {nearFallbackOffBusy
              ? '（再ブレンド中…）'
              : '（低テクスチャ補完なし・診断プレビュー）'}
          </Text>
          <Switch
            value={nearFallbackOffPreview}
            onValueChange={setNearFallbackOffPreview}
            disabled={
              !result ||
              nearFallbackOffBusy ||
              running ||
              subjectLocalBusy ||
              subjectLocalAlign ||
              subjectLocalWide16Preview ||
              noTranslationPreview ||
              sharpWindowPreview ||
              sharpFarAlignedPreview ||
              nearMaskExpandPreview ||
              subjectInteriorNearPreview ||
              thinLineNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {nearFallbackOffPreview && !subjectLocalAlign && !noTranslationPreview ? (
          <Text style={styles.hintProbe}>合成タブ: マスクを NEAR フォールバック無しで作り直して再ブレンド</Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            鮮鋭度窓半径3
            {sharpWindowBusy
              ? '（再ブレンド中…）'
              : `（既定6→${DIAG_MASK_SHARP_WINDOW_RADIUS}・診断プレビュー）`}
          </Text>
          <Switch
            value={sharpWindowPreview}
            onValueChange={setSharpWindowPreview}
            disabled={
              !result ||
              sharpWindowBusy ||
              running ||
              subjectLocalBusy ||
              subjectLocalAlign ||
              subjectLocalWide16Preview ||
              noTranslationPreview ||
              nearFallbackOffPreview ||
              sharpFarAlignedPreview ||
              nearMaskExpandPreview ||
              subjectInteriorNearPreview ||
              thinLineNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {sharpWindowPreview && !subjectLocalAlign && !noTranslationPreview && !nearFallbackOffPreview ? (
          <Text style={styles.hintProbe}>合成タブ: 鮮鋭度窓半径3でマスク輪郭を再生成して再ブレンド</Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            nearBias 0.10（診断）
            {nearBias010Busy ? '（再ブレンド中…）' : '（0.02→0.10・混合帯NEAR寄せ）'}
          </Text>
          <Switch
            value={nearBias010Preview}
            onValueChange={setNearBias010Preview}
            disabled={
              !result ||
              nearBias010Busy ||
              running ||
              subjectLocalBusy ||
              subjectLocalAlign ||
              subjectLocalWide16Preview ||
              noTranslationPreview ||
              nearFallbackOffPreview ||
              sharpWindowPreview ||
              sharpFarAlignedPreview ||
              nearMaskExpandPreview ||
              subjectInteriorNearPreview ||
              thinLineNearPreview
            }
          />
        </View>
        {nearBias010Preview &&
        !subjectLocalAlign &&
        !subjectLocalWide16Preview &&
        !noTranslationPreview &&
        !nearFallbackOffPreview &&
        !sharpWindowPreview &&
        !sharpFarAlignedPreview &&
        !nearMaskExpandPreview &&
        !subjectInteriorNearPreview &&
        !thinLineNearPreview ? (
          <Text style={styles.hintProbe}>
            合成タブ: nearBias のみ 0.10 にしてマスク再生成・再ブレンド（他不変・一括出力 nearBias010）
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            sharpFarAfterAlign を OFF で比較
            {sharpFarAlignedBusy ? '（再ブレンド中…）' : '（旧既定・未ワープFAR鮮鋭度）'}
          </Text>
          <Switch
            value={sharpFarAlignedPreview}
            onValueChange={setSharpFarAlignedPreview}
            disabled={
              !result ||
              sharpFarAlignedBusy ||
              running ||
              subjectLocalBusy ||
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
              nearMaskExpandPreview ||
              subjectInteriorNearPreview ||
              thinLineNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {sharpFarAlignedPreview &&
        !subjectLocalAlign &&
        !subjectLocalWide16Preview &&
        !noTranslationPreview &&
        !nearFallbackOffPreview &&
        !sharpWindowPreview &&
        !nearMaskExpandPreview &&
        !subjectInteriorNearPreview &&
        !thinLineNearPreview ? (
          <Text style={styles.hintProbe}>
            合成タブ: 本番(ON)に対し、合わせ前の FAR 鮮鋭度でマスクを作り直して再ブレンド
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            maskBlur を解像度比で換算（保存フルのみ実験）
            {params.maskBlurScaleByRes
              ? ` sigma×${(params.workLongSide / Math.max(result?.width ?? 1, result?.height ?? 1)).toFixed(3)}`
              : '（OFF）'}
          </Text>
          <Switch
            value={params.maskBlurScaleByRes}
            onValueChange={(v) => patch({ maskBlurScaleByRes: v })}
            disabled={running || captureDataCollectRunning}
          />
        </View>
        {params.maskBlurScaleByRes ? (
          <Text style={styles.hintProbe}>
            作業マスクぼかし: sigma_work = maskBlur × (作業長辺/出力長辺)。プレビュー長辺1024では変化なし。保存・撮影データ収集シート3列4を参照
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            NEAR側マスクを外側へ拡大
            {nearMaskExpandBusy ? '（再ブレンド中…）' : '（NEAR=1を半径2px max・診断）'}
          </Text>
          <Switch
            value={nearMaskExpandPreview}
            onValueChange={setNearMaskExpandPreview}
            disabled={
              !result ||
              nearMaskExpandBusy ||
              running ||
              subjectLocalBusy ||
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
              sharpFarAlignedPreview ||
              subjectInteriorNearPreview ||
              thinLineNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {nearMaskExpandPreview &&
        !subjectLocalAlign &&
        !subjectLocalWide16Preview &&
        !noTranslationPreview &&
        !nearFallbackOffPreview &&
        !sharpWindowPreview &&
        !sharpFarAlignedPreview &&
        !subjectInteriorNearPreview &&
        !thinLineNearPreview ? (
          <Text style={styles.hintProbe}>
            合成タブ: マスク再生成のあと（ぼかし・穴埋め・closing後）NEAR=1を半径2で外へ広げて再ブレンド
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            被写体内部はNEAR固定
            {subjectInteriorNearBusy
              ? '（再ブレンド中…）'
              : '（R≥0.9成分の穴埋め→max・診断）'}
          </Text>
          <Switch
            value={subjectInteriorNearPreview}
            onValueChange={setSubjectInteriorNearPreview}
            disabled={
              !result ||
              subjectInteriorNearBusy ||
              running ||
              subjectLocalBusy ||
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
              sharpFarAlignedPreview ||
              nearMaskExpandPreview ||
              thinLineNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {subjectInteriorNearPreview &&
        !subjectLocalAlign &&
        !subjectLocalWide16Preview &&
        !noTranslationPreview &&
        !nearFallbackOffPreview &&
        !sharpWindowPreview &&
        !sharpFarAlignedPreview &&
        !nearMaskExpandPreview &&
        !thinLineNearPreview ? (
          <Text style={styles.hintProbe}>
            合成タブ: 再生成マスク上の被写体連結成分を穴埋めし NEAR=1 と max して再ブレンド
          </Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>
            細線をNEAR化
            {thinLineNearBusy
              ? '（再ブレンド中…）'
              : '（R<0.5の100px以下島→NEAR=1・診断）'}
          </Text>
          <Switch
            value={thinLineNearPreview}
            onValueChange={setThinLineNearPreview}
            disabled={
              !result ||
              thinLineNearBusy ||
              running ||
              subjectLocalBusy ||
      subjectLocalAlign ||
      subjectLocalWide16Preview ||
      noTranslationPreview ||
      nearFallbackOffPreview ||
      sharpWindowPreview ||
              sharpFarAlignedPreview ||
              nearMaskExpandPreview ||
              subjectInteriorNearPreview ||
              nearBias010Preview
            }
          />
        </View>
        {thinLineNearPreview &&
        !subjectLocalAlign &&
        !subjectLocalWide16Preview &&
        !noTranslationPreview &&
        !nearFallbackOffPreview &&
        !sharpWindowPreview &&
        !sharpFarAlignedPreview &&
        !nearMaskExpandPreview &&
        !subjectInteriorNearPreview ? (
          <Text style={styles.hintProbe}>
            合成タブ: マスク再生成（ぼかし・穴埋め・closing後）に小さなFAR島をNEAR=1化して再ブレンド
          </Text>
        ) : null}

        <PrimaryButton
          label={diagScreenshotBusy ? '状態つきスクショ保存中…' : '状態つきスクショ'}
          onPress={() => void onDiagnosticScreenshot()}
          disabled={!previewUri || diagScreenshotBusy || diagFiveBusy || running}
          style={{ marginBottom: 8, backgroundColor: '#3a3a5a' }}
        />
        <PrimaryButton
          label={
            diagFiveBusy
              ? diagFiveProgress
                ? `${DIAG_FULL_SCREENSHOT_LABEL} ${diagFiveProgress}…`
                : `${DIAG_FULL_SCREENSHOT_LABEL} 準備中…`
              : DIAG_FULL_SCREENSHOT_LABEL
          }
          onPress={() => void onFiveDiagnosticScreenshots()}
          disabled={!result?.imageUri || diagFiveBusy || diagScreenshotBusy || running}
          style={{ marginBottom: 8, backgroundColor: '#2d4a3a' }}
        />
          </>
        ) : null}

        <LabeledSlider
          label="閾値"
          value={params.threshold}
          minimumValue={0.01}
          maximumValue={0.3}
          onValueChange={(v) => patch({ threshold: v })}
        />
        <LabeledSlider
          label="マスクぼかし"
          value={params.maskBlurRadius}
          minimumValue={0}
          maximumValue={12}
          step={1}
          onValueChange={(v) => patch({ maskBlurRadius: v })}
        />
        <LabeledSlider
          label="NEAR寄り"
          value={params.nearBias}
          minimumValue={-0.2}
          maximumValue={0.2}
          onValueChange={(v) => patch({ nearBias: v })}
        />
        <LabeledSlider
          label="境界収縮"
          value={params.haloShrink}
          minimumValue={0}
          maximumValue={0.1}
          onValueChange={(v) => patch({ haloShrink: v })}
        />

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>位置合わせ</Text>
          <Switch value={params.align} onValueChange={(v) => patch({ align: v })} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>色合わせ（簡易）</Text>
          <Switch value={params.colorMatch} onValueChange={(v) => patch({ colorMatch: v })} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>連結上書き（アクスタ対策）</Text>
          <Switch
            value={params.maskConnectedOverride}
            onValueChange={(v) => patch({ maskConnectedOverride: v })}
          />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>シルエット内側 NEAR 固定</Text>
          <Switch
            value={params.maskSilhouetteEnabled}
            onValueChange={(v) => patch({ maskSilhouetteEnabled: v })}
          />
        </View>
        {params.maskConnectedOverride ? (
          <>
            <LabeledSlider
              label="連結色許容"
              value={params.maskOverrideColorDist}
              minimumValue={0.05}
              maximumValue={0.3}
              step={0.01}
              onValueChange={(v) => patch({ maskOverrideColorDist: v })}
            />
            <LabeledSlider
              label="連結最大距離(px)"
              value={params.maskOverrideMaxRadiusPx}
              minimumValue={40}
              maximumValue={400}
              step={8}
              onValueChange={(v) => patch({ maskOverrideMaxRadiusPx: Math.round(v) })}
            />
            <LabeledSlider
              label="FAR鮮鋭上限（洪水）"
              value={params.maskOverrideFarSharpMax}
              minimumValue={0.01}
              maximumValue={0.2}
              step={0.001}
              onValueChange={(v) => patch({ maskOverrideFarSharpMax: v })}
            />
          </>
        ) : null}
        {params.maskSilhouetteEnabled ? (
          <>
            <LabeledSlider
              label="シルエット closing(px@256)"
              value={params.maskSilhouetteCloseRadius}
              minimumValue={2}
              maximumValue={24}
              step={1}
              onValueChange={(v) => patch({ maskSilhouetteCloseRadius: Math.round(v) })}
            />
            <LabeledSlider
              label="シルエット収縮(px@256)"
              value={params.maskSilhouetteShrinkPx}
              minimumValue={0}
              maximumValue={8}
              step={1}
              onValueChange={(v) => patch({ maskSilhouetteShrinkPx: Math.round(v) })}
            />
          </>
        ) : null}
        {result?.maskSilhouette ? (
          <Text style={styles.hintProbe}>
            シルエット {Math.round(result.maskSilhouette.ms)}ms / NEAR追加{' '}
            {(result.maskSilhouette.addedRatio * 100).toFixed(1)}% 画素
          </Text>
        ) : null}
        {result?.maskOverride ? (
          <>
            <Text style={styles.hintProbe}>
              上書き {Math.round(result.maskOverride.ms)}ms /{' '}
              {(result.maskOverride.overrideRatio * 100).toFixed(1)}% 画素
            </Text>
            <Text selectable style={styles.hintProbe}>
              {formatFloodRejectShortLine(result.maskOverride.floodRejectPct)}
            </Text>
          </>
        ) : null}

        <View style={styles.compareBtnRow}>
          <PrimaryButton
            label="比較（連結 4）"
            onPress={() => void runOverrideCompare()}
            disabled={
              running ||
              compareRunning ||
              legacyCompareRunning ||
            sharpFarFuseCompareRunning ||
            captureDataCollectRunning ||
            !nearUri ||
            !farUri
            }
            style={[styles.compareBtn, { backgroundColor: '#3a4a3a' }]}
          />
          <PrimaryButton
            label="旧設定比較"
            onPress={() => void runLegacyCompare()}
            disabled={
              running ||
              compareRunning ||
              legacyCompareRunning ||
              sharpFarFuseCompareRunning ||
              captureDataCollectRunning ||
              !nearUri ||
              !farUri
            }
            style={[styles.compareBtn, { backgroundColor: '#4a3a4a' }]}
          />
        </View>
        <PrimaryButton
          label="FAR鮮鋭度 比較(本番OFF/ON)"
          onPress={() => void runSharpFarFuseCompare()}
          disabled={
            running ||
            compareRunning ||
            legacyCompareRunning ||
            sharpFarFuseCompareRunning ||
            captureDataCollectRunning ||
            saveBusy ||
            !nearUri ||
            !farUri
          }
          style={{ marginTop: 8, backgroundColor: '#3a3a4a' }}
        />
        <PrimaryButton
          label="撮影データ収集"
          onPress={() => void runCaptureDataCollectJob()}
          disabled={
            running ||
            compareRunning ||
            legacyCompareRunning ||
            sharpFarFuseCompareRunning ||
            captureDataCollectRunning ||
            saveBusy ||
            !nearUri ||
            !farUri
          }
          style={{ marginTop: 8, backgroundColor: '#2a4a5a' }}
        />
        {compareRunning && compareProgress ? (
          <Text style={styles.hintProbe}>{compareProgress}</Text>
        ) : null}
        {legacyCompareRunning && legacyCompareProgress ? (
          <Text style={styles.hintProbe}>{legacyCompareProgress}</Text>
        ) : null}
        {sharpFarFuseCompareRunning && sharpFarFuseCompareProgress ? (
          <Text style={styles.hintProbe}>{sharpFarFuseCompareProgress}</Text>
        ) : null}
        {captureDataCollectRunning && captureDataCollectProgress ? (
          <Text style={styles.hintProbe}>{captureDataCollectProgress}</Text>
        ) : null}
        {captureDataCollectReport ? (
          <Text selectable style={[styles.hintProbe, { marginTop: 8 }]}>
            {captureDataCollectReport}
          </Text>
        ) : null}
        {sharpFarFuseCompareReport ? (
          <Text selectable style={[styles.hintProbe, { marginTop: 8 }]}>
            {sharpFarFuseCompareReport}
          </Text>
        ) : null}
        {compareCells && nearUri && farUri ? (
          <MaskOverrideCompareGrid
            cells={compareCells}
            nearUri={nearUri}
            farUri={farUri}
            baseParams={params}
            subjectPoint={source.nearPoint ?? DEFAULT_NEAR}
            maskPostStage={DEFAULT_MASK_POST_PROCESS_STAGE}
          />
        ) : null}
        {legacyCompareCells ? <MaskLegacyCompareGrid cells={legacyCompareCells} /> : null}

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>手動マスク編集（M9）</Text>
          <Switch value={maskEdit} onValueChange={setMaskEdit} />
        </View>
        {maskEdit && result?.debug?.maskUri && (
          <ManualMaskEditor
            width={winW - 32}
            height={220}
            baseMaskUri={state.manualMaskUri ?? result.debug.maskUri}
            onSaved={(uri) => {
              dispatch({ type: 'SET_MANUAL_MASK', payload: uri });
              setPreviewMode(true);
            }}
          />
        )}
        {state.manualMaskUri ? (
          <PrimaryButton
            label="手動マスクをクリア"
            onPress={() => dispatch({ type: 'SET_MANUAL_MASK', payload: null })}
            style={{ marginTop: 8, backgroundColor: '#333' }}
          />
        ) : null}

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        {__DEV__ && nearUri && farUri ? (
          <ResultDiagnosticsPanel
            nearUri={nearUri}
            farUri={farUri}
            fusedUri={result?.imageUri ?? null}
            result={result}
            params={params}
            nearPoint={source.nearPoint}
            farPoint={source.farPoint}
            captureWidth={source.captureWidth}
            captureHeight={source.captureHeight}
            nearOrientation={source.nearOrientation}
            farOrientation={source.farOrientation}
            maskUri={result?.debug?.maskUri}
            referenceUriForPsnr={refPsnr}
            previewLongSide={PREVIEW_FUSION_LONG_SIDE}
            saveBusy={saveBusy}
            onSaveBusy={setSaveBusy}
            onNotice={setNotice}
            passthroughReport={passthroughReport}
            diagCopyBusy={diagCopyBusy}
            onCopyDiagnostics={onCopyDiagnostics}
            onCopyShortDiagnostics={onCopyShortDiagnostics}
          />
        ) : null}

        <PrimaryButton
          label={S.save}
          onPress={() => void onSave()}
          disabled={saveBusy || running || diagCopyBusy}
          style={{ marginTop: 12 }}
        />
        <PrimaryButton
          label={S.retake}
          onPress={() => {
            setMaskDebugBusy(false);
            setDiagCopyBusy(false);
            setPointSampleBusy(false);
            setCompareRunning(false);
            setLegacyCompareRunning(false);
            setSharpFarFuseCompareRunning(false);
            setSubjectLocalBusy(false);
            setSubjectLocalAlign(false);
            router.replace(source.from === 'capture' ? '/capture' : '/import');
          }}
          style={{ marginTop: 10, backgroundColor: '#444' }}
        />
        <PrimaryButton
          label={S.resetParams}
          onPress={() => dispatch({ type: 'SET_FUSION_PARAMS', payload: defaultFusionParams() })}
          style={{ marginTop: 10, backgroundColor: '#333' }}
        />
      </ScrollView>
      <ProgressOverlay
        visible={
          focused &&
          (running ||
            saveBusy ||
            diagCopyBusy ||
            diagScreenshotBusy ||
            diagFiveBusy ||
            compareRunning ||
            legacyCompareRunning ||
            sharpFarFuseCompareRunning ||
            captureDataCollectRunning)
        }
        message={
          captureDataCollectProgress
            ? captureDataCollectProgress
            : sharpFarFuseCompareProgress
            ? sharpFarFuseCompareProgress
            : legacyCompareProgress
            ? legacyCompareProgress
            : compareProgress
              ? compareProgress
              : diagFiveBusy && diagFiveProgress
                ? `${DIAG_FULL_SCREENSHOT_LABEL} ${diagFiveProgress}`
                : diagFiveBusy
                  ? `${DIAG_FULL_SCREENSHOT_LABEL} 準備中…`
                  : diagScreenshotBusy
                    ? '状態つきスクショ保存中…'
                    : diagCopyBusy
                      ? '診断を収集中…'
                      : saveBusy
                        ? '保存中…'
                        : stage === '読込'
                          ? '画像を読込中…（大きい写真は数十秒かかります）'
                          : stage || '合成中…'
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { padding: 16, paddingBottom: 40 },
  versionTag: {
    color: '#8ab4ff',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  compareBtnRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  compareBtn: { flex: 1, paddingVertical: 10 },
  preview: { width: '100%', height: 280, backgroundColor: '#000', borderRadius: 8 },
  previewFill: { width: '100%', height: '100%' },
  previewEmpty: { justifyContent: 'center', alignItems: 'center' },
  timings: { marginVertical: 12, padding: 8, backgroundColor: '#1a1a1a', borderRadius: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 6,
  },
  switchLabel: { color: '#ccc' },
  diagExperimentHeader: {
    marginTop: 4,
    marginBottom: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#252530',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#444',
  },
  diagExperimentHeaderText: { color: '#b8c0d8', fontSize: 13, fontWeight: '600' },
  tabRow: { marginBottom: 8, maxHeight: 40 },
  tab: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginRight: 6,
    backgroundColor: '#222',
    borderRadius: 6,
  },
  tabActive: { backgroundColor: '#2a4a8a' },
  tabDev: { borderWidth: 1, borderColor: '#3a5a9a' },
  tabText: { color: '#ddd', fontSize: 12 },
  overrideKindRow: { flexDirection: 'row', marginTop: 8, marginBottom: 4 },
  overrideKindBtn: {
    flex: 1,
    paddingVertical: 8,
    marginRight: 6,
    backgroundColor: '#222',
    borderRadius: 6,
    alignItems: 'center',
  },
  overrideKindBtnActive: { backgroundColor: '#2a4a8a' },
  hintDev: { color: '#7a9acc', fontSize: 11, marginBottom: 6 },
  hintProbe: { color: '#8a8a8a', fontSize: 11, marginTop: 6, marginBottom: 4 },
  pointSample: {
    color: '#c8e6ff',
    fontSize: 11,
    lineHeight: 16,
    fontFamily: 'monospace',
    backgroundColor: '#1a1a1a',
    padding: 8,
    borderRadius: 6,
    marginBottom: 8,
  },
  notice: { color: '#7ee787', marginTop: 8 },
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  msg: { color: '#888', textAlign: 'center' },
});