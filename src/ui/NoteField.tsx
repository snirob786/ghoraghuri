import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fontFamily, fontSize, minTap, radius, space } from '../theme/tokens';

export const NOTE_MAX = 2000;

/** An optional free-text note. Controlled; the form decides when it is saved. */
export function NoteField({ value, onChange, placeholder = 'Anything worth remembering' }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.field}>
      <View style={styles.head}>
        <Text style={styles.label}>Note</Text>
        <Text style={styles.optional}>Optional</Text>
      </View>
      <TextInput
        accessibilityLabel="Note"
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.grey}
        multiline
        maxLength={NOTE_MAX}
        textAlignVertical="top"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: space.sm },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  optional: { fontFamily: fontFamily.medium, fontSize: fontSize.label, color: colors.muted },
  input: {
    minHeight: minTap * 1.5,
    maxHeight: 180,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: space.md,
    fontFamily: fontFamily.medium,
    fontSize: fontSize.body,
    color: colors.forest,
  },
});
