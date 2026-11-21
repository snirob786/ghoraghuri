import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, StyleSheet, Text } from 'react-native';
import { SNACKBAR_MS, SnackbarProvider, useSnackbar } from '../../src/providers/snackbar';
import { inset, space } from '../../src/theme/tokens';
import { Snackbar } from '../../src/ui/Snackbar';
import { testInsets, withInsets } from '../helpers/safeArea';

function Trigger({ message, undo }: { message: string; undo?: () => void }) {
  const { show } = useSnackbar();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Show ${message}`} onPress={() => show(message, undo ? { label: 'Undo', onPress: undo } : undefined)}>
      <Text>trigger</Text>
    </Pressable>
  );
}

const mount = (el: React.ReactElement) => render(withInsets(<SnackbarProvider>{el}</SnackbarProvider>));

describe('Snackbar', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows a message in a polite live region and hides it after about four seconds', async () => {
    await mount(<Trigger message="Expense saved · ৳1,100" />);
    expect(screen.queryByTestId('snackbar')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show Expense saved · ৳1,100' }));
    expect(screen.getByText('Expense saved · ৳1,100')).toBeTruthy();
    expect(screen.getByTestId('snackbar').props.accessibilityLiveRegion).toBe('polite');
    await act(async () => {
      jest.advanceTimersByTime(SNACKBAR_MS - 100);
    });
    expect(screen.getByText('Expense saved · ৳1,100')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(screen.queryByTestId('snackbar')).toBeNull();
    expect(SNACKBAR_MS).toBeGreaterThanOrEqual(3500);
    expect(SNACKBAR_MS).toBeLessThanOrEqual(5000);
  });

  it('runs the action once and closes', async () => {
    const undo = jest.fn();
    await mount(<Trigger message="Ayon paid Sagar ৳1,116" undo={undo} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Show Ayon paid Sagar ৳1,116' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('snackbar')).toBeNull();
  });

  it('a new message replaces the old one and restarts the timer', async () => {
    await mount(
      <>
        <Trigger message="First" />
        <Trigger message="Second" />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Show First' }));
    await act(async () => {
      jest.advanceTimersByTime(SNACKBAR_MS - 500);
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Show Second' }));
    expect(screen.queryByText('First')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(SNACKBAR_MS - 500);
    });
    expect(screen.getByText('Second')).toBeTruthy();
  });

  it('cleans up its timer when unmounted', async () => {
    const set = jest.spyOn(global, 'setTimeout');
    const clear = jest.spyOn(global, 'clearTimeout');
    const view = await mount(<Trigger message="Bye" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Show Bye' }));
    const call = set.mock.calls.findIndex((c) => c[1] === SNACKBAR_MS);
    const id = set.mock.results[call].value;
    expect(clear).not.toHaveBeenCalledWith(id);
    await view.unmount();
    expect(clear).toHaveBeenCalledWith(id);
    set.mockRestore();
    clear.mockRestore();
  });

  it('floats above the tab bar and the gesture bar without taking layout space', async () => {
    await render(withInsets(<Snackbar message="Saved" />));
    const style = StyleSheet.flatten(screen.getByTestId('snackbar').props.style);
    expect(style.position).toBe('absolute');
    expect(style.bottom).toBe(testInsets.bottom + inset.aboveTabs + space.sm);
  });

  it('does nothing outside a provider, so screens render alone', async () => {
    await render(<Trigger message="Nobody listens" />);
    await fireEvent.press(screen.getByRole('button', { name: 'Show Nobody listens' }));
    expect(screen.queryByText('Nobody listens')).toBeNull();
  });
});
