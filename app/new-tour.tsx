import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { todayIso } from '../src/features/expenses/dates';
import { useTourService } from '../src/providers/providers';
import { colors, fontFamily, fontSize, inset, minTap, radius, space, text } from '../src/theme/tokens';
import { Button } from '../src/ui/Button';
import { DateField } from '../src/ui/DateField';

export default function NewTour() {
  const router = useRouter();
  const service = useTourService();
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<'start' | 'end' | null>(null);
  const [ownerHoldsPot, setOwnerHoldsPot] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const canSave = name.trim() !== '' && ownerName.trim() !== '';

  function save() {
    if (busy.current) return;
    busy.current = true;
    try {
      const tour = service.startTour(name, ownerName, startDate, endDate ?? undefined, ownerHoldsPot);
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
      <View style={styles.field}>
        <Text style={styles.label}>Start date</Text>
        <DateField
          label="Start date"
          value={startDate}
          onChange={(v) => v && setStartDate(v)}
          max={endDate ?? undefined}
          open={openDate === 'start'}
          onOpenChange={(o) => setOpenDate(o ? 'start' : null)}
        />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>End date (optional)</Text>
        <DateField
          label="End date"
          value={endDate}
          onChange={setEndDate}
          min={startDate}
          optional
          emptyText="No end date"
          open={openDate === 'end'}
          onOpenChange={(o) => setOpenDate(o ? 'end' : null)}
        />
      </View>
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
