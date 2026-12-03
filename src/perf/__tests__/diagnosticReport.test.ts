import {
  buildPassthroughSharpnessReport,
  formatDiagnosticReportClipboard,
  formatDiagnosticReportShort,
  sharpnessRatioPct,
  type DiagnosticReportData,
} from '@/perf/diagnosticReport';
import { DEFAULT_FUSION_PARAMS, PREVIEW_FUSION_LONG_SIDE } from '@/config/constants';
import { fusionPixelSize } from '@/imaging/fusionOutputSize';

describe('sharpnessRatioPct', () => {
  it('参照に対する百分率', () => {
    expect(sharpnessRatioPct(50, 100)).toBe(50);
    expect(sharpnessRatioPct(100, 100)).toBe(100);
    expect(sharpnessRatioPct(0, 0)).toBe(100);
  });
});

describe('buildPassthroughSharpnessReport', () => {
  it('パススルーが元と同等なら約100%', () => {
    const table = {
      atSubjectPoint: { near: 0.02, far: 0.01, fused: 0.015 },
      atBackgroundPoint: { near: 0.01, far: 0.03, fused: 0.012 },
    };
    const pt = {
      atSubjectPoint: { near: 0.02, far: 0.01, fused: 0.02 },
      atBackgroundPoint: { near: 0.01, far: 0.03, fused: 0.01 },
    };
    const r = buildPassthroughSharpnessReport(table, pt, pt);
    expect(r.forceNear.subjectVsNearOrigPct).toBeCloseTo(100);
    expect(r.forceNear.backgroundVsNearOrigPct).toBeCloseTo(100);
  });
});

