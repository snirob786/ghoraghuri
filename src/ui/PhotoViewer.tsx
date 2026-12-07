import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { colors, fontFamily, fontSize, minTap, space } from '../theme/tokens';
import { Icon } from './Icon';

/** Photos full screen, swipe sideways between them. `start` is the index to open on; null means closed. */
export function PhotoViewer({ uris, start, onClose }: { uris: string[]; start: number | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<string>>(null);
  const [at, setAt] = useState(start ?? 0);
  useEffect(() => { if (start !== null) setAt(start); }, [start]);
  if (start === null || uris.length === 0) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <FlatList
          ref={list}
          data={uris}
          keyExtractor={(u) => u}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(start, uris.length - 1)}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item, index }) => (
            <Image accessibilityLabel={`Photo ${index + 1} of ${uris.length}`} source={{ uri: item }} resizeMode="contain" style={{ width, height: '100%' }} />
          )}
        />
        <View style={[styles.bar, { top: insets.top + space.sm }]} pointerEvents="box-none">
          <Text accessibilityLiveRegion="polite" style={styles.count}>{`${at + 1} of ${uris.length}`}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={styles.close}>
            <Icon icon={X} size={24} color={colors.surface} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.forest },
  bar: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { fontFamily: fontFamily.semibold, fontSize: fontSize.callout, color: colors.onTeal },
  close: { width: minTap, height: minTap, borderRadius: minTap / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tealDeep },
});
