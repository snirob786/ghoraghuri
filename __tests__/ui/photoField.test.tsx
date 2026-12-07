import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { NoteField } from '../../src/ui/NoteField';
import { PhotoField } from '../../src/ui/PhotoField';
import { PhotoViewer } from '../../src/ui/PhotoViewer';
import * as photos from '../../src/platform/photos';

jest.mock('../../src/platform/photos', () => ({
  pickPhotos: jest.fn(),
  photoUri: (f: string) => `file:///docs/photos/${f}`,
  photoExists: jest.fn(() => Promise.resolve(true)),
}));
const pick = photos.pickPhotos as jest.Mock;
const exists = photos.photoExists as jest.Mock;

function Harness({ start = [], onChange }: { start?: string[]; onChange?: (f: string[]) => void }) {
  const [files, setFiles] = useState(start);
  return <PhotoField files={files} onChange={(f) => { setFiles(f); onChange?.(f); }} />;
}
const ten = Array.from({ length: 10 }, (_, i) => `${i}.jpg`);

beforeEach(() => {
  jest.clearAllMocks();
  exists.mockResolvedValue(true);
});

it('adding from the gallery appends the picked files and reports the new list', async () => {
  pick.mockResolvedValue({ files: ['new.jpg'] });
  const onChange = jest.fn();
  await render(<Harness start={['a.jpg']} onChange={onChange} />);
  await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
  await act(async () => {});
  expect(pick).toHaveBeenCalledWith('gallery', 9);
  expect(onChange).toHaveBeenCalledWith(['a.jpg', 'new.jpg']);
  expect(screen.getByText('2 of 10')).toBeTruthy();
});

it('the camera choice asks for the camera', async () => {
  pick.mockResolvedValue({ files: [] });
  await render(<Harness />);
  await fireEvent.press(screen.getByRole('button', { name: 'Take photo' }));
  await act(async () => {});
  expect(pick).toHaveBeenCalledWith('camera', 10);
});

it('has no Take photo or From gallery at 10 photos', async () => {
  await render(<Harness start={ten} />);
  expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'From gallery' })).toBeNull();
  expect(screen.getByText('10 of 10')).toBeTruthy();
});

it('remove drops only that photo', async () => {
  const onChange = jest.fn();
  await render(<Harness start={['a.jpg', 'b.jpg', 'c.jpg']} onChange={onChange} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Remove photo 2' }));
  expect(onChange).toHaveBeenCalledWith(['a.jpg', 'c.jpg']);
});

it('a cancelled pick changes nothing and shows no message', async () => {
  pick.mockResolvedValue({ files: [] });
  const onChange = jest.fn();
  await render(<Harness start={['a.jpg']} onChange={onChange} />);
  await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
  await act(async () => {});
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('shows the message a pick returns, and still keeps the files that worked', async () => {
  pick.mockResolvedValue({ files: ['ok.jpg'], error: '1 photo could not be saved.' });
  const onChange = jest.fn();
  await render(<Harness onChange={onChange} />);
  await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
  await act(async () => {});
  expect(onChange).toHaveBeenCalledWith(['ok.jpg']);
  expect(screen.getByText('1 photo could not be saved.')).toBeTruthy();
});

it('a photo file missing from the phone shows "Photo missing" and can still be removed', async () => {
  exists.mockResolvedValue(false);
  await render(<Harness start={['gone.jpg']} />);
  await act(async () => {});
  expect(screen.getByText('Photo missing')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Photo 1 missing' }).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Remove photo 1' })).toBeTruthy();
});

it('tapping a photo opens it full screen and Close photo closes it', async () => {
  await render(<><Harness start={['a.jpg']} /></>);
  await act(async () => {});
  await fireEvent.press(screen.getByRole('button', { name: 'Open photo 1' }));
  expect(screen.getByRole('button', { name: 'Close photo' })).toBeTruthy();
  expect(screen.getByText('1 of 1')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Close photo' }));
  expect(screen.queryByRole('button', { name: 'Close photo' })).toBeNull();
});

it('PhotoViewer renders nothing when closed', async () => {
  await render(<PhotoViewer uris={['file:///a.jpg']} start={null} onClose={() => {}} />);
  expect(screen.queryByRole('button', { name: 'Close photo' })).toBeNull();
});

it('NoteField reports typing, labels itself Note, and caps the length at 2000', async () => {
  const onChange = jest.fn();
  await render(<NoteField value="" onChange={onChange} />);
  const input = screen.getByLabelText('Note');
  expect(input.props.maxLength).toBe(2000);
  await fireEvent.changeText(input, 'paid cash');
  expect(onChange).toHaveBeenCalledWith('paid cash');
  expect(screen.getByText('Optional')).toBeTruthy();
});

it('PhotoViewer opens on the photo that was tapped and shows its position', async () => {
  await render(<PhotoViewer uris={['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg']} start={2} onClose={() => {}} />);
  expect(screen.getByText('3 of 3')).toBeTruthy();
});
