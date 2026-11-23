import { Calendar, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  addMonths,
  clampIso,
  isRealDate,
  isWithin,
  monthGrid,
  monthName,
  shortDate,
  spokenDate,
  todayIso,
  yesterdayOf,
} from '../features/expenses/dates';
import { colors, fontFamily, fontSize, minTap, radius, space } from '../theme/tokens';
import { Chip } from './Chip';
import { Icon } from './Icon';
import { ripple } from './press';

export type DateFieldProps = {
  label: string;
  value: string | null;
  onChange: (iso: string | null) => void;
  min?: string;
  max?: string;
  optional?: boolean;
  emptyText?: string;
  shortcuts?: Array<'today' | 'yesterday'>;
  weekStartsOn?: 0 | 6;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  testID?: string;
};

const WEEKDAY_HEADS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const yearOf = (iso: string) => Number(iso.slice(0, 4));
const monthOf = (iso: string) => Number(iso.slice(5, 7)) - 1;
const firstOf = (y: number, m0: number) => `${String(y).padStart(4, '0')}-${String(m0 + 1).padStart(2, '0')}-01`;
const lastOf = (y: number, m0: number) => {
  const d = new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** Does any day of this month fall inside [min, max]? */
const monthInRange = (y: number, m0: number, min?: string, max?: string) =>
  (!min || lastOf(y, m0) >= min) && (!max || firstOf(y, m0) <= max);

/**
 * Inline-expanding calendar date picker (JS only). Picking a day sets the value and collapses.
 * Pass `open`/`onOpenChange` to keep one field open at a time on a screen.
 */
export function DateField({
  label,
  value: storedValue,
  onChange,
  min: storedMin,
  max: storedMax,
  optional = false,
  emptyText = 'No date',
  shortcuts,
  weekStartsOn = 0,
  open,
  onOpenChange,
  testID,
}: DateFieldProps) {
  // A date an older build restored unchecked shows as no date, so it can still be corrected.
  const value = storedValue && isRealDate(storedValue) ? storedValue : null;
  const min = storedMin && isRealDate(storedMin) ? storedMin : undefined;
  const max = storedMax && isRealDate(storedMax) ? storedMax : undefined;
  const [innerOpen, setInnerOpen] = useState(false);
  const isOpen = open ?? innerOpen;
  const setOpen = (o: boolean) => {
    if (open === undefined) setInnerOpen(o);
    onOpenChange?.(o);
  };

  const startMonth = () => clampIso(value ?? todayIso(), min, max);
  const [view, setView] = useState(() => ({ y: yearOf(startMonth()), m: monthOf(startMonth()) }));
  const [mode, setMode] = useState<'days' | 'months'>('days');

  // Each time the field opens, show the value's month (or today's), inside the allowed range.
  useEffect(() => {
    if (!isOpen) return;
    const s = startMonth();
    setView({ y: yearOf(s), m: monthOf(s) });
    setMode('days');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const today = todayIso();
  const pick = (iso: string | null) => {
    onChange(iso);
    setOpen(false);
  };

  const shiftMonth = (n: number) => {
    const next = addMonths(firstOf(view.y, view.m), n);
    setView({ y: yearOf(next), m: monthOf(next) });
  };
  const canShift = (n: number) => {
    const next = addMonths(firstOf(view.y, view.m), n);
    return monthInRange(yearOf(next), monthOf(next), min, max);
  };

  const dayText = value ? `${shortDate(value)}${value === today ? ' · Today' : ''}` : emptyText;
  const spoken = value ? spokenDate(value) : emptyText;

  const shortcutDates = { today, yesterday: yesterdayOf(today) } as const;

  return (
    <View testID={testID} style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${spoken}`}
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setOpen(!isOpen)}
        android_ripple={ripple}
        style={styles.row}
      >
        <Icon icon={Calendar} />
        <Text style={[styles.rowText, !value && styles.rowEmpty]} numberOfLines={1}>
          {dayText}
        </Text>
        <Icon icon={isOpen ? ChevronUp : ChevronDown} />
      </Pressable>

      {!isOpen && shortcuts?.length ? (
        <View style={styles.chips}>
          {shortcuts.map((s) => {
            const iso = shortcutDates[s];
            return (
              <Chip
                key={s}
                label={s === 'today' ? 'Today' : 'Yesterday'}
                selected={value === iso}
                onPress={() => {
                  if (isWithin(iso, min, max)) onChange(iso);
                }}
              />
            );
          })}
        </View>
      ) : null}

      {isOpen ? (
        <View style={styles.panel}>
          {mode === 'days' ? (
            <>
              <View style={styles.nav}>
                <NavButton label="Previous month" icon={ChevronLeft} disabled={!canShift(-1)} onPress={() => shiftMonth(-1)} />
                <Pressable
                  accessibilityRole="header"
                  accessibilityLiveRegion="polite"
                  accessibilityLabel={`${monthName(view.m)} ${view.y}`}
                  accessibilityHint="Opens the month and year list"
                  onPress={() => setMode('months')}
                  style={styles.title}
                >
                  <Text style={styles.titleText}>{`${monthName(view.m)} ${view.y}`}</Text>
                  <Icon icon={ChevronDown} size={16} />
                </Pressable>
                <NavButton label="Next month" icon={ChevronRight} disabled={!canShift(1)} onPress={() => shiftMonth(1)} />
              </View>

              <View style={styles.weekRow}>
                {Array.from({ length: 7 }, (_, i) => (
                  <Text key={i} style={styles.weekday} maxFontSizeMultiplier={1.4}>
                    {WEEKDAY_HEADS[(i + weekStartsOn) % 7]}
                  </Text>
                ))}
              </View>

              {monthGrid(view.y, view.m, weekStartsOn).map((week, r) => (
                <View key={r} style={styles.weekRow}>
                  {week.map((iso, c) =>
                    iso === null ? (
                      <View key={c} style={styles.cell} />
                    ) : (
                      <DayCell
                        key={c}
                        iso={iso}
                        selected={iso === value}
                        isToday={iso === today}
                        disabled={!isWithin(iso, min, max)}
                        onPress={() => pick(iso)}
                      />
                    ),
                  )}
                </View>
              ))}

              <View style={styles.footer}>
                <FooterButton
                  label="Today"
                  accessibilityLabel="Pick today"
                  disabled={!isWithin(today, min, max)}
                  onPress={() => pick(today)}
                />
                {optional ? (
                  <FooterButton label={emptyText === 'No date' ? 'Clear' : emptyText} accessibilityLabel="Clear date" onPress={() => pick(null)} />
                ) : null}
              </View>
            </>
          ) : (
            <>
              <View style={styles.nav}>
                <NavButton
                  label="Previous year"
                  icon={ChevronLeft}
                  disabled={!!min && yearOf(min) >= view.y}
                  onPress={() => setView((v) => ({ ...v, y: v.y - 1 }))}
                />
                <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.titleText}>
                  {String(view.y)}
                </Text>
                <NavButton
                  label="Next year"
                  icon={ChevronRight}
                  disabled={!!max && yearOf(max) <= view.y}
                  onPress={() => setView((v) => ({ ...v, y: v.y + 1 }))}
                />
              </View>
              <View style={styles.monthGrid}>
                {MONTH_SHORT.map((short, m0) => {
                  const ok = monthInRange(view.y, m0, min, max);
                  const current = !!value && yearOf(value) === view.y && monthOf(value) === m0;
                  return (
                    <Pressable
                      key={short}
                      accessibilityRole="button"
                      accessibilityLabel={`${monthName(m0)} ${view.y}`}
                      accessibilityState={{ selected: current, disabled: !ok }}
                      disabled={!ok}
                      onPress={() => {
                        setView((v) => ({ ...v, m: m0 }));
                        setMode('days');
                      }}
                      style={styles.monthCell}
                    >
                      <View style={[styles.monthPill, current && styles.selectedFill]}>
                        <Text
                          maxFontSizeMultiplier={1.4}
                          style={[styles.monthText, current && styles.selectedText, !ok && styles.disabledText]}
                        >
                          {short}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

function NavButton({ label, icon, disabled, onPress }: { label: string; icon: typeof ChevronLeft; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.navButton, disabled && styles.faded]}
    >
      <Icon icon={icon} />
    </Pressable>
  );
}

function FooterButton({ label, accessibilityLabel, disabled, onPress }: { label: string; accessibilityLabel: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.footerButton, disabled && styles.faded]}
    >
      <Text style={styles.footerText}>{label}</Text>
    </Pressable>
  );
}

type DayProps = { iso: string; selected: boolean; isToday: boolean; disabled: boolean; onPress: () => void };

function DayCell({ iso, selected, isToday, disabled, onPress }: DayProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${spokenDate(iso)}${isToday ? ', today' : ''}`}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={ripple}
      style={styles.cell}
    >
      <View style={[styles.dayCircle, isToday && !selected && styles.todayRing, selected && styles.selectedFill]}>
        <Text
          maxFontSizeMultiplier={1.4}
          style={[styles.dayText, selected && styles.selectedText, disabled && styles.disabledText]}
        >
          {Number(iso.slice(8))}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: {
    minHeight: minTap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  rowText: { flex: 1, fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.forest },
  rowEmpty: { color: colors.muted },
  chips: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  panel: {
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: space.sm,
  },
  nav: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navButton: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minHeight: minTap, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  titleText: { fontFamily: fontFamily.extrabold, fontSize: fontSize.body, color: colors.forest, textAlign: 'center' },
  weekRow: { flexDirection: 'row' },
  weekday: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fontFamily.semibold,
    fontSize: fontSize.small,
    color: colors.muted,
    paddingVertical: space.xs,
  },
  cell: { flex: 1, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  dayCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: fontFamily.medium, fontSize: fontSize.body, color: colors.forest },
  todayRing: { borderWidth: 2, borderColor: colors.teal },
  selectedFill: { backgroundColor: colors.teal },
  selectedText: { fontFamily: fontFamily.extrabold, color: colors.surface },
  disabledText: { color: colors.grey },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  footerButton: { minHeight: minTap, paddingHorizontal: space.md, justifyContent: 'center' },
  footerText: { fontFamily: fontFamily.bold, fontSize: fontSize.body, color: colors.teal },
  faded: { opacity: 0.4 },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  monthCell: { width: '25%', minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  monthPill: { minWidth: 56, minHeight: 40, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  monthText: { fontFamily: fontFamily.semibold, fontSize: fontSize.body, color: colors.forest },
});
