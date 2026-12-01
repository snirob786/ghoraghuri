import RNFS from 'react-native-fs';
import { launchCamera, launchImageLibrary, type ImagePickerResponse } from 'react-native-image-picker';
import { randomUUID } from '../db/uuid';

export type PhotoSource = 'camera' | 'gallery';
export type PickResult = { files: string[]; error?: string };

const FOLDER = `${RNFS.DocumentDirectoryPath}/photos`;
const SHRINK = { mediaType: 'photo', maxWidth: 1280, maxHeight: 1280, quality: 0.8 } as const;

export const photoUri = (file: string): string => `file://${FOLDER}/${file}`;

export async function photoExists(file: string): Promise<boolean> {
  try {
    return await RNFS.exists(`${FOLDER}/${file}`);
  } catch {
    return false;
  }
}

const plural = (n: number) => `${n} ${n === 1 ? 'photo was' : 'photos were'}`;

/** Picks photos and copies them into the app's private folder. Never throws; a cancel is an empty result with no error. */
export async function pickPhotos(source: PhotoSource, room: number): Promise<PickResult> {
  let res: ImagePickerResponse;
  try {
    res = source === 'camera'
      ? await launchCamera({ ...SHRINK, saveToPhotos: false })
      : await launchImageLibrary({ ...SHRINK, selectionLimit: room });
  } catch {
    return { files: [], error: 'Could not open your photos. Try again.' };
  }
  if (res.didCancel) return { files: [] };
  if (res.errorCode === 'permission') return { files: [], error: 'Photos are not allowed for Ghoraghuri. Turn them on in Settings.' };
  if (res.errorCode === 'camera_unavailable') return { files: [], error: 'This phone has no camera available.' };
  if (res.errorCode) return { files: [], error: 'Could not open your photos. Try again.' };

  const picked = (res.assets ?? []).filter((a) => !!a.uri);
  const taken = picked.slice(0, Math.max(room, 0));
  const files: string[] = [];
  let failed = 0;
  try {
    await RNFS.mkdir(FOLDER);
  } catch {
    return { files: [], error: 'The photos could not be saved on this phone.' };
  }
  for (const a of taken) {
    const file = `${randomUUID()}.jpg`;
    try {
      await RNFS.copyFile(a.uri as string, `${FOLDER}/${file}`);
      files.push(file);
    } catch {
      failed += 1;
    }
  }
  const leftOut = picked.length - taken.length;
  const notes = [
    leftOut > 0 ? `${plural(leftOut)} left out: an entry holds up to 10 photos.` : '',
    failed > 0 ? `${plural(failed)} could not be saved.` : '',
  ].filter(Boolean);
  return notes.length ? { files, error: notes.join(' ') } : { files };
}
