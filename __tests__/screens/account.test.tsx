import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { setCurrentUserId } from '../../src/cloud/client';
import AppNavigator, { navigationRef } from '../../src/navigation/AppNavigator';
import { ServiceProvider } from '../../src/providers/providers';
import { setupApp } from '../helpers/appDb';

jest.mock('../../src/cloud/config', () => ({ cloudEnabled: true, supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon', googleWebClientId: 'web' }));
const mockProfile: { username: string | null; display_name: string | null; email: string } = { username: null, display_name: 'Ayon Vai', email: 'ayon@x.test' };
const mockAuth = {
  signInWithOtp: jest.fn(async () => ({ error: null })),
  verifyOtp: jest.fn(async () => ({ data: { user: { id: 'u1' } }, error: null })),
  signInWithIdToken: jest.fn(async () => ({ data: { user: { id: 'u1' } }, error: null })),
  signOut: jest.fn(async () => ({ error: null })),
};
const mockUpdate = jest.fn(async (): Promise<{ error: { code?: string; message: string } | null }> => ({ error: null }));
// One client object, as in the app (getClient returns the same one every time).
let mockClient: unknown = null;
jest.mock('../../src/cloud/client', () => ({
  ...jest.requireActual('../../src/cloud/client'),
  getClient: () => (mockClient ??= {
    auth: mockAuth,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...mockProfile }, error: null }) }) }),
      update: (v: { username: string }) => ({ eq: async () => { const r = await mockUpdate(); if (!r.error) mockProfile.username = v.username; return r; } }),
    }),
  }),
}));
const mockGoogle = { configure: jest.fn(), hasPlayServices: jest.fn(async () => true), signIn: jest.fn(async () => ({ type: 'success', data: { idToken: 'google-id-token', user: { name: 'Ayon Vai' } } })), signOut: jest.fn(async () => null) };
jest.mock('@react-native-google-signin/google-signin', () => ({ get GoogleSignin() { return mockGoogle; }, statusCodes: {} }));

jest.setTimeout(30000);
const where = () => navigationRef.getCurrentRoute()?.name;
const settle = () => act(async () => { jest.runOnlyPendingTimers(); });

async function open(opts: { signedIn?: boolean; trips?: number } = {}) {
  const app = await setupApp();
  for (let i = 0; i < (opts.trips ?? 0); i++) app.service.startTour(`Trip ${i + 1}`, 'Nirob', '2026-01-01');
  setCurrentUserId(opts.signedIn ? 'u1' : null);
  await render(
    <ServiceProvider value={{ db: app.db, service: app.service }}>
      <AppNavigator initialState={{ routes: [{ name: 'Tours' }] }} />
    </ServiceProvider>,
  );
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: 'Account' }));
  await settle();
  return app;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockProfile.username = null;
});

it('opens from the Tours header and Back returns to Tours', async () => {
  await open();
  expect(where()).toBe('Account');
  await act(async () => navigationRef.goBack());
  await settle();
  expect(where()).toBe('Tours');
});

it('signs in with an emailed code, then asks for a username', async () => {
  await open();
  await fireEvent.changeText(screen.getByLabelText('Email'), ' ayon@x.test ');
  await fireEvent.press(screen.getByRole('button', { name: 'Email me a code' }));
  await settle();
  expect(mockAuth.signInWithOtp).toHaveBeenCalledWith({ email: 'ayon@x.test' });
  await fireEvent.changeText(screen.getByLabelText('6-digit code'), '123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  await settle();
  expect(mockAuth.verifyOtp).toHaveBeenCalledWith({ email: 'ayon@x.test', token: '123456', type: 'email' });
  expect(screen.getByLabelText('Username').props.value).toBe('ayonvai');
});

it('signs in with Google using the native id token', async () => {
  await open();
  await fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
  await settle();
  expect(mockGoogle.configure).toHaveBeenCalledWith({ webClientId: 'web' });
  expect(mockAuth.signInWithIdToken).toHaveBeenCalledWith({ provider: 'google', token: 'google-id-token' });
});

it('a taken username gets a plain message', async () => {
  await open({ signedIn: true });
  mockUpdate.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key' } });
  await fireEvent.press(screen.getByRole('button', { name: 'Save username' }));
  await settle();
  expect(screen.getByText('That username is taken. Try another.')).toBeTruthy();
});

it('after the username, offers to upload the trips on this phone', async () => {
  const app = await open({ signedIn: true, trips: 2 });
  await fireEvent.press(screen.getByRole('button', { name: 'Save username' }));
  await settle();
  expect(screen.getByText('Upload your 2 trips to your account?')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Upload 2 trips' }));
  await settle();
  expect(app.db.all('SELECT DISTINCT cloud FROM tours')).toEqual([{ cloud: 1 }]);
  expect(screen.getByText('Signed in as @ayonvai')).toBeTruthy();
});

it('sign out waits until nothing is left to upload, then takes shared trips off the phone', async () => {
  mockProfile.username = 'ayonvai';
  const app = await open({ signedIn: true, trips: 1 });
  await fireEvent.press(screen.getByRole('button', { name: 'Upload 1 trip' }));
  await settle();
  expect(screen.getByRole('button', { name: 'Sign out' }).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText(/changes waiting to upload/)).toBeTruthy();
  for (const t of ['tours', 'members', 'activity']) app.db.run(`UPDATE ${t} SET dirty = 0`);
  await fireEvent.press(screen.getByRole('button', { name: 'Sync now' }));
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  await settle();
  expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'global' });
  expect(app.service.listTours()).toEqual([]);
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
});

it('sign out still clears shared trips from the phone when the server cannot be reached', async () => {
  mockProfile.username = 'ayonvai';
  const app = await open({ signedIn: true, trips: 1 });
  await fireEvent.press(screen.getByRole('button', { name: 'Upload 1 trip' }));
  await settle();
  for (const t of ['tours', 'members', 'activity']) app.db.run(`UPDATE ${t} SET dirty = 0`);
  await fireEvent.press(screen.getByRole('button', { name: 'Sync now' }));
  await settle();
  mockAuth.signOut.mockRejectedValueOnce(new Error('Network request failed'));
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  await settle();
  expect(app.service.listTours()).toEqual([]);
  expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy();
});
