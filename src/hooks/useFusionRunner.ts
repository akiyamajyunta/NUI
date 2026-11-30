import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from 'expo-router';
import { fuse, type FuseOptions } from '@/fusion/fuse';
import { loadImage } from '@/imaging/loadImage';
import { useAppState } from '@/state/AppState';
import { PREVIEW_FUSION_LONG_SIDE } from '@/config/constants';
import { DEFAULT_MASK_POST_PROCESS_STAGE } from '@/fusion/maskPostProcessStage';
import type { FusionParams, FusionResult } from '@/types';

export function useFusionRunner(
  nearUri: string | undefined,
  farUri: string | undefined,
  params: FusionParams,
  previewOnly: boolean,
  extra?: Pick<FuseOptions, 'referenceUriForPsnr' | 'maskPostProcess'>,
) {
  const { state, dispatch } = useAppState();
  const focused = useIsFocused();
  const [result, setResult] = useState<FusionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<string>('');
  const [running, setRunning] = useState(false);
  const runId = useRef(0);
  // `extra` は呼び出し側で毎レンダー新しいオブジェクトになるため、値だけを依存に使う
  const referenceUriForPsnr = extra?.referenceUriForPsnr;
  const maskPostProcess = extra?.maskPostProcess ?? DEFAULT_MASK_POST_PROCESS_STAGE;
  const manualMaskUri = state.manualMaskUri;
  const subjectPoint = state.fusionSource?.nearPoint;
  const imageOrientation = state.fusionSource?.nearOrientation;

  const run = useCallback(async () => {
    if (!nearUri || !farUri) return;
    const id = ++runId.current;
    setRunning(true);
    setError(null);
    setStage('');
    try {
      const outputLongSide = previewOnly ? PREVIEW_FUSION_LONG_SIDE : undefined;
      let manualMask;
      if (manualMaskUri) {
        manualMask = (await loadImage(manualMaskUri)).image;
      }
      const onStage = (s: string) => {
        if (id === runId.current) setStage(s);
      };
      const fr = await fuse(nearUri, farUri, params, onStage, outputLongSide, {
        saveDebug: true,
        referenceUriForPsnr,
        manualMask,
        subjectPoint,
        orientation: imageOrientation,
        preloadNearBeforeFusion: state.captureSettings.preloadNearBeforeFusion,
        maskPostProcess,
      });
      if (id === runId.current) {
        setResult(fr);
        dispatch({ type: 'SET_LAST_FUSION', payload: fr.timings });
      }
    } catch (e) {
      if (id === runId.current) {
        setError(e instanceof Error ? e.message : '合成エラー');
      }
    } finally {
      if (id === runId.current) setRunning(false);
    }
  }, [
    nearUri,
    farUri,
    params,
    previewOnly,
    referenceUriForPsnr,
    manualMaskUri,
    subjectPoint,
    imageOrientation,
    state.captureSettings.preloadNearBeforeFusion,
    maskPostProcess,
    dispatch,
  ]);

  useEffect(() => {
    // スタック下に残った結果画面が、再撮影後の fusionSource 更新でプリロードを先食いしない
    if (!focused) {
      runId.current += 1;
      setRunning(false);
      setStage('');
      return undefined;
    }
    const t = setTimeout(() => {
      void run();
    }, previewOnly ? 120 : 0);
    return () => {
      clearTimeout(t);
      runId.current += 1;
      setRunning(false);
    };
  }, [run, previewOnly, focused]);

  return { result, error, stage, running, rerun: run };
}

export async function probeImageUri(uri: string) {
  const loaded = await loadImage(uri);
  return { width: loaded.width, height: loaded.height };
}