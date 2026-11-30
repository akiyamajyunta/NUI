import { useCallback, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { buildMaskOverridePreviewUri } from '@/fusion/maskOverridePreview';
import {
  compareCellOverridePercent,
  type MaskOverrideCompareCell,
} from '@/fusion/runMaskOverrideCompare';
import { fusionParamsForComparePreset } from '@/config/maskOverrideComparePresets';
import type { FusionParams, NormalizedPoint } from '@/types';
import type { MaskPostProcessStage } from '@/fusion/maskPostProcessStage';
import { PrimaryButton } from '@/ui/PrimaryButton';

const fill = { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0 };

type Props = {
  cells: MaskOverrideCompareCell[];
  nearUri: string;
  farUri: string;
  baseParams: FusionParams;
  subjectPoint: NormalizedPoint;
  maskPostStage: MaskPostProcessStage;
};

export function MaskOverrideCompareGrid(props: Props) {
  const { width: winW } = useWindowDimensions();
  const cellW = (winW - 32 - 8) / 2;
  const [viewMode, setViewMode] = useState<'fusion' | 'override'>('fusion');
  const [overrideById, setOverrideById] = useState<Record<string, string>>({});
  const [overrideBusy, setOverrideBusy] = useState(false);
  const [fullscreen, setFullscreen] = useState<MaskOverrideCompareCell | null>(null);

  const ensureOverrideMaps = useCallback(async () => {
    const pending = props.cells.filter(
      (c) => c.preset.patch.maskConnectedOverride && !overrideById[c.preset.id],
    );
    if (pending.length === 0) return;
    setOverrideBusy(true);
    try {
      const entries = await Promise.all(
        pending.map(async (cell) => {
          const params = fusionParamsForComparePreset(props.baseParams, cell.preset);
          const uri = await buildMaskOverridePreviewUri(
            props.nearUri,
            props.farUri,
            params,
            props.subjectPoint,
            props.maskPostStage,
          );
          return [cell.preset.id, uri] as const;
        }),
      );
      setOverrideById((prev) => {
        const next = { ...prev };
        for (const [id, uri] of entries) next[id] = uri;
        return next;
      });
    } finally {
      setOverrideBusy(false);
    }
  }, [
    overrideById,
    props.baseParams,
    props.cells,
    props.farUri,
    props.maskPostStage,
    props.nearUri,
    props.subjectPoint,
  ]);

  const onToggleView = () => {
    const next = viewMode === 'fusion' ? 'override' : 'fusion';
    setViewMode(next);
    if (next === 'override') {
      void ensureOverrideMaps();
    }
  };

  const imageUri = (cell: MaskOverrideCompareCell): string | null => {
    if (viewMode === 'fusion') return cell.result.imageUri;
    if (!cell.preset.patch.maskConnectedOverride) return null;
    return overrideById[cell.preset.id] ?? null;
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.toggleRow}>
        <PrimaryButton
          label={viewMode === 'fusion' ? '表示: 合成' : '表示: 上書き領域'}
          onPress={onToggleView}
          style={[
            styles.toggleBtn,
            { backgroundColor: viewMode === 'override' ? '#3a5a7a' : '#333' },
          ]}
        />
        {overrideBusy ? <Text style={styles.busy}>上書き領域を生成中…</Text> : null}
      </View>
      <View style={styles.grid}>
        {props.cells.map((cell) => {
          const uri = imageUri(cell);
          return (
            <Pressable
              key={cell.preset.id}
              style={[styles.cell, { width: cellW, height: cellW * 1.15 }]}
              onPress={() => uri && setFullscreen(cell)}
            >
              {uri ? (
                <Image source={{ uri }} style={fill} resizeMode="cover" />
              ) : (
                <View style={styles.cellEmpty}>
                  <Text style={styles.cellEmptyText}>—</Text>
                </View>
              )}
              <View style={styles.overlay}>
                <Text style={styles.overlayTitle}>{cell.preset.label}</Text>
                <Text style={styles.overlayMeta}>
                  {Math.round(cell.result.timings.totalMs)}ms / 上書き {compareCellOverridePercent(cell)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Modal visible={fullscreen != null} animationType="fade" onRequestClose={() => setFullscreen(null)}>
        <View style={styles.modal}>
          <Pressable style={styles.modalClose} onPress={() => setFullscreen(null)}>
            <Text style={styles.modalCloseText}>閉じる</Text>
          </Pressable>
          {fullscreen ? (
            <>
              <Image
                source={{ uri: imageUri(fullscreen) ?? fullscreen.result.imageUri }}
                style={styles.modalImage}
                resizeMode="contain"
              />
              <Text style={styles.modalCaption}>
                {fullscreen.preset.label} / {Math.round(fullscreen.result.timings.totalMs)}ms /{' '}
                上書き {compareCellOverridePercent(fullscreen)}
              </Text>
            </>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 12 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  toggleBtn: { flex: 1, paddingVertical: 8 },
  busy: { color: '#aaa', fontSize: 11 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  cell: {
    backgroundColor: '#111',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#333',
  },
  cellEmpty: { ...fill, justifyContent: 'center', alignItems: 'center' },
  cellEmptyText: { color: '#666' },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.72)',
    padding: 6,
  },
  overlayTitle: { color: '#fff', fontSize: 11, fontWeight: '600' },
  overlayMeta: { color: '#ccc', fontSize: 10, marginTop: 2 },
  modal: { flex: 1, backgroundColor: '#000', paddingTop: 48, paddingHorizontal: 8 },
  modalClose: { alignSelf: 'flex-end', padding: 12 },
  modalCloseText: { color: '#7ab8ff', fontSize: 16 },
  modalImage: { flex: 1, width: '100%' },
  modalCaption: { color: '#ccc', textAlign: 'center', padding: 12, fontSize: 12 },
});