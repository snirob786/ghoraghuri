import RNFS from 'react-native-fs';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { photoExists, photoUri, pickPhotos } from '../../src/platform/photos';

const gallery = launchImageLibrary as jest.Mock;
const camera = launchCamera as jest.Mock;
const copy = RNFS.copyFile as jest.Mock;
const asset = (n: number) => ({ uri: `file:///cache/p${n}.jpg` });

beforeEach(() => {
  jest.clearAllMocks();
  copy.mockResolvedValue(undefined);
});

describe('pickPhotos', () => {
  it('asks the gallery for the room left, shrunk to 1280 px at quality 0.8', async () => {
    gallery.mockResolvedValue({ assets: [asset(1)] });
    await pickPhotos('gallery', 4);
    expect(gallery).toHaveBeenCalledWith(expect.objectContaining({ selectionLimit: 4, mediaType: 'photo', maxWidth: 1280, maxHeight: 1280, quality: 0.8 }));
  });

  it('copies each picked photo into the app photos folder and returns its file names', async () => {
    gallery.mockResolvedValue({ assets: [asset(1), asset(2)] });
    const out = await pickPhotos('gallery', 10);
    expect(out.error).toBeUndefined();
    expect(out.files).toHaveLength(2);
    expect(out.files.every((f) => /^[0-9a-f-]{36}\.jpg$/.test(f))).toBe(true);
    expect(RNFS.mkdir).toHaveBeenCalledWith('/docs/photos');
    expect(copy).toHaveBeenCalledWith('file:///cache/p1.jpg', `/docs/photos/${out.files[0]}`);
  });

  it('the camera uses launchCamera with one photo', async () => {
    camera.mockResolvedValue({ assets: [asset(1)] });
    const out = await pickPhotos('camera', 3);
    expect(out.files).toHaveLength(1);
    expect(camera).toHaveBeenCalledTimes(1);
    expect(gallery).not.toHaveBeenCalled();
  });

  it('a cancelled pick changes nothing and says nothing', async () => {
    gallery.mockResolvedValue({ didCancel: true });
    expect(await pickPhotos('gallery', 5)).toEqual({ files: [] });
  });

  it('keeps only the room left and says how many were left out', async () => {
    gallery.mockResolvedValue({ assets: [asset(1), asset(2), asset(3), asset(4)] });
    const out = await pickPhotos('gallery', 2);
    expect(out.files).toHaveLength(2);
    expect(out.error).toMatch(/2 photos were left out/);
  });

  it('a failed copy skips that photo, keeps the others and sets a message', async () => {
    gallery.mockResolvedValue({ assets: [asset(1), asset(2)] });
    copy.mockRejectedValueOnce(new Error('ENOSPC')).mockResolvedValue(undefined);
    const out = await pickPhotos('gallery', 5);
    expect(out.files).toHaveLength(1);
    expect(out.error).toMatch(/could not be saved/);
  });

  it('a permission error gives the Settings message', async () => {
    camera.mockResolvedValue({ errorCode: 'permission' });
    expect(await pickPhotos('camera', 5)).toEqual({ files: [], error: 'Photos are not allowed for Ghoraghuri. Turn them on in Settings.' });
  });

  it('no camera on the phone gives a plain message', async () => {
    camera.mockResolvedValue({ errorCode: 'camera_unavailable' });
    expect((await pickPhotos('camera', 5)).error).toBe('This phone has no camera available.');
  });

  it('a picker that throws never throws out of pickPhotos', async () => {
    gallery.mockRejectedValue(new Error('boom'));
    expect(await pickPhotos('gallery', 5)).toEqual({ files: [], error: 'Could not open your photos. Try again.' });
  });
});

describe('photoUri and photoExists', () => {
  it('builds a file uri inside the photos folder', () => {
    expect(photoUri('a.jpg')).toBe('file:///docs/photos/a.jpg');
  });
  it('reports a missing file as false and never throws', async () => {
    (RNFS.exists as jest.Mock).mockRejectedValueOnce(new Error('x'));
    expect(await photoExists('a.jpg')).toBe(false);
  });
});
