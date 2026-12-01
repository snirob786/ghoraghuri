import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fontFamily, fontSize, minTap, radius, space } from '../theme/tokens';

export const NOTE_MAX = 2000;

/** An optional free-text note. Controlled; the form decides when it is saved. */
export function NoteField({ value, onChange, label = 'Note (optional)', placeholder = 'Anything worth remembering' }: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  placeholder?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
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
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest, marginTop: space.sm },
  input: {
    minHeight: minTap * 1.6,
    maxHeight: 180,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: space.md,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: colors.forest,
  },
});
