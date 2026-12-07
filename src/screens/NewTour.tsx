import { useRouter } from '../navigation/router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRef, useState, type Ref } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View} from 'react-native';
import { todayIso } from '../features/expenses/dates';
import { useFieldScroll } from '../features/forms/useFieldScroll';
import { useTourService } from '../providers/providers';
import type { TourService } from '../services/tourService';
import { colors, fontFamily, fontSize, minTap, radius, space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { DateField } from '../ui/DateField';
import { FieldMessage } from '../ui/FieldMessage';
import { ScreenHeader } from '../ui/ScreenHeader';
import { TimeField } from '../ui/TimeField';

type Field = 'name' | 'owner';

/** The owner of the most recent tour, so a regular organiser does not retype their name. */
function lastOwnerName(service: TourService): string {
  const [latest] = service.listTours();
  if (!latest) return '';
  return service.tourSummary(latest.id).members.find((m) => m.isOwner)?.name ?? '';
}

export default function NewTour() {
  const router = useRouter();
  const service = useTourService();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState(() => lastOwnerName(service));
  const [startDate, setStartDate] = useState(todayIso);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [endDate, setEndDate] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<'start' | 'end' | null>(null);
  const [ownerHoldsPot, setOwnerHoldsPot] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Field | null>(null);
  const busy = useRef(false);
  const ownerRef = useRef<TextInput>(null);
  const fields = useFieldScroll<Field>();

  const problems: { field: Field; message: string }[] = [];
  if (name.trim() === '') problems.push({ field: 'name', message: 'Give the tour a name.' });
  if (ownerName.trim() === '') problems.push({ field: 'owner', message: 'Add your name.' });
  const messageFor = (field: Field) => (shown === field ? (problems.find((p) => p.field === field)?.message ?? null) : null);

  function save() {
    if (busy.current) return;
    const first = problems[0];
    if (first) {
      setShown(first.field);
      fields.scrollTo(first.field);
      return;
    }
    busy.current = true;
    try {
      const tour = service.startTour(name, ownerName, startDate, endDate ?? undefined, ownerHoldsPot, startTime);
      router.replace(`/tour/${tour.id}`);
    } catch (e) {
      busy.current = false;
      setError(e instanceof Error ? e.message : 'Could not save the tour.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScreenHeader title="New tour" onBack={() => router.back()} />
      <ScrollView
        ref={fields.scrollRef}
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.field} onLayout={fields.at('name')}>
          <NameField
            label="Tour name"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Bandarban Tour"
            autoFocus
            returnKeyType="next"
            onSubmitEditing={() => ownerRef.current?.focus()}
          />
          <FieldMessage message={messageFor('name')} />
        </View>
        <View style={styles.field} onLayout={fields.at('owner')}>
          <NameField
            label="Your name"
            value={ownerName}
            onChangeText={setOwnerName}
            placeholder="e.g. Nirob"
            inputRef={ownerRef}
            returnKeyType="done"
          />
          <FieldMessage message={messageFor('owner')} />
        </View>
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
          <Text style={styles.label}>Start time (optional)</Text>
          <TimeField label="Start time" value={startTime} onChange={setStartTime} optional />
          <Text style={styles.help}>Leave it empty to use the departure time of your bus or other transport.</Text>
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
          <View style={styles.switchLabel}>
            <Text style={styles.switchText}>I am the treasurer</Text>
            <Text style={styles.help}>The treasurer keeps the tour money: friends hand them cash and they pay for things.</Text>
          </View>
          <Switch
            accessibilityLabel="I am the treasurer"
            value={ownerHoldsPot}
            onValueChange={setOwnerHoldsPot}
            trackColor={{ true: colors.teal, false: colors.lightGrey }}
          />
        </View>
      </ScrollView>

      <View testID="form-footer" style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        <FieldMessage message={error} />
        <View style={styles.footerRow}>
          <Button title="Cancel" variant="outline" style={styles.footerButton} onPress={() => router.back()} />
          <Button title="Save" style={styles.footerButton} onPress={save} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

type NameFieldProps = {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  inputRef?: Ref<TextInput>;
  autoFocus?: boolean;
  returnKeyType: 'next' | 'done';
  onSubmitEditing?: () => void;
};

export function NameField({ label, inputRef, onSubmitEditing, ...rest }: NameFieldProps) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={inputRef}
        accessibilityLabel={label}
        autoCapitalize="words"
        autoCorrect={false}
        submitBehavior={onSubmitEditing ? 'submit' : 'blurAndSubmit'}
        onSubmitEditing={onSubmitEditing}
        placeholderTextColor={colors.grey}
        style={styles.input}
        {...rest}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, gap: space.md },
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
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: minTap },
  switchLabel: { flex: 1, gap: 2 },
  help: { fontFamily: fontFamily.medium, fontSize: fontSize.small, color: colors.muted },
  switchText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.forest },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
  footerRow: { flexDirection: 'row', gap: space.sm },
  footerButton: { flex: 1 },
});
