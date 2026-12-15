import { useFocusEffect, useLocalSearchParams, useRouter } from '../navigation/router';
import { useCallback, useState } from 'react';
import { ChevronRight, HandCoins, Receipt } from 'lucide-react-native';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { asciiDigits, formatTaka, parseTaka, plainTaka } from '../money/taka';
import { useTourService } from '../providers/providers';
import { balanceWords, personalMoneyText, summaryFigures } from '../summary/format';
import { MAX_MEMBERS, MemberHasBalanceError, type TourSummary } from '../services/tourService';
import { colors, fontFamily, fontSize, minTap, radius, space, tabular, text } from '../theme/tokens';
import { AddMenu, useAddButtonScroll } from '../ui/AddMenu';
import { Avatar } from '../ui/Avatar';
import { OwesBar } from '../ui/OwesBar';
import { Button } from '../ui/Button';
import { FieldMessage } from '../ui/FieldMessage';
import { NoteField } from '../ui/NoteField';
import { PhotoField } from '../ui/PhotoField';
import { Icon } from '../ui/Icon';
import { Money } from '../ui/Money';
import { ripple, withPressed } from '../ui/press';
import { ScreenHeader } from '../ui/ScreenHeader';

type Member = TourSummary['members'][number];

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

export default function People() {
  const router = useRouter();
  const fab = useAddButtonScroll();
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
  const [editNote, setEditNote] = useState('');
  const [editPhotos, setEditPhotos] = useState<string[]>([]);
  const [addMore, setAddMore] = useState(false);
  const [addNote, setAddNote] = useState('');
  const [addPhotos, setAddPhotos] = useState<string[]>([]);
  const [avatars, setAvatars] = useState<Record<string, string>>({});

  const loadAvatars = useCallback(() => {
    const first: Record<string, string> = {};
    for (const a of service.tourPhotos(id)) if (a.ownerType === 'member' && !(a.ownerId in first)) first[a.ownerId] = a.file;
    setAvatars(first);
  }, [service, id]);

  useFocusEffect(
    useCallback(() => {
      setSummary(service.tourSummary(id));
      setTourName(service.getTour(id)?.name ?? '');
      loadAvatars();
      setRemoveError(null);
      setConfirmId(null);
      setEditId(null);
    }, [service, id, loadAvatars]),
  );

  if (!summary) return <View style={styles.screen} />;

  const active = summary.members.filter((m) => !m.removed);
  const maxBalance = Math.max(0, ...active.map((m) => Math.abs(summary.balances[m.id] ?? 0)));
  const removed = summary.members.filter((m) => m.removed);
  const atCap = active.length >= MAX_MEMBERS;
  const figures = summaryFigures(summary);
  const byId = new Map(figures.people.map((p) => [p.id, p]));
  // The part of each person's paid that is an advance and the part that went into the treasure, when there is both.
  const paidParts = (memberId: string) => {
    const p = byId.get(memberId);
    if (!p || (p.advance === 0 && p.intoTreasure === 0)) return null;
    return [p.advance !== 0 && `Advance ${formatTaka(p.advance)}`, p.intoTreasure !== 0 && `Into treasure ${formatTaka(p.intoTreasure)}`].filter(Boolean).join(' · ');
  };
  const paidCost = (memberId: string) => {
    const p = byId.get(memberId);
    return `Paid ${formatTaka(p?.paid ?? 0)} · Cost ${formatTaka(p?.cost ?? 0)}`;
  };

  function add() {
    try {
      const added = service.addMember(id, name, isPotHolder, null, addNote);
      const photosKept = service.trySetPhotos(id, 'member', added.id, addPhotos);
      loadAvatars();
      setName('');
      setIsPotHolder(false);
      setAddNote('');
      setAddPhotos([]);
      setAddMore(false);
      setAddError(photosKept ? '' : `${added.name} was added, but the photos could not be saved. Edit them to add the photos again.`);
      setRemoveError(null);
      setConfirmId(null);
      setSummary(service.tourSummary(id));
    } catch (e) {
      setAddError(errorMessage(e));
    }
  }

  const openPerson = (member: Member) => router.push(`/tour/${id}/person?memberId=${member.id}`);

  function startEdit(member: Member) {
    setEditId(member.id);
    setEditName(member.name);
    setEditFund(member.personalFund > 0 ? plainTaka(member.personalFund) : '');
    setEditPot(member.isPotHolder);
    setEditNote(member.note ?? '');
    setEditPhotos(service.photos('member', member.id).map((p) => p.file));
    setEditError('');
    setConfirmId(null);
  }

  function saveEdit(member: Member) {
    // Blank or 0 clears the person's own money for this tour.
    const fund = /^[৳,\s0.]*$/.test(asciiDigits(editFund)) ? 0 : parseTaka(editFund);
    if (fund === null) return setEditError('Enter personal money as an amount, like 2000 or 99.50.');
    try {
      // The treasurer switch can be refused (the treasure depends on them), so it goes first and a refusal saves nothing.
      service.setPotHolder(id, member.id, editPot);
      service.renameMember(id, member.id, editName);
      service.setPersonalFund(id, member.id, fund);
      service.setMemberNote(id, member.id, editNote);
      const photosKept = service.trySetPhotos(id, 'member', member.id, editPhotos);
      loadAvatars();
      setEditId(null);
      setEditError(photosKept ? '' : 'Saved, but the photos could not be saved. Edit to try again.');
      setSummary(service.tourSummary(id));
    } catch (e) {
      setEditError(errorMessage(e));
    }
  }

  const settleFirst = (name: string, balance: number) =>
    `Settle up first: ${name} ${balance > 0 ? 'is still owed' : 'still owes'} ${formatTaka(Math.abs(balance))}.`;

  function remove(member: Member) {
    setConfirmId(null);
    try {
      service.removeMember(id, member.id);
      setRemoveError(null);
      setSummary(service.tourSummary(id));
    } catch (e) {
      const message =
        e instanceof MemberHasBalanceError
          ? settleFirst(e.memberName, e.balance)
          : errorMessage(e);
      setRemoveError({ memberId: member.id, message });
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <ScreenHeader eyebrow={tourName} title="People" />
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onScroll={fab.onScroll} scrollEventThrottle={32}>
      <View style={styles.summary} accessibilityLabel={`Tour summary: total cost ${formatTaka(figures.cost)}, money in ${formatTaka(figures.collected)}, treasure ${formatTaka(figures.cash)}`}>
        <Text style={styles.summaryTitle}>Tour summary</Text>
        <View style={styles.tiles}>
          <Tile label="Total cost" value={formatTaka(figures.cost)} />
          <Tile label="Money in" value={formatTaka(figures.collected)} />
          <Tile label={figures.cash < 0 ? 'Treasure short' : 'Treasure'} value={formatTaka(Math.abs(figures.cash))} />
        </View>
        {figures.each !== null || figures.due > 0 ? (
          <Text style={text.small}>
            {[figures.each !== null && `Cost per person ${formatTaka(figures.each)}`, figures.due > 0 && `Still to pay the sellers ${formatTaka(figures.due)}`].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>

      <View style={styles.list}>
        {active.map((m) => (
          <View key={m.id} style={styles.item}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${m.name} details`}
              accessibilityValue={{
                text: [
                  m.isOwner && 'Owner',
                  m.isPotHolder && 'Treasurer',
                  balanceWords(summary.balances[m.id] ?? 0, summary.settled),
                  paidCost(m.id),
                  paidParts(m.id),
                  personalMoneyText(summary.personal[m.id]),
                ].filter(Boolean).join(', '),
              }}
              // Leaving the tab clears the edit panel, so rows wait until the edit is saved or cancelled.
              disabled={editId !== null}
              onPress={() => openPerson(m)}
              android_ripple={ripple}
              style={withPressed(styles.row)}
            >
              <Avatar id={m.id} name={m.name} photo={avatars[m.id]} />
              <View style={styles.person}>
                {/* The amount shares the name's line so the tags and the bar below get the full width. */}
                <View style={styles.nameLine}>
                  <Text style={[styles.name, styles.grow]}>{m.isOwner ? 'You' : m.name}</Text>
                  <Money value={summary.balances[m.id] ?? 0} signed settled={summary.settled} />
                </View>
                {m.isOwner || m.isPotHolder ? (
                  <View style={styles.tags}>
                    {m.isOwner ? <Text style={text.small}>{m.name}</Text> : null}
                    {m.isPotHolder ? <Text style={[styles.tag, styles.tagTreasurer]}>Treasurer</Text> : null}
                  </View>
                ) : null}
                <OwesBar balance={summary.balances[m.id] ?? 0} max={maxBalance} />
              </View>
              <Icon icon={ChevronRight} color={colors.muted} />
            </Pressable>
            {editId !== m.id ? (
              <View style={styles.personalLine}>
                <Text style={styles.paidCost}>{paidCost(m.id)}</Text>
                {paidParts(m.id) ? <Text style={text.small}>{paidParts(m.id)}</Text> : null}
              </View>
            ) : null}
            {editId !== m.id && personalMoneyText(summary.personal[m.id]) ? (
              <Text style={[text.small, styles.personalLine]}>{personalMoneyText(summary.personal[m.id])}</Text>
            ) : null}
            {editId !== m.id && confirmId !== m.id ? (
              <View style={styles.actions}>
                <Button
                  title="Edit"
                  variant="quiet"
                  accessibilityLabel={`Edit ${m.name}`}
                  onPress={() => startEdit(m)}
                  style={styles.actionButton}
                />
                {!m.isOwner ? (
                  <Button
                    title="Remove"
                    variant="quiet"
                    accessibilityLabel={`Remove ${m.name}`}
                    onPress={() => {
                      // A removal with money still open would be refused, so say why now instead of asking to confirm.
                      const balance = summary.balances[m.id] ?? 0;
                      if (balance !== 0) {
                        setConfirmId(null);
                        setRemoveError({ memberId: m.id, message: settleFirst(m.name, balance) });
                        return;
                      }
                      setRemoveError(null);
                      setConfirmId(m.id);
                    }}
                    style={styles.actionButton}
                  />
                ) : null}
              </View>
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
                <NoteField value={editNote} onChange={setEditNote} placeholder="e.g. Rafi's cousin, vegetarian" />
                <PhotoField files={editPhotos} onChange={setEditPhotos} />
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
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel={`${m.name} details`}
              disabled={editId !== null}
              onPress={() => openPerson(m)}
              android_ripple={ripple}
              style={withPressed(styles.row)}
            >
              <Avatar id={m.id} name={m.name} muted />
              <Text style={[text.body, styles.removedName]}>{m.name}</Text>
              <Icon icon={ChevronRight} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.form}>
        <Text style={styles.label}>Add person</Text>
        <View style={styles.addRow}>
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
          style={[styles.input, styles.addInput]}
        />
        <Button title="Add" variant="teal" onPress={add} disabled={atCap} />
        </View>
        <FieldMessage message={addError} />
        {addMore ? (
          <>
            <NoteField value={addNote} onChange={setAddNote} placeholder="e.g. Rafi's cousin, vegetarian" />
            <PhotoField files={addPhotos} onChange={setAddPhotos} />
          </>
        ) : (
          <Button title="Add note or photo" variant="quiet" onPress={() => setAddMore(true)} />
        )}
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
      </View>

    </ScrollView>
    {/* Adding a person is the form at the top; the + button adds money and costs for the group. */}
    <AddMenu
      compact={fab.compact}
      hidden={fab.hidden}
      options={[
        {
          key: 'treasure', title: 'Add to treasure', icon: HandCoins,
          where: 'Cash someone hands the treasurer. Goes into the treasure and counts toward their share.',
          onPress: () => router.push(`/tour/${id}/money-in`),
        },
        {
          key: 'expense', title: 'Shared expense', icon: Receipt,
          where: 'A tour cost split between everyone. During the tour the treasurer pays it from the treasure.',
          onPress: () => router.push(`/tour/${id}/expense-form`),
        },
      ]}
    />
    </KeyboardAvoidingView>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { backgroundColor: colors.surface, padding: space.lg, gap: space.sm },
  summaryTitle: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  tiles: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, backgroundColor: colors.sand, borderRadius: radius.button, paddingHorizontal: space.sm, paddingVertical: 10, gap: 2 },
  tileLabel: { fontFamily: fontFamily.medium, fontSize: 12, color: colors.muted },
  tileValue: { fontFamily: fontFamily.extrabold, fontSize: 17, color: colors.forest, ...tabular },
  paidCost: { fontFamily: fontFamily.semibold, fontSize: 13, color: colors.forest, ...tabular },
  screen: { flex: 1, backgroundColor: colors.sand },
  // Room under the list so the + button never covers the last row.
  content: { paddingBottom: space.xl + 72, gap: space.md },
  form: { backgroundColor: colors.surface, padding: space.lg, gap: space.sm },
  addRow: { flexDirection: 'row', gap: space.sm },
  addInput: { flex: 1 },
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
  list: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line },
  person: { flex: 1, minWidth: 96, gap: space.xs },
  item: { borderBottomWidth: 1, borderBottomColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: 10 },
  main: { flex: 1, gap: space.xs },
  tags: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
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
  removeButton: { minHeight: minTap, paddingHorizontal: space.md },
  name: { fontFamily: fontFamily.bold, fontSize: 16, color: colors.forest },
  nameLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: space.sm },
  grow: { flexGrow: 1, flexShrink: 1 },
  tagTreasurer: { backgroundColor: colors.tealTint },
  actions: { flexDirection: 'row', gap: space.sm, paddingLeft: 40 + space.sm, paddingRight: space.lg },
  actionButton: { minHeight: minTap, paddingHorizontal: space.lg },
  rowError: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes, paddingHorizontal: space.lg, paddingBottom: 10 },
  personalLine: { paddingLeft: 40 + space.sm + space.lg, paddingRight: space.lg, paddingBottom: space.sm },
  edit: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  editButtons: { flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: 10 },
  confirmText: { flex: 1 },
  removedName: { flex: 1, color: colors.muted },
});
