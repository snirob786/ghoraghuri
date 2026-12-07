import { act, fireEvent, render, screen } from '@testing-library/react-native';
import People from '../../src/screens/People';
import Person from '../../src/screens/Person';
import { withInsets } from '../helpers/safeArea';
import { setupApp } from '../helpers/appDb';

let mockParams: { id: string; memberId?: string } = { id: '' };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
}));
jest.mock('../../src/platform/photos', () => ({
  pickPhotos: jest.fn(),
  photoUri: (f: string) => `file:///docs/photos/${f}`,
  photoExists: jest.fn(() => Promise.resolve(true)),
}));
const pickPhotos = jest.requireMock('../../src/platform/photos').pickPhotos as jest.Mock;

beforeEach(() => jest.clearAllMocks());

async function trip() {
  const app = await setupApp();
  const tour = app.service.startTour('Sajek', 'Nirob', '2026-01-01');
  const ayon = app.service.addMember(tour.id, 'Ayon', false, null, 'cousin from Dhaka').id;
  mockParams = { id: tour.id, memberId: ayon };
  return { ...app, tour, ayon };
}

describe('People add and edit', () => {
  it('adds a person with a note and a photo from the optional section', async () => {
    const { service, ui, tour } = await trip();
    await render(withInsets(ui(<People />)));
    expect(screen.queryByLabelText('Note')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Add note or photo' }));
    await fireEvent.changeText(screen.getByLabelText('Note'), 'works with Rafi');
    pickPhotos.mockResolvedValueOnce({ files: ['face.jpg'] });
    await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
    await act(async () => {});
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Dip');
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    const dip = service.tourSummary(tour.id).members.find((m) => m.name === 'Dip')!;
    expect(dip.note).toBe('works with Rafi');
    expect(service.photos('member', dip.id).map((p) => p.file)).toEqual(['face.jpg']);
    expect(screen.queryByLabelText('Note')).toBeNull();
  });

  it('editing shows the saved note and saves a new note and photo', async () => {
    const { service, ui, ayon } = await trip();
    await render(withInsets(ui(<People />)));
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Ayon' }));
    expect(screen.getByLabelText('Note').props.value).toBe('cousin from Dhaka');
    await fireEvent.changeText(screen.getByLabelText('Note'), 'cousin, vegetarian');
    pickPhotos.mockResolvedValueOnce({ files: ['ayon.jpg'] });
    await fireEvent.press(screen.getByRole('button', { name: 'From gallery' }));
    await act(async () => {});
    await fireEvent.press(screen.getByRole('button', { name: 'Save Ayon' }));
    expect(service.tourSummary(mockParams.id).members.find((m) => m.id === ayon)?.note).toBe('cousin, vegetarian');
    expect(service.photos('member', ayon).map((p) => p.file)).toEqual(['ayon.jpg']);
  });

  it('shows the first photo as the avatar and keeps the cartoon face for everyone else', async () => {
    const { service, ui, tour, ayon } = await trip();
    service.setPhotos(tour.id, 'member', ayon, ['ayon.jpg', 'second.jpg']);
    await render(withInsets(ui(<People />)));
    expect(screen.getAllByLabelText('Photo of Ayon')).toHaveLength(1);
    expect(screen.queryByLabelText('Photo of Nirob')).toBeNull();
  });

  it('falls back to the cartoon face when the avatar photo cannot be read', async () => {
    const { service, ui, tour, ayon } = await trip();
    service.setPhotos(tour.id, 'member', ayon, ['gone.jpg']);
    await render(withInsets(ui(<People />)));
    await fireEvent(screen.getByLabelText('Photo of Ayon'), 'error');
    expect(screen.queryByLabelText('Photo of Ayon')).toBeNull();
  });

  it('renaming does not drop the photos', async () => {
    const { service, ui, tour, ayon } = await trip();
    service.setPhotos(tour.id, 'member', ayon, ['ayon.jpg']);
    await render(withInsets(ui(<People />)));
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Ayon' }));
    await fireEvent.changeText(screen.getByLabelText('Name of Ayon'), 'Ayon K');
    await fireEvent.press(screen.getByRole('button', { name: 'Save Ayon' }));
    expect(service.photos('member', ayon)).toHaveLength(1);
  });
});

describe('Person page', () => {
  it('shows the note and the photos, and opens a photo full screen', async () => {
    const { service, ui, tour, ayon } = await trip();
    service.setPhotos(tour.id, 'member', ayon, ['ayon.jpg']);
    await render(withInsets(ui(<Person />)));
    await act(async () => {});
    expect(screen.getByText('cousin from Dhaka')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Open photo 1' }));
    expect(screen.getByText('1 of 1')).toBeTruthy();
  });

  it('shows no note or photo section for a person who has neither', async () => {
    const { service, ui, tour } = await trip();
    const rafi = service.addMember(tour.id, 'Rafi', false).id;
    mockParams = { id: tour.id, memberId: rafi };
    await render(withInsets(ui(<Person />)));
    expect(screen.queryByText('Note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open photo 1' })).toBeNull();
  });
});
