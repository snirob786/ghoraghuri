import { avatarPalette } from '../theme/tokens';
import { Face } from './Face';

/** The same person keeps the same colour on every screen. */
export function avatarColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return avatarPalette[h % avatarPalette.length];
}

/** A small cartoon face for a person; decoration, so screen readers skip it. */
export function Avatar({ id, muted = false }: { id: string; name?: string; muted?: boolean }) {
  return <Face id={id} muted={muted} />;
}
