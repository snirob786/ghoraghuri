import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { space } from '../../src/theme/tokens';
import { ScreenHeader } from '../../src/ui/ScreenHeader';
import { testInsets, withInsets } from '../helpers/safeArea';

describe('ScreenHeader', () => {
  it('shows the title as a header and a Back arrow that calls onBack', async () => {
    const onBack = jest.fn();
    await render(withInsets(<ScreenHeader title="New expense" onBack={onBack} />));
    expect(screen.getByRole('header', { name: 'New expense' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('has no back control when there is nowhere to go back to', async () => {
    await render(withInsets(<ScreenHeader title="Expenses" />));
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('shows the tour name above the title and a subtitle below it', async () => {
    await render(withInsets(<ScreenHeader eyebrow="Bandarban" title="Settle up" subtitle="11 Dec – 14 Dec 2025 · 5 people" />));
    expect(screen.getByText('Bandarban')).toBeTruthy();
    expect(screen.getByText('11 Dec – 14 Dec 2025 · 5 people')).toBeTruthy();
  });

  it('can use a labelled text back link instead of the arrow', async () => {
    const onBack = jest.fn();
    await render(withInsets(<ScreenHeader title="Bandarban" onBack={onBack} backText="Tours" backLabel="Back to tours" />));
    expect(screen.getByText('Tours')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Back to tours' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('sits below the status bar using the safe-area inset, with a 48dp back target', async () => {
    await render(withInsets(<ScreenHeader title="Backup" onBack={() => {}} />));
    const wrap = screen.getByTestId('screen-header');
    expect(StyleSheet.flatten(wrap.props.style).paddingTop).toBe(testInsets.top + space.md);
    const back = StyleSheet.flatten(screen.getByRole('button', { name: 'Back' }).props.style);
    expect(back.minWidth).toBeGreaterThanOrEqual(48);
    expect(back.minHeight).toBeGreaterThanOrEqual(48);
  });
});
