import { Camera, ImagePlus, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { photoExists, photoUri, pickPhotos, type PhotoSource } from '../platform/photos';
import { MAX_PHOTOS } from '../services/tourService';
import { colors, fontFamily, fontSize, minTap, radius, space } from '../theme/tokens';
import { Button } from './Button';
import { FieldMessage } from './FieldMessage';
import { Icon } from './Icon';
import { PhotoViewer } from './PhotoViewer';
import { ripple, withPressed } from './press';

const THUMB = 72;

function Thumb({ file, n, onOpen, onRemove }: { file: string; n: number; onOpen: () => void; onRemove: () => void }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    photoExists(file).then((ok) => live && setMissing(!ok));
    return () => { live = false; };
  }, [file]);
  return (
    <View style={styles.thumbWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open photo ${n}`}
        onPress={missing ? undefined : onOpen}
        android_ripple={ripple}
        style={styles.thumb}
      >
        {missing ? <Text style={styles.missing}>Photo missing</Text> : <Image source={{ uri: photoUri(file) }} onError={() => setMissing(true)} style={styles.image} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${n}`} onPress={onRemove} hitSlop={10} style={styles.remove}>
        <Icon icon={X} size={14} color={colors.surface} />
      </Pressable>
    </View>
  );
}

/** Up to 10 photos for an entry. Controlled: it only edits the list of file names; the form saves them. */
export function PhotoField({ files, onChange }: { files: string[]; onChange: (files: string[]) => void }) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [viewing, setViewing] = useState<string | null>(null);
  const room = MAX_PHOTOS - files.length;

  async function add(source: PhotoSource) {
    setChoosing(false);
    setBusy(true);
    setMessage('');
    const res = await pickPhotos(source, room);
    setBusy(false);
    if (res.files.length > 0) onChange([...files, ...res.files]);
    if (res.error) setMessage(res.error);
  }

  return (
    <View style={styles.field}>
      <View style={styles.head}>
        <Text style={styles.label}>Photos (optional)</Text>
        {files.length > 0 ? <Text style={styles.count}>{`${files.length} of ${MAX_PHOTOS}`}</Text> : null}
      </View>
      <View style={styles.strip}>
        {files.map((f, i) => (
          <Thumb key={f} file={f} n={i + 1} onOpen={() => setViewing(photoUri(f))} onRemove={() => onChange(files.filter((x) => x !== f))} />
        ))}
        {room > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add photo"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={() => setChoosing((c) => !c)}
            android_ripple={ripple}
            style={withPressed(styles.add)}
          >
            <Icon icon={ImagePlus} size={24} color={colors.teal} />
            <Text style={styles.addText}>{busy ? 'Saving…' : 'Add'}</Text>
          </Pressable>
        ) : null}
      </View>
      {choosing ? (
        <View style={styles.choices}>
          <Button title="Take photo" variant="outline" onPress={() => add('camera')} style={styles.choice} />
          <Button title="From gallery" variant="outline" onPress={() => add('gallery')} style={styles.choice} />
        </View>
      ) : null}
      <FieldMessage message={message} />
      <PhotoViewer uri={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: space.sm },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  count: { fontFamily: fontFamily.medium, fontSize: fontSize.label, color: colors.muted },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  thumbWrap: { width: THUMB, height: THUMB },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.button, overflow: 'hidden', backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' },
  image: { width: THUMB, height: THUMB },
  missing: { fontFamily: fontFamily.medium, fontSize: 11, color: colors.muted, textAlign: 'center', paddingHorizontal: 4 },
  remove: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  add: { width: THUMB, height: THUMB, minHeight: minTap, borderRadius: radius.button, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.teal, alignItems: 'center', justifyContent: 'center', gap: 2 },
  addText: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.teal },
  choices: { flexDirection: 'row', gap: space.sm },
  choice: { flex: 1 },
});
