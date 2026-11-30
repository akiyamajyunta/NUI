import { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { formatMaskPostBreakdownLine } from '@/fusion/maskPostTimingFormat';
import {
  formatLegacySubjectBlendPct,
  type MaskLegacyCompareCell,
} from '@/fusion/runMaskLegacyCompare';

const fill = { position: 'absolute' as const, left: 0, right: 0, top: 0, bottom: 0 };

type Props = {
  cells: MaskLegacyCompareCell[];
};

export function MaskLegacyCompareGrid(props: Props) {
  const { width: winW } = useWindowDimensions();
  const cellW = (winW - 32 - 8) / 2;
  const [fullscreen, setFullscreen] = useState<MaskLegacyCompareCell | null>(null);

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>
        {props.cells.map((cell) => {
          const uri = cell.result.imageUri;
          return (
            <Pressable
              key={cell.preset.id}
              style={[styles.cell, { width: cellW, height: cellW * 1.18 }]}
              onPress={() => setFullscreen(cell)}
            >
              <Image source={{ uri }} style={fill} resizeMode="cover" />
              <View style={styles.overlay}>
                <Text style={styles.overlayTitle}>{cell.preset.label}</Text>
                <Text style={styles.overlayMeta}>
                  {Math.round(cell.result.timings.totalMs)}ms / 被写体混合{' '}
                  {formatLegacySubjectBlendPct(cell.subjectBlendPct)}
                </Text>
                <Text style={styles.overlayBreakdown}>
                  {formatMaskPostBreakdownLine(cell.result.timings)}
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
                source={{ uri: fullscreen.result.imageUri }}
                style={styles.modalImage}
                resizeMode="contain"
              />
              <Text style={styles.modalCaption}>
                {fullscreen.preset.label} / {Math.round(fullscreen.result.timings.totalMs)}ms / 被写体混合{' '}
                {formatLegacySubjectBlendPct(fullscreen.subjectBlendPct)}
                {'\n'}
                {formatMaskPostBreakdownLine(fullscreen.result.timings)}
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  cell: {
    backgroundColor: '#111',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#333',
  },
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
  overlayBreakdown: { color: '#9ab', fontSize: 9, marginTop: 2, fontFamily: 'monospace' },
  modal: { flex: 1, backgroundColor: '#000', paddingTop: 48, paddingHorizontal: 8 },
  modalClose: { alignSelf: 'flex-end', padding: 12 },
  modalCloseText: { color: '#7ab8ff', fontSize: 16 },
  modalImage: { flex: 1, width: '100%' },
  modalCaption: { color: '#ccc', textAlign: 'center', padding: 12, fontSize: 12 },
});