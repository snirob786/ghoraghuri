import { useFocusEffect, useLocalSearchParams } from '../navigation/router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { asciiDigits, formatTaka, parseTaka, plainTaka } from '../money/taka';
import { useTourService } from '../providers/providers';
import { MAX_MEMBERS, MemberHasBalanceError, type TourSummary } from '../services/tourService';
import { colors, fontFamily, fontSize, minTap, radius, space, text } from '../theme/tokens';
import { Button } from '../ui/Button';
import { FieldMessage } from '../ui/FieldMessage';
import { Money } from '../ui/Money';
import { ScreenHeader } from '../ui/ScreenHeader';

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
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editFund, setEditFund] = useState('');
  const [editPot, setEditPot] = useState(false);
  const [editError, setEditError] = useState('');

  useFocusEffect(
    useCallback(() => {
      setSummary(service.tourSummary(id));
      setTourName(service.getTour(id)?.name ?? '');
      setRemoveError(null);
      setConfirmId(null);
      setEditId(null);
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

  function startEdit(member: Member) {
    setEditId(member.id);
    setEditName(member.name);
    setEditFund(member.personalFund > 0 ? plainTaka(member.personalFund) : '');
    setEditPot(member.isPotHolder);
    setEditError('');
    setConfirmId(null);
  }

  function saveEdit(member: Member) {
    // Blank or 0 clears the person's own money for this tour.
    const fund = /^[৳,\s0.]*$/.test(asciiDigits(editFund)) ? 0 : parseTaka(editFund);
    if (fund === null) return setEditError('Enter personal money as an amount, like 2000 or 99.50.');
    try {
      service.renameMember(id, member.id, editName);
      service.setPersonalFund(id, member.id, fund);
      service.setPotHolder(id, member.id, editPot);
      setEditId(null);
      setEditError('');
      setSummary(service.tourSummary(id));
    } catch (e) {
      setEditError(errorMessage(e));
    }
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
            <Text style={text.body}>This person is the treasurer</Text>
            <Text style={text.small}>The treasurer keeps the tour money: friends hand them cash and they pay for things.</Text>
          </View>
          <Switch
            accessibilityLabel="Treasurer"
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
                <Text style={styles.name}>{m.name}</Text>
                {m.isOwner || m.isPotHolder ? (
                  <View style={styles.tags}>
                    {m.isOwner ? <Text style={styles.tag}>Owner</Text> : null}
                    {m.isPotHolder ? <Text style={[styles.tag, styles.tagTreasurer]}>Treasurer</Text> : null}
                  </View>
                ) : null}
              </View>
              <Money value={summary.balances[m.id] ?? 0} signed />
            </View>
            {editId !== m.id && confirmId !== m.id ? (
              <View style={styles.actions}>
                <Button
                  title="Edit"
                  variant="outline"
                  accessibilityLabel={`Edit ${m.name}`}
                  onPress={() => startEdit(m)}
                  style={styles.actionButton}
                />
                {!m.isOwner ? (
                  <Button
                    title="Remove"
                    variant="outline"
                    accessibilityLabel={`Remove ${m.name}`}
                    onPress={() => {
                      setRemoveError(null);
                      setConfirmId(m.id);
                    }}
                    style={styles.actionButton}
                  />
                ) : null}
              </View>
            ) : null}
            {(summary.contributed[m.id] ?? 0) > 0 && editId !== m.id ? (
              <Text style={[text.small, styles.personalLine]}>{`Put into tour budget: ${formatTaka(summary.contributed[m.id])}`}</Text>
            ) : null}
            {summary.personal[m.id] && (summary.personal[m.id].fund > 0 || summary.personal[m.id].spent > 0) && editId !== m.id ? (
              <Text style={[text.small, styles.personalLine]}>
                {`Personal money: ${formatTaka(summary.personal[m.id].left)} left of ${formatTaka(summary.personal[m.id].fund)}`}
              </Text>
            ) : null}
            {editId === m.id ? (
              <View style={styles.edit}>
                <Text style={styles.label}>Name</Text>
                <TextInput
                  accessibilityLabel={`Name of ${m.name}`}
                  value={editName}
                  onChangeText={(v) => {
                    setEditName(v);
                    setEditError('');
                  }}
                  autoCapitalize="words"
                  autoCorrect={false}
                  style={styles.input}
                />
                <Text style={styles.label}>Personal money for this tour (optional)</Text>
                <Text style={text.small}>Money of their own, kept apart from the tour. Personal expenses are taken from it.</Text>
                <TextInput
                  accessibilityLabel={`Personal money of ${m.name}`}
                  value={editFund}
                  onChangeText={(v) => {
                    setEditFund(v);
                    setEditError('');
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={colors.grey}
                  style={styles.input}
                />
                <View style={styles.switchRow}>
                  <View style={styles.main}>
                    <Text style={text.body}>Treasurer</Text>
                    <Text style={text.small}>Keeps the tour money; friends hand them cash.</Text>
                  </View>
                  <Switch
                    accessibilityLabel={`${m.name} is the treasurer`}
                    value={editPot}
                    onValueChange={setEditPot}
                    trackColor={{ true: colors.teal, false: colors.lightGrey }}
                  />
                </View>
                <FieldMessage message={editError} />
                <View style={styles.editButtons}>
                  <Button title="Cancel" variant="outline" accessibilityLabel={`Cancel editing ${m.name}`} onPress={() => setEditId(null)} style={styles.removeButton} />
                  <Button title="Save" accessibilityLabel={`Save ${m.name}`} onPress={() => saveEdit(m)} style={styles.removeButton} />
                </View>
              </View>
            ) : null}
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
  name: { fontFamily: fontFamily.bold, fontSize: 16, color: colors.forest },
  tagTreasurer: { backgroundColor: colors.tealTint },
  actions: { flexDirection: 'row', gap: space.sm, paddingLeft: 36 + space.sm + space.lg, paddingRight: space.lg, paddingBottom: space.md },
  actionButton: { minHeight: 44, paddingHorizontal: space.lg },
  potRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: minTap,
    paddingLeft: 36 + space.sm + space.lg,
    paddingRight: space.lg,
  },
  rowError: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes, paddingHorizontal: space.lg, paddingBottom: 10 },
  personalLine: { paddingLeft: 36 + space.sm + space.lg, paddingRight: space.lg, paddingBottom: space.sm },
  edit: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  editButtons: { flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: 10 },
  confirmText: { flex: 1 },
  removedName: { color: colors.muted },
});
