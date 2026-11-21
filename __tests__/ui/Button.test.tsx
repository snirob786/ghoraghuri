import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Button } from '../../src/ui/Button';
import { ListRow } from '../../src/ui/ListRow';

describe('Button', () => {
  it('has min height 48 and dark text on the primary variant', async () => {
    const onPress = jest.fn();
    await render(<Button title="Settle up" onPress={onPress} />);
    const btn = screen.getByRole('button');
    expect(StyleSheet.flatten(btn.props.style).minHeight).toBe(48);
    expect(StyleSheet.flatten(screen.getByText('Settle up').props.style).color).toBe('#241500');
    await fireEvent.press(btn);
    expect(onPress).toHaveBeenCalled();
  });
});

describe('ListRow', () => {
  it('calls onPress', async () => {
    const onPress = jest.fn();
    await render(<ListRow title="Bandarban Tour" subtitle="11 Dec" onPress={onPress} />);
    await fireEvent.press(screen.getByText('Bandarban Tour'));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('accessibilityLabel props', () => {
  it('Button and ListRow expose a custom label', async () => {
    await render(
      <>
        <Button title="+" onPress={() => {}} accessibilityLabel="Add expense" />
        <ListRow title="Row" onPress={() => {}} accessibilityLabel="Open Row" />
      </>,
    );
    expect(screen.getByLabelText('Add expense')).toBeTruthy();
    expect(screen.getByLabelText('Open Row')).toBeTruthy();
  });
});
