import { fireEvent, render, screen } from '@testing-library/react-native';
import { ErrorBoundary } from '../../app/_layout';

jest.mock('expo-router', () => ({ Stack: () => null }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: () => Promise.resolve(), hideAsync: jest.fn() }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('../../src/providers/providers', () => ({ AppProviders: ({ children }: { children: unknown }) => children }));
jest.mock('../../src/theme/fonts', () => ({ useAppFonts: () => true }));

describe('ErrorBoundary', () => {
  it('shows the message, the error text and a Try again button that retries', async () => {
    const retry = jest.fn();
    await render(<ErrorBoundary error={new Error('disk full')} retry={retry} />);
    expect(screen.getByText("Couldn't open your data")).toBeTruthy();
    expect(screen.getByText('disk full')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
