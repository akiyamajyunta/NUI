import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

type Props = {
  visible: boolean;
  message: string;
};

/** Modal はヘッダー含む全画面を塞ぐため、画面内の絶対配置 View を使う */
export function ProgressOverlay({ visible, message }: Props) {
  if (!visible) return null;
  return (
    <View style={styles.backdrop} pointerEvents="auto">
      <View style={styles.box}>
        <ActivityIndicator color="#3d7eff" />
        <Text style={styles.text}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
    elevation: 100,
  },
  box: {
    padding: 24,
    backgroundColor: '#222',
    borderRadius: 12,
    alignItems: 'center',
    gap: 12,
    minWidth: 200,
  },
  text: { color: '#eee', textAlign: 'center' },
});
