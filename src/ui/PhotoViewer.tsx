import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';
import { colors, minTap, space } from '../theme/tokens';
import { Icon } from './Icon';

/** One photo, full screen. `uri` null means closed. */
export function PhotoViewer({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  if (!uri) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Image accessibilityLabel="Photo" source={{ uri }} resizeMode="contain" style={styles.image} />
        <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={styles.close}>
          <Icon icon={X} size={24} color={colors.surface} />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000EE', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  close: { position: 'absolute', top: space.xl * 2, right: space.lg, width: minTap, height: minTap, borderRadius: minTap / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000099' },
});
