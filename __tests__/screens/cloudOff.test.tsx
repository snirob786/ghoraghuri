import { act, render, screen } from '@testing-library/react-native';
import Tours from '../../src/screens/Tours';
import { setupApp } from '../helpers/appDb';

jest.mock('../../src/navigation/router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));

// Settings are empty in the repo: no sign-in anywhere, only a short note where it would be.
it('without cloud settings, Tours shows a short note and no account button', async () => {
  const app = await setupApp();
  app.service.startTour('Sajek', 'Nirob', '2026-01-01');
  await render(app.ui(<Tours />));
  await act(async () => {});
  expect(screen.getByText('Cloud sign-in is not set up yet')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Account' })).toBeNull();
});
