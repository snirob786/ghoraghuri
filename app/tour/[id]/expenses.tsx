import { StyleSheet, Text, View } from 'react-native';
import { colors, text } from '../../../src/theme/tokens';

// Placeholder: replaced by a later task.
export default function Expenses() {
  return (
    <View style={styles.screen}>
      <Text style={text.title}>Expenses</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, paddingTop: 48, backgroundColor: colors.sand },
});
