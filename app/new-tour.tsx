import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useTourService } from '../src/providers/providers';
import { colors, fontFamily, fontSize, inset, minTap, radius, space, text } from '../src/theme/tokens';
import { Button } from '../src/ui/Button';

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function NewTour() {
  const router = useRouter();
  const service = useTourService();
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState('');
  const [ownerHoldsPot, setOwnerHoldsPot] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const canSave = name.trim() !== '' && ownerName.trim() !== '';

  function save() {
    if (busy.current) return;
    const start = startDate.trim();
    const end = endDate.trim();
    if (!isRealDate(start)) return setError('Start date must look like YYYY-MM-DD.');
    if (end && !isRealDate(end)) return setError('End date must look like YYYY-MM-DD, or be left empty.');
    if (end && end < start) return setError('End date cannot be before the start date.');
    busy.current = true;
    try {
      const tour = service.startTour(name, ownerName, start, end || undefined, ownerHoldsPot);
      router.replace(`/tour/${tour.id}`);
    } catch (e) {
      busy.current = false;
      setError(e instanceof Error ? e.message : 'Could not save the tour.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={text.title}>New tour</Text>
      <Field label="Tour name" value={name} onChangeText={setName} placeholder="e.g. Bandarban Tour" />
      <Field label="Your name" value={ownerName} onChangeText={setOwnerName} placeholder="e.g. Nirob" />
      <Field label="Start date" value={startDate} onChangeText={setStartDate} placeholder="YYYY-MM-DD" />
      <Field label="End date (optional)" value={endDate} onChangeText={setEndDate} placeholder="YYYY-MM-DD" />
      <View style={styles.switchRow}>
        <Text style={styles.switchText}>I hold the pot</Text>
        <Switch
          accessibilityLabel="I hold the pot"
          value={ownerHoldsPot}
          onValueChange={setOwnerHoldsPot}
          trackColor={{ true: colors.teal, false: colors.lightGrey }}
        />
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button title="Save" onPress={save} disabled={!canSave} />
      <Button title="Cancel" variant="outline" onPress={() => router.back()} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

type FieldProps = { label: string; value: string; onChangeText: (v: string) => void; placeholder: string };

function Field({ label, value, onChangeText, placeholder }: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingTop: inset.formTop, gap: space.md },
  field: { gap: space.xs },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  input: {
    minHeight: minTap,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    fontFamily: fontFamily.medium,
    fontSize: fontSize.body,
    color: colors.forest,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTap },
  switchText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.forest },
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
});