describe('formatDiagnosticReportClipboard', () => {
  it('日本語セクションとJSONを含むがURIを含まない', () => {
    const data: DiagnosticReportData = {
      generatedAtIso: '2026-01-01T00:00:00.000Z',
      sourceFrom: 'capture',
      strategyId: 'S1',
      captureMs: 900,
      focusVerify: 'OK',
      captureSize: { width: 1920, height: 1440 },
      outputPreview: fusionPixelSize(1440, 1920, PREVIEW_FUSION_LONG_SIDE),
      outputFull: fusionPixelSize(1440, 1920),
      captureSegments: {
        focusA: { executed: true, ms: 120 },
        photoA: 80,
        focusB: { executed: true, ms: 150 },
        photoB: 90,
        delay: 200,
      },
      closedLoop: { enabled: false, farRetried: false, nearRetried: false },
      pointLayout: null,
      previewLongSide: 1024,
      workLongSide: 1024,
      align: {
        dx: 1,
        dy: -2,
        estimatedDx: 4,
        estimatedDy: -8,
        offsetApplied: true,
        confidence: 0.9,
        warning: false,
      },
      focusABeforeShot: null,
      holdBackgroundFocus: null,
      quality: {
        atSubjectPoint: { near: 0.1, far: 0.05, fused: 0.08 },
        atBackgroundPoint: { near: 0.04, far: 0.12, fused: 0.1 },
      },
      mask: {
        below01: 0.2,
        mid: 0.3,
        above09: 0.5,
        sampleCount: 100,
        midAtSubject: 0.4,
        midAtBackground: 0.1,
      },
      maskInputs: {
        sNear: { min: 0.001, median: 0.02, max: 0.4 },
        sFar: { min: 0.002, median: 0.03, max: 0.5 },
        d: { min: -0.95, median: -0.1, max: 0.9 },
        lowTextureRatio: 0.25,
        sampleCount: 1000,
      },
      fusionParams: DEFAULT_FUSION_PARAMS,
      passthrough: null,
      alignScaleProbe: null,
      scaleCorrection: {
        mode: 'estimate',
        estimatedScale: 1.018,
        appliedScale: 1.018,
        nccBefore: 0.88,
        nccAtEstimate: 0.91,
        nccAfter: 0.91,
        fellBack: false,
        minGain: 0.001,
        analysisLongSide: 160,
        coarseLongSide: 80,
        ms: 40,
        coarseMs: 12,
        fineMs: 28,
        coarseTopNcc: [
          { scale: 1.02, ncc: 0.91 },
          { scale: 1.015, ncc: 0.905 },
          { scale: 1.025, ncc: 0.9 },
          { scale: 1.01, ncc: 0.89 },
          { scale: 1.03, ncc: 0.885 },
        ],
        peakSharpness: 0.008,
        peakSharpnessMin: 0.005,
        scaleSource: 'coarse',
        fineSkipped: false,
        coarseBestScale: 1.018,
        coarseBestNcc: 0.91,
        fineBestScale: 1.019,
        fineBestNcc: 0.912,
        adoptMin: 1.0,
        adoptMax: 1.08,
        fineAdoptMinNcc: 0.001,
      },
      postScaleTranslation: {
        analysisLongSide: 160,
        coarseLongSide: 80,
        translationRangePx: 3,
        translationStepPx: 1,
        fineRadiusPx: 1,
        appliedScale: 1.018,
        coarseDx: 1,
        coarseDy: -1,
        coarseMs: 8,
        bestDx: 1.25,
        bestDy: -2,
        fineMs: 10,
        dxOutput: 8,
        dyOutput: -12.8,
        outputWidth: 1024,
        outputHeight: 768,
        nccAtScaleZeroShift: 0.9,
        bestNcc: 0.905,
        nccGain: 0.005,
        ms: 18,
        minGain: 0.003,
        applied: true,
        appliedDx: 8,
        appliedDy: -12.8,
        nccBefore: 0.9,
        nccAfter: 0.905,
      },
      loadDetail: {
        near: {
          readMs: 400,
          decodeMs: 900,
          orientationMs: 0,
          gpuMs: 20,
          orientationIncludedInDecode: true,
          fileSizeBytes: 2_500_000,
          readApi: 'Skia.Data.fromURI',
          bufferNote: 'Skia encoded 全量読込（アプリ側バッファサイズ未指定）',
          repeatReadMs: 45,
        },
        far: {
          readMs: 380,
          decodeMs: 850,
          orientationMs: 0,
          gpuMs: 18,
          orientationIncludedInDecode: true,
          fileSizeBytes: 2_400_000,
          readApi: 'Skia.Data.fromURI',
          bufferNote: 'Skia encoded 全量読込（アプリ側バッファサイズ未指定）',
          repeatReadMs: null,
        },
        memoryBeforeBytes: null,
        memoryAfterBytes: 48 * 1024 * 1024,
        msSincePreviousCapture: 1200,
        msFromCaptureToLoadStart: 1200,
        nearPreload: {
          enabled: true,
          used: true,
          totalMs: 350,
          completedBeforeFuse: true,
          estimatedLoadSavedMs: 400,
          msFromCaptureToPreloadStart: 50,
          msFromCaptureToPreloadComplete: 400,
          lastClearReason: 'none',
          consumeState: 'consumed',
          consumeHadEntry: true,
          consumeEntryUri: '(near-uri)',
          consumeRequestedUri: '(near-uri)',
          loadError: null,
          unusedReason: null,
          discardSite: null,
          startCount: 1,
        },
      },
      captureOrder: 'far_then_near',
    };
    const out = formatDiagnosticReportClipboard(data);
    expect(out).toContain('S_near: 最小 0.0010 / 中央値 0.0200 / 最大 0.4000');
    expect(out).toContain('S_far : 最小 0.0020 / 中央値 0.0300 / 最大 0.5000');
    expect(out).toContain('d = (sN-sF)/(sN+sF+eps): 最小 -0.950 / 中央値 -0.100 / 最大 0.900');
    expect(out).toContain('"maskInputs"');
    expect(out).toContain('撮影シーケンス');
    expect(out).toContain('保存時フル解像度合成: 1440×1920px');
    expect(out).toContain('表示中合成JPEG: 768×1024px');
    expect(out).toContain('診断レポート');
    expect(out).toContain('画質比較');
    expect(out).toContain('混合 被写体周辺: 40.0%');
    expect(out).toContain('混合 背景周辺: 10.0%');
    expect(out).toContain('拡大率補正');
    expect(out).toContain('補正前NCC=0.8800');
    expect(out).toContain('適用scaleのNCC=0.9100');
    expect(out).toContain('出所=粗探索の最良値');
    expect(out).toContain('粗最良 scale=1.018');
    expect(out).toContain('粗探索NCC上位');
    expect(out).toContain('ピークの鋭さ=0.0080');
    expect(out).toContain('拡大率適用後の平行移動');
    expect(out).toContain('改善量=+0.0050');
    expect(out).toContain('出力 1024×768px 換算 dx=8.00 dy=-12.80');
    expect(out).toContain('適用前NCC=0.9000');
    expect(out).toContain('適用後NCC=0.9050');
    expect(out).toContain('適用した移動量 dx=8.00 dy=-12.80');
    expect(out).toContain('読み込み内訳');
    expect(out).toContain('NEAR ファイル 400');
    expect(out).toContain('撮影完了→読込開始: 1200 ms');
    expect(out).toContain('NEAR 2回目ファイル読込');
    expect(out).toContain('事前読込の効果');
    expect(out).toContain('プリロード開始（撮影完了から）');
    expect(out).toContain('consume状態');
    expect(out).toContain('メモリ 前 取得不可');
    expect(out).toContain('撮影順: 背景→ぬい');
    expect(out).toContain('--- JSON ---');
    expect(out).not.toMatch(/file:\/\//);
    expect(out).not.toMatch(/VisionCamera/);
  });
});

describe('formatDiagnosticReportShort', () => {
  it('15行以内・JSONなし・主要項目を含む', () => {
    const data = {
      generatedAtIso: '2026-01-01T00:00:00.000Z',
      sourceFrom: 'capture' as const,
      captureMs: 900,
      focusVerify: 'OK' as const,
      captureOrder: 'far_then_near' as const,
      captureSegments: {
        focusA: { executed: true, ms: 120 },
        photoA: 80,
        focusB: { executed: true, ms: 150 },
        photoB: 90,
        delay: 200,
      },
      scaleCorrection: {
        mode: 'estimate' as const,
        appliedScale: 1.018,
        nccBefore: 0.88,
        nccAfter: 0.91,
      },
      postScaleTranslation: {
        applied: true,
        appliedDx: 8,
        appliedDy: -12.8,
        nccGain: 0.005,
      },
      quality: {
        atSubjectPoint: { near: 0.1, far: 0.05, fused: 0.08 },
        atBackgroundPoint: { near: 0.04, far: 0.12, fused: 0.1 },
      },
      mask: {
        below01: 0.2,
        mid: 0.3,
        above09: 0.5,
        sampleCount: 100,
        midAtSubject: 0.4,
        midAtBackground: 0.1,
      },
      timings: {
        totalMs: 3000,
        loadMs: 1200,
        alignMs: 0,
        sharpnessMs: 0,
        blendMs: 0,
        encodeMs: 0,
        maskLowTextureFillMs: 40,
        maskHoleFillMs: 3200,
        maskMorphCloseMs: 2800,
        maskOverrideMs: 0,
        maskSilhouetteMs: 0,
      },
      maskOverride: {
        ms: 42,
        overrideRatio: 0.12,
        floodCount: 800,
        colorFixCount: 200,
        floodRejectPct: {
          flooded: 0.2,
          already: 0,
          distance: 0.05,
          color: 0.1,
          farSharp: 0.15,
          nearSharp: 0.08,
          unreachable: 0.02,
        },
      },
      loadDetail: {
        nearPreload: { enabled: true, used: true },
      },
      fusionParams: DEFAULT_FUSION_PARAMS,
      maskPostProcess: {
        stage: 'C' as const,
        holeFillEnabled: false,
        morphCloseEnabled: false,
        nearFallbackEnabled: true,
      },
    } as unknown as DiagnosticReportData;
    const out = formatDiagnosticReportShort(data);
    expect(out.split('\n').length).toBeLessThanOrEqual(21);
    expect(out).not.toContain('--- JSON ---');
    expect(out).toContain('撮影 900ms');
    expect(out).toContain('マスク混合');
    expect(out).toContain('プリロード 利用');
    expect(out).toContain('マスク後処理');
    expect(out).toContain('穴埋め 3200ms');
    expect(out).toContain('FAR鮮鋭度合わせ後 OFF');
    expect(out).toContain('マスク後処理段階 C');
    expect(out).toContain('穴埋めOFF');
    expect(out).toContain('連結上書き 42ms');
    expect(out).toContain('洪水拒否');
    expect(out).toContain('closing 2800ms(OFF)');
  });
});