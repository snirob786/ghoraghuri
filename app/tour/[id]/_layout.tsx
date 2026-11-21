import { Stack } from 'expo-router';
import { colors } from '../../../src/theme/tokens';

/**
 * A tour is a stack: the (tabs) group underneath, and the expense form, Record money in and
 * the activity log pushed on top. Hidden tabs would be redirected to the first tab by expo-router.
 */
export default function TourLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sand } }} />;
}
