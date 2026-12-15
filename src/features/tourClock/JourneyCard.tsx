import {useEffect, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import type {Tour} from '../../money/types';
import {
  colors,
  fontFamily,
  fontSize,
  radius,
  space,
  text,
} from '../../theme/tokens';
import {Button} from '../../ui/Button';
import {now} from '../expenses/dates';
import {tourClock} from './tourClock';

/** The current time, refreshed every second for the countdown. */
export function useNow(): Date {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick(n => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return now();
}

type Props = {
  tour: Tour;
  departure: {departsAt: string; title: string} | null;
  onStart: () => void;
  onStop: () => void;
  onResume: () => void;
  onNotStarted: () => void;
};

/** Countdown to the start (or the end), with the one action that fits where the tour stands. */
export function JourneyCard({
  tour,
  departure,
  onStart,
  onStop,
  onResume,
  onNotStarted,
}: Props) {
  const {kind, headline, detail} = tourClock(tour, useNow(), departure);
  const action =
    kind === 'running'
      ? {title: 'Stop now', onPress: onStop}
      : kind === 'finished'
        ? {title: 'Resume tour', onPress: onResume}
        : {title: 'Start now', onPress: onStart};
  return (
    <View style={styles.card}>
      <View accessible>
        <Text style={styles.headline}>{headline}</Text>
        <Text style={text.small}>{detail}</Text>
      </View>
      <Button title={action.title} variant="outline" onPress={action.onPress} />
      {/* Only while running: a finished tour is resumed, not un-started. */}
      {tour.startedAt && kind === 'running' ? (
        <Button
          title="Mark as not started"
          variant="quiet"
          onPress={onNotStarted}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.lg,
    marginTop: space.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.lg,
    gap: space.sm,
  },
  headline: {
    fontFamily: fontFamily.extrabold,
    fontSize: fontSize.large,
    color: colors.forest,
    fontVariant: ['tabular-nums'],
  },
});
