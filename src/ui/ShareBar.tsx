import Clipboard from '@react-native-clipboard/clipboard';
import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import type { TextMode } from '../summary/format';
import { colors, fontFamily, fontSize, space } from '../theme/tokens';
import { Button } from './Button';

type Props = {
  /** Called on every press so the text always reflects fresh data. */
  getText: (mode: TextMode) => string;
  /** Opens the picture preview; the picture is the clearest way to send the summary. */
  onShareImage?: () => void;
};

const CONFIRM_MS = 2000;

export function ShareBar({ getText, onShareImage }: Props) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (mode: TextMode) => {
    setError(null);
    try {
      await Clipboard.setString(getText(mode));
      if (!mounted.current) return;
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), CONFIRM_MS);
    } catch {
      if (!mounted.current) return;
      setCopied(false);
      setError('Could not copy. Please try again.');
    }
  };

  const share = async (mode: TextMode) => {
    setError(null);
    setCopied(false);
    try {
      await Share.share({ message: getText(mode) });
    } catch {
      setError('Could not open share. Please try again.');
    }
  };

  return (
    <View style={styles.wrap}>
      {onShareImage ? <Button title="Share as image" variant="teal" onPress={onShareImage} /> : null}
      <View style={styles.row}>
        <Button title="Share" variant={onShareImage ? 'outline' : 'teal'} style={styles.btn} onPress={() => share('full')} />
        <Button title="Share summary" variant="outline" style={styles.btn} onPress={() => share('summary')} />
      </View>
      <View style={styles.row}>
        <Button title="Copy details" variant="outline" style={styles.btn} onPress={() => copy('full')} />
        <Button title="Copy short version" variant="outline" style={styles.btn} onPress={() => copy('short')} />
      </View>
      <View accessibilityLiveRegion="polite">
        {copied && <Text style={styles.copied}>Copied</Text>}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  btn: { flexGrow: 1 },
  copied: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.gets },
  error: { fontFamily: fontFamily.semibold, fontSize: fontSize.label, color: colors.owes },
});
