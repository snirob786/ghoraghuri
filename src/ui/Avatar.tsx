import { useState } from 'react';
import { Image } from 'react-native';
import { photoUri } from '../platform/photos';
import { avatarPalette } from '../theme/tokens';
import { Face } from './Face';

/** The same person keeps the same colour on every screen. */
export function avatarColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return avatarPalette[h % avatarPalette.length];
}

/** A small cartoon face for a person, or their own photo when they have one. The face is decoration, so screen readers skip it. */
export function Avatar({ id, name, muted = false, photo }: { id: string; name?: string; muted?: boolean; photo?: string }) {
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    return <Image accessibilityLabel={`Photo of ${name ?? 'person'}`} source={{ uri: photoUri(photo) }} onError={() => setBroken(true)} style={{ width: 40, height: 40, borderRadius: 20, opacity: muted ? 0.5 : 1 }} />;
  }
  return <Face id={id} muted={muted} />;
}
