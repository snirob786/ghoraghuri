import {ChevronDown, ChevronUp, Clock} from 'lucide-react-native';
import {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {
  colors,
  fontFamily,
  fontSize,
  minTap,
  radius,
  space,
  text,
} from '../theme/tokens';
import {Chip} from './Chip';
import {formatTime} from './formatDate';
import {Icon} from './Icon';
import {ripple} from './press';

const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const pad = (n: number) => String(n).padStart(2, '0');

type Props = {
  label: string;
  value: string | null;
  onChange: (hhmm: string | null) => void;
  /** Offers "No time" to clear the value. */
  optional?: boolean;
};

/** Inline-expanding time picker, the companion to DateField. Value is 24-hour "HH:MM". */
export function TimeField({label, value, onChange, optional}: Props) {
  const [open, setOpen] = useState(false);
  const [h, m] = value ? value.split(':').map(Number) : [null, 0];
  // AM/PM can be chosen before there is an hour, so it is remembered here until then.
  const [chosenPm, setChosenPm] = useState(false);
  const pm = h === null ? chosenPm : h >= 12;
  const hour12 = h === null ? null : h % 12 || 12;
  const set = (hour: number, minute: number, isPm: boolean) =>
    onChange(`${pad((hour % 12) + (isPm ? 12 : 0))}:${pad(minute)}`);

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ? formatTime(value) : 'not set'}`}
        accessibilityState={{expanded: open}}
        onPress={() => setOpen(!open)}
        android_ripple={ripple}
        style={styles.row}>
        <Icon icon={Clock} />
        <Text style={[styles.rowText, !value && styles.rowEmpty]}>
          {value ? formatTime(value) : 'Choose a time'}
        </Text>
        <Icon icon={open ? ChevronUp : ChevronDown} />
      </Pressable>
      {open ? (
        <View style={styles.panel}>
          <View style={styles.chips}>
            {(['AM', 'PM'] as const).map(p => (
              <Chip
                key={p}
                label={p}
                selected={pm === (p === 'PM')}
                onPress={() => {
                  setChosenPm(p === 'PM');
                  if (hour12 !== null) set(hour12, m, p === 'PM');
                }}
              />
            ))}
          </View>
          <Text style={text.small}>Hour</Text>
          <View style={styles.chips}>
            {HOURS.map(n => (
              <Chip
                key={n}
                label={String(n)}
                accessibilityLabel={`Hour ${n}`}
                selected={hour12 === n}
                onPress={() => set(n, m, pm)}
              />
            ))}
          </View>
          {hour12 !== null ? (
            <>
              <Text style={text.small}>Minute</Text>
              <View style={styles.chips}>
                {MINUTES.map(n => (
                  <Chip
                    key={n}
                    label={pad(n)}
                    accessibilityLabel={`Minute ${pad(n)}`}
                    selected={m === n}
                    onPress={() => set(hour12, n, pm)}
                  />
                ))}
              </View>
            </>
          ) : null}
          {optional && value ? (
            <View style={styles.chips}>
              <Chip
                label="No time"
                onPress={() => {
                  onChange(null);
                  setOpen(false);
                }}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {gap: space.sm},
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
  rowText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: fontSize.body,
    color: colors.forest,
  },
  rowEmpty: {color: colors.muted},
  panel: {
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: space.sm,
    gap: space.sm,
  },
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: space.sm},
});
