import { StyleSheet, Text, View } from 'react-native';
import { Logo } from '../src/ui/Logo';
import { colors, text } from '../src/theme/tokens';

export default function Home() {
  return (
    <View style={styles.wrap}>
      <Logo size={64} />
      <Text style={text.title}>Ghoraghuri</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.sand },
});
