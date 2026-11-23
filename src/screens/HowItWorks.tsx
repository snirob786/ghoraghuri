import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from '../navigation/router';
import { colors, fontFamily, fontSize, radius, space, text } from '../theme/tokens';
import { ScreenHeader } from '../ui/ScreenHeader';

const STEPS = [
  'Make a trip and add your friends by name.',
  'Everyone logs what they paid, even offline. It syncs when you are online.',
  'Send each friend their link. They see what they owe, and can join to log their own expenses.',
  'Settle up with bKash or cash.',
];

const QUESTIONS = [
  {
    q: 'Who can edit what?',
    a: 'The owner can change anything. A treasurer can add any entry and approve what others log. Everyone else adds their own expenses and money; tour entries wait for a treasurer before they count. Personal expenses count straight away.',
  },
  {
    q: 'What happens when Ayon joins?',
    a: 'Ayon opens their link and signs in. If they pick their name, the owner says yes and the name is linked to Ayon. Everything already logged for Ayon stays theirs, and no balance moves.',
  },
  {
    q: 'Is my data private?',
    a: 'Only people in the trip can see it. Personal money is seen only by that person, the owner and the treasurers. Trips you do not share stay on your phone.',
  },
];

/** Plain-language guide (design §12), from the Tours list and its first-run screen. */
export default function HowItWorks() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <ScreenHeader title="How it works" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: space.xl + insets.bottom }]}>
        {STEPS.map((s, i) => (
          <View key={s} accessible accessibilityLabel={`Step ${i + 1}. ${s}`} style={styles.step}>
            <View style={styles.mark}>
              <Text style={styles.markText}>{i + 1}</Text>
            </View>
            <Text style={[text.body, styles.grow]}>{s}</Text>
          </View>
        ))}
        {QUESTIONS.map(({ q, a }) => (
          <View key={q} style={styles.qa}>
            <Text accessibilityRole="header" style={text.title}>{q}</Text>
            <Text style={styles.answer}>{a}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.sand },
  content: { padding: space.lg, gap: space.md },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: space.md },
  mark: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' },
  markText: { fontFamily: fontFamily.extrabold, fontSize: fontSize.callout, color: colors.surface },
  grow: { flex: 1 },
  qa: { gap: space.xs, paddingTop: space.md },
  answer: { fontFamily: fontFamily.medium, fontSize: fontSize.body, lineHeight: 22, color: colors.muted },
});
