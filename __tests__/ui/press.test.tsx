import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { PayerPicker } from '../../src/features/expenses/pickers';
import { SplitSection } from '../../src/features/expenses/SplitSection';
import { Button } from '../../src/ui/Button';
import { Chip } from '../../src/ui/Chip';
import { ListRow } from '../../src/ui/ListRow';
import { PRESSED_OPACITY } from '../../src/ui/press';

type Host = { props: { onResponderGrant: (e: unknown) => void; style: unknown } };

/** Starts a touch on a Pressable, as the responder system would, without releasing it. */
async function pressIn(el: Host) {
  await act(async () => {
    el.props.onResponderGrant({
      nativeEvent: { timestamp: 1, pageX: 0, pageY: 0, locationX: 0, locationY: 0 },
      persist() {},
      currentTarget: { measure() {} },
      dispatchConfig: { registrationName: 'onResponderGrant' },
    });
  });
}

const opacity = (el: Host) => (StyleSheet.flatten(el.props.style as never) as { opacity?: number } | undefined)?.opacity;

const people = [
  { id: 'a', name: 'Ayon' },
  { id: 'd', name: 'Dip' },
];

describe('pressed feedback', () => {
  it.each([
    ['Button', () => <Button title="Save" onPress={() => {}} />, 'Save'],
    ['Chip', () => <Chip label="Food" onPress={() => {}} />, 'Food'],
    ['ListRow', () => <ListRow title="Backup" accessibilityLabel="Backup" onPress={() => {}} />, 'Backup'],
    ['payer avatar', () => <PayerPicker people={people} payerId="" onPick={() => {}} />, 'Paid by Ayon'],
  ])('%s dims while pressed', async (_name, make, label) => {
    await render(make());
    const el = screen.getByRole('button', { name: label }) as unknown as Host;
    expect(opacity(el)).toBeUndefined();
    await pressIn(el);
    expect(opacity(screen.getByRole('button', { name: label }) as unknown as Host)).toBe(PRESSED_OPACITY);
  });

  it('split rows dim while pressed', async () => {
    await render(
      <SplitSection
        people={people}
        sharedIds={['a']}
        onToggle={() => {}}
        custom={false}
        onCustom={() => {}}
        equal={null}
        customText={{}}
        onCustomText={() => {}}
        difference={null}
        invalidShare={false}
        total={null}
      />,
    );
    const el = screen.getByRole('checkbox', { name: 'Split with Dip' }) as unknown as Host;
    await pressIn(el);
    expect(opacity(screen.getByRole('checkbox', { name: 'Split with Dip' }) as unknown as Host)).toBe(PRESSED_OPACITY);
  });
});
