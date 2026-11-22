import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { formatTaka } from '../../../../src/money/taka';
import { useTourService } from '../../../../src/providers/providers';
import { MAX_MEMBERS, MemberHasBalanceError, type TourSummary } from '../../../../src/services/tourService';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../../../../src/theme/tokens';
import { Button } from '../../../../src/ui/Button';
import { FieldMessage } from '../../../../src/ui/FieldMessage';
import { Money } from '../../../../src/ui/Money';
import { ScreenHeader } from '../../../../src/ui/ScreenHeader';

type Member = TourSummary['members'][number];

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export default function People() {
  const service = useTourService();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<TourSummary | null>(null);
  const [tourName, setTourName] = useState('');
  const [name, setName] = useState('');
  const [isPotHolder, setIsPotHolder] = useState(false);
  const [addError, setAddError] = useState('');
  const [removeError, setRemoveError] = useState<{ memberId: string; message: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      setSummary(service.tourSummary(id));
      setTourName(service.getTour(id)?.name ?? '');
      setRemoveError(null);
      setConfirmId(null);
    }, [service, id]),
  );

  if (!summary) return <View style={styles.screen} />;

  const active = summary.members.filter((m) => !m.removed);
  const removed = summary.members.filter((m) => m.removed);
  const atCap = active.length >= MAX_MEMBERS;

  function add() {
    try {
      service.addMember(id, name, isPotHolder);
      setName('');
      setIsPotHolder(false);
      setAddError('');
      setRemoveError(null);
      setConfirmId(null);
      setSummary(service.tourSummary(id));
    } catch (e) {
      setAddError(errorMessage(e));
    }
  }

  function setPot(member: Member, on: boolean) {
    try {
      service.setPotHolder(id, member.id, on);
      setRemoveError(null);
    } catch (e) {
      setRemoveError({ memberId: member.id, message: errorMessage(e) });
    }
    setSummary(service.tourSummary(id));
  }

  function remove(member: Member) {
    setConfirmId(null);
    try {
      service.removeMember(id, member.id);
      setRemoveError(null);
      setSummary(service.tourSummary(id));
    } catch (e) {
      const message =
        e instanceof MemberHasBalanceError
          ? `Settle up first: ${e.memberName} ${e.balance > 0 ? 'is still owed' : 'still owes'} ${formatTaka(Math.abs(e.balance))}.`
          : errorMessage(e);
      setRemoveError({ memberId: member.id, message });
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ScreenHeader eyebrow={tourName} title="People" />

      <View style={styles.form}>
        <Text style={styles.label}>Add person</Text>
        <TextInput
          accessibilityLabel="Name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setAddError('');
          }}
          onSubmitEditing={() => {
            if (!atCap) add();
          }}
          // Focus stays in the box so several people can be added in a row.
          submitBehavior="submit"
          returnKeyType="done"
          autoCapitalize="words"
          autoCorrect={false}
          placeholder="Name"
          placeholderTextColor={colors.grey}
          style={styles.input}
        />
        <FieldMessage message={addError} />
        <View style={styles.switchRow}>
          <View style={styles.main}>
            <Text style={text.body}>This person holds the pot</Text>
            <Text style={text.small}>Turn on if friends hand you cash up front to pay for things.</Text>
          </View>
          <Switch
            accessibilityLabel="Holds the pot"
            value={isPotHolder}
            onValueChange={setIsPotHolder}
            trackColor={{ true: colors.teal, false: colors.lightGrey }}
          />
        </View>
        {atCap ? <Text style={styles.error}>{`A tour can have up to ${MAX_MEMBERS} people.`}</Text> : null}
        <Button title="Add" onPress={add} disabled={atCap} />
      </View>

      <View style={styles.list}>
        {active.map((m) => (
          <View key={m.id} style={styles.item}>
            <View style={styles.row}>
              <View style={styles.avatar}>
                <Text style={styles.avatarLetter}>{m.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.main}>
                <Text style={text.body}>{m.name}</Text>
                {m.isOwner ? (
                  <View style={styles.tags}>
                    <Text style={styles.tag}>Owner</Text>
                  </View>
                ) : null}
              </View>
              <Money value={summary.balances[m.id] ?? 0} signed />
              {!m.isOwner && confirmId !== m.id ? (
                <Button
                  title="Remove"
                  variant="outline"
                  accessibilityLabel={`Remove ${m.name}`}
                  onPress={() => {
                    setRemoveError(null);
                    setConfirmId(m.id);
                  }}
                  style={styles.removeButton}
                />
              ) : null}
            </View>
            <View style={styles.potRow}>
              <Text style={text.small}>Holds the pot</Text>
              <Switch
                accessibilityLabel={`${m.name} holds the pot`}
                value={m.isPotHolder}
                onValueChange={(on) => setPot(m, on)}
                trackColor={{ true: colors.teal, false: colors.lightGrey }}
              />
            </View>
            {confirmId === m.id ? (
              <View accessibilityLiveRegion="polite" style={styles.confirm}>
                <Text style={[text.body, styles.confirmText]}>{`Remove ${m.name}?`}</Text>
                <Button
                  title="Cancel"
                  variant="outline"
                  accessibilityLabel={`Cancel remove ${m.name}`}
                  onPress={() => setConfirmId(null)}
                  style={styles.removeButton}
                />
                <Button
                  title="Yes, remove"
                  accessibilityLabel={`Confirm remove ${m.name}`}
                  onPress={() => remove(m)}
                  style={styles.removeButton}
                />
              </View>
            ) : null}
            <View accessibilityLiveRegion="polite">
              {removeError?.memberId === m.id ? (
                <Text accessibilityRole="alert" style={styles.rowError}>{removeError.message}</Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>

      {removed.length > 0 ? (
        <View style={styles.list}>
          <Text style={[styles.label, styles.sectionLabel]}>Removed</Text>
          {removed.map((m) => (
            <View key={m.id} style={styles.row}>
              <View style={[styles.avatar, styles.avatarRemoved]}>
                <Text style={styles.avatarLetter}>{m.name.charAt(0).toUpperCase()}</Text>
              </View>
              <Text style={[text.body, styles.removedName]}>{m.name}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, paddingTop: 0, paddingBottom: space.xl, gap: space.md },
  form: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.sm },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  sectionLabel: { paddingHorizontal: space.lg, paddingTop: space.md },
  input: {
    minHeight: minTap,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: colors.forest,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: minTap },
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
  list: { backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden' },
  item: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: 10 },
  main: { flex: 1, gap: space.xs },
  tags: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  tag: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
    color: colors.forest,
    backgroundColor: colors.warnTint,
    borderRadius: radius.chip,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  avatarRemoved: { backgroundColor: colors.muted },
  avatarLetter: { fontFamily: fontFamily.extrabold, fontSize: 15, color: colors.surface },
  removeButton: { minHeight: 44, paddingHorizontal: space.md },
  potRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: minTap,
    paddingLeft: 36 + space.sm + space.lg,
    paddingRight: space.lg,
  },
  rowError: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes, paddingHorizontal: space.lg, paddingBottom: 10 },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: 10 },
  confirmText: { flex: 1 },
  removedName: { color: colors.muted },
});
