import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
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
    expect(screen.getByText('Your trips are still on this phone. Try again, and if it keeps happening, restart the app.')).toBeTruthy();
    expect(screen.getByText('disk full')).toBeTruthy();
    // Friendly words first, the technical text after them in small type.
    const texts = screen.getAllByText(/./).map((n) => n.props.children);
    expect(texts.indexOf('disk full')).toBeGreaterThan(texts.indexOf("Couldn't open your data"));
    expect(StyleSheet.flatten(screen.getByText('disk full').props.style).fontSize).toBe(12);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
