import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { ErrorBoundary, ErrorScreen } from '../../src/ui/ErrorBoundary';

describe('ErrorScreen', () => {
  it('shows the message, the error text and a Try again button that retries', async () => {
    const retry = jest.fn();
    await render(<ErrorScreen error={new Error('disk full')} retry={retry} />);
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

describe('ErrorBoundary', () => {
  it('catches a failing child and Try again shows it again', async () => {
    let fail = true;
    const Child = () => {
      if (fail) throw new Error('db down');
      return <Text>ok</Text>;
    };
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>,
    );
    expect(screen.getByText('db down')).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('ok')).toBeTruthy();
  });
});
