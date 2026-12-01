import { Camera, Image as ImageIcon, ImageOff, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { photoExists, photoUri, pickPhotos, type PhotoSource } from '../platform/photos';
import { MAX_PHOTOS } from '../services/tourService';
import { colors, fontFamily, fontSize, radius, space } from '../theme/tokens';
import { FieldMessage } from './FieldMessage';
import { Icon } from './Icon';
import { PhotoViewer } from './PhotoViewer';
import { ripple, withPressed } from './press';

const TILE = 76;

function Thumb({ file, n, onOpen, onRemove }: { file: string; n: number; onOpen: () => void; onRemove?: () => void }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    photoExists(file).then((ok) => live && setMissing(!ok));
    return () => { live = false; };
  }, [file]);
  return (
    <View style={styles.tile}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={missing ? `Photo ${n} missing` : `Open photo ${n}`}
        accessibilityState={{ disabled: missing }}
        disabled={missing}
        onPress={onOpen}
        android_ripple={ripple}
        style={[styles.fill, styles.thumb]}
      >
        {missing ? (
          <>
            <Icon icon={ImageOff} size={20} color={colors.muted} />
            <Text maxFontSizeMultiplier={1.2} style={styles.missing}>Photo missing</Text>
          </>
        ) : (
          <Image source={{ uri: photoUri(file) }} onError={() => setMissing(true)} style={styles.fill} />
        )}
      </Pressable>
      {onRemove ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${n}`} onPress={onRemove} hitSlop={12} style={styles.remove}>
          <Icon icon={X} size={14} color={colors.surface} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The photos of an entry, to look at only: tap one to open it full screen. */
export function PhotoStrip({ files }: { files: string[] }) {
  const [viewing, setViewing] = useState<number | null>(null);
  if (files.length === 0) return null;
  return (
    <View style={styles.strip}>
      {files.map((f, i) => <Thumb key={f} file={f} n={i + 1} onOpen={() => setViewing(i)} />)}
      <PhotoViewer uris={files.map(photoUri)} start={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

/** Up to 10 photos for an entry. Controlled: it only edits the list of file names; the form saves them. */
export function PhotoField({ files, onChange }: { files: string[]; onChange: (files: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [viewing, setViewing] = useState<number | null>(null);
  const room = MAX_PHOTOS - files.length;

  async function add(source: PhotoSource) {
    setBusy(true);
    setMessage('');
    const res = await pickPhotos(source, room);
    setBusy(false);
    if (res.files.length > 0) onChange([...files, ...res.files]);
    if (res.error) setMessage(res.error);
  }

  const action = (label: string, source: PhotoSource, glyph: typeof Camera) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={() => add(source)}
      android_ripple={ripple}
      style={withPressed(styles.action)}
    >
      <Icon icon={glyph} size={24} color={colors.teal} />
      <Text maxFontSizeMultiplier={1.2} style={styles.actionText} numberOfLines={2}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={styles.field}>
      <View style={styles.head}>
        <Text style={styles.label}>Photos</Text>
        <Text style={styles.optional}>{files.length > 0 ? `${files.length} of ${MAX_PHOTOS}` : 'Optional'}</Text>
      </View>
      <View style={styles.strip}>
        {room > 0 ? action('Take photo', 'camera', Camera) : null}
        {room > 0 ? action('From gallery', 'gallery', ImageIcon) : null}
        {files.map((f, i) => (
          <Thumb key={f} file={f} n={i + 1} onOpen={() => setViewing(i)} onRemove={() => onChange(files.filter((x) => x !== f))} />
        ))}
      </View>
      <FieldMessage message={message} />
      <PhotoViewer uris={files.map(photoUri)} start={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: space.sm },
  label: { fontFamily: fontFamily.bold, fontSize: fontSize.label, color: colors.forest },
  optional: { fontFamily: fontFamily.medium, fontSize: fontSize.label, color: colors.muted },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: TILE, height: TILE },
  fill: { width: TILE, height: TILE },
  thumb: { borderRadius: radius.button, overflow: 'hidden', backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center', gap: 2 },
  missing: { fontFamily: fontFamily.medium, fontSize: fontSize.small, color: colors.muted, textAlign: 'center', paddingHorizontal: 4 },
  remove: {
    position: 'absolute', top: 4, right: 4, width: 26, height: 26, borderRadius: 13,
    backgroundColor: colors.forest, borderWidth: 2, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center',
  },
  action: {
    width: TILE, minHeight: TILE, borderRadius: radius.button, borderWidth: 1.5, borderColor: colors.teal, borderStyle: 'dashed',
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: space.sm, paddingHorizontal: 4,
  },
  actionText: { fontFamily: fontFamily.semibold, fontSize: fontSize.small, color: colors.teal, textAlign: 'center' },
});
