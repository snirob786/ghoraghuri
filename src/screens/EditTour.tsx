import { useLocalSearchParams, useRouter } from '../navigation/router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DiscardPrompt, useLeaveGuard } from '../features/forms/leaveGuard';
import { todayIso } from '../features/expenses/dates';
import { formatDate, formatTime } from '../ui/formatDate';
import { useTourService } from '../providers/providers';
import { useSnackbar } from '../providers/snackbar';
import { ValidationError } from '../services/tourService';
import { colors, fontFamily, fontSize, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { DateField } from '../ui/DateField';
import { FieldMessage } from '../ui/FieldMessage';
import { ScreenHeader } from '../ui/ScreenHeader';
import { TimeField } from '../ui/TimeField';
import { NameField } from './NewTour';

const pad = (n: number) => String(n).padStart(2, '0');
/** An ISO timestamp as the phone's local day and "HH:MM", and back. */
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toIso = (day: string, time: string) => new Date(`${day}T${time}:00`).toISOString();

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function EditTour() {
  const router = useRouter();
  const service = useTourService();
  const snackbar = useSnackbar();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Read once: after a delete this screen still renders until it has left.
  const [loaded] = useState(() => {
    const tour = service.getTour(id);
    if (!tour) return null;
    const s = service.tourSummary(id);
    return {
      tour,
      losing: [
        plural(s.members.filter((m) => !m.removed).length, 'person', 'people'),
        plural(s.expenses.length + s.personalExpenses.length, 'expense', 'expenses'),
        plural(s.transfers.length, 'budget or payment entry', 'budget or payment entries'),
      ].join(', '),
    };
  });
  const [name, setName] = useState(loaded?.tour.name ?? '');
  const [startDate, setStartDate] = useState(loaded?.tour.startDate ?? '');
  const [endDate, setEndDate] = useState<string | null>(loaded?.tour.endDate ?? null);
  const [startTime, setStartTime] = useState<string | null>(loaded?.tour.startTime ?? null);
  const [departure] = useState(() => service.firstDeparture(id));
  const began = loaded?.tour.startedAt ? new Date(loaded.tour.startedAt) : null;
  const [beganDay, setBeganDay] = useState(began ? localDay(began) : '');
  const [beganTime, setBeganTime] = useState(began ? localTime(began) : '');
  const [openDate, setOpenDate] = useState<'start' | 'end' | 'began' | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const busy = useRef(false);
  const scroll = useRef<ScrollView>(null);

  const snapshot = JSON.stringify([name, startDate, endDate, startTime, beganDay, beganTime]);
  const [initialSnapshot] = useState(snapshot);
  const guard = useLeaveGuard(snapshot !== initialSnapshot);

  if (!loaded) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Edit tour" onBack={() => router.back()} />
        <Text style={styles.missing}>This tour no longer exists.</Text>
      </View>
    );
  }
  const { tour, losing } = loaded;

  function save() {
    if (busy.current) return;
    if (!name.trim()) {
      setNameError('Give the tour a name.');
      scroll.current?.scrollTo?.({ y: 0, animated: true });
      return;
    }
    busy.current = true;
    try {
      // Only a changed actual start is sent, so saving does not drop its seconds.
      const corrected = began && (beganDay !== localDay(began) || beganTime !== localTime(began));
      service.updateTour(id, { name, startDate, endDate, startTime, ...(corrected ? { startedAt: toIso(beganDay, beganTime) } : {}) });
      snackbar.show('Tour saved');
      guard.leave(() => router.back());
    } catch (e) {
      busy.current = false;
      console.error(e);
      setError(e instanceof ValidationError ? e.message : 'Could not save the tour. Nothing was changed. Please try again.');
    }
  }

  function remove() {
    if (busy.current) return;
    busy.current = true;
    try {
      service.deleteTour(id);
      snackbar.show(`Tour deleted · ${tour.name}`);
      guard.leave(() => router.replace('/'));
    } catch (e) {
      busy.current = false;
      console.error(e);
      setError('Could not delete the tour. Nothing was deleted. Please try again.');
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScreenHeader title="Edit tour" onBack={guard.back} />
      <ScrollView ref={scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <NameField
            label="Tour name"
            value={name}
            onChangeText={(v) => {
              setName(v);
              setNameError(null);
              setError(null);
            }}
            placeholder="e.g. Bandarban Tour"
            returnKeyType="done"
          />
          <FieldMessage message={nameError} />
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
          <Text style={styles.help}>
            {!startTime && departure
              ? `Using ${departure.title}: ${formatDate(departure.departsAt.slice(0, 10))}, ${formatTime(departure.departsAt.slice(11))}.`
              : 'Leave it empty to use the departure time of your bus or other transport.'}
          </Text>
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

        {began ? (
          <View style={styles.field}>
            <Text style={styles.label}>Actually started</Text>
            <DateField
              label="Actual start date"
              value={beganDay}
              onChange={(v) => v && setBeganDay(v)}
              max={todayIso()}
              open={openDate === 'began'}
              onOpenChange={(o) => setOpenDate(o ? 'began' : null)}
            />
            <TimeField label="Actual start time" value={beganTime} onChange={(v) => v && setBeganTime(v)} />
          </View>
        ) : null}

        <View style={styles.deleteArea}>
          {confirming ? (
            <View accessibilityLiveRegion="polite" style={styles.confirm} onLayout={() => scroll.current?.scrollToEnd?.({ animated: true })}>
              <Text accessibilityRole="header" style={styles.confirmTitle}>{`Delete ${tour.name}?`}</Text>
              <Text style={styles.confirmBody}>
                {`This permanently removes ${losing} and the activity log from this phone. It can't be undone. Back up first if you might need it again.`}
              </Text>
              <Button title="Back up first" variant="outline" onPress={() => router.push('/backup')} />
              <View style={styles.row}>
                <Button title="Cancel" variant="outline" accessibilityLabel="Cancel delete" style={styles.action} onPress={() => setConfirming(false)} />
                <Button title="Delete tour" variant="danger" accessibilityLabel="Confirm delete tour" style={styles.action} onPress={remove} />
              </View>
            </View>
          ) : (
            <Button title="Delete tour" variant="quiet" onPress={() => setConfirming(true)} />
          )}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {guard.asking ? <DiscardPrompt onKeep={guard.keepEditing} onDiscard={guard.discard} /> : null}
        <FieldMessage message={error} />
        {/* While confirming a delete there is one decision on screen, not two. */}
        {confirming ? null : <Button title="Save changes" variant="teal" onPress={save} />}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  missing: { ...text.body, padding: space.lg },
  content: { padding: space.lg, gap: space.md },
  field: { gap: space.xs },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  help: { ...text.small },
  deleteArea: { marginTop: space.xl },
  confirm: { backgroundColor: colors.owesTint, borderRadius: radius.button, padding: space.md, gap: space.md },
  confirmTitle: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.owes },
  confirmBody: { fontFamily: fontFamily.medium, fontSize: fontSize.callout, lineHeight: 20, color: colors.forest },
  row: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1, paddingHorizontal: space.sm },
  footer: { padding: space.lg, gap: space.sm, backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line },
});
