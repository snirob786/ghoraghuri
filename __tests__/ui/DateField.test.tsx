import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { setClock } from '../../src/features/expenses/dates';
import { DateField } from '../../src/ui/DateField';

type Props = Partial<React.ComponentProps<typeof DateField>>;

function Harness({ initial = '2026-12-05', onChange, ...rest }: Props & { initial?: string | null; onChange?: (v: string | null) => void }) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <DateField
      label="Date"
      value={value}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
      {...rest}
    />
  );
}

const row = () => screen.getByRole('button', { name: /^Date, / });
const openIt = async () => fireEvent.press(row());
const WEEKDAYS = /^(Su|Mo|Tu|We|Th|Fr|Sa)$/;

beforeEach(() => setClock(() => new Date(2026, 11, 4, 12)));
afterEach(() => setClock());

describe('DateField collapsed', () => {
  it('shows the short date with a Today hint and an expanded=false state', async () => {
    await render(<Harness initial="2026-12-04" />);
    expect(screen.getByText('Fri, 4 Dec 2026 · Today')).toBeTruthy();
    expect(row().props.accessibilityLabel).toBe('Date, Friday 4 December 2026');
    expect(row().props.accessibilityState.expanded).toBe(false);
    expect(StyleSheet.flatten(row().props.style).minHeight).toBeGreaterThanOrEqual(48);
  });

  it('shows emptyText when null', async () => {
    await render(<Harness initial={null} optional emptyText="No end date" label="End date" />);
    expect(screen.getByText('No end date')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'End date, No end date' })).toBeTruthy();
  });

  it('does not show the grid until opened', async () => {
    await render(<Harness />);
    expect(screen.queryByLabelText('Saturday 5 December 2026')).toBeNull();
  });
});

describe('DateField expanded', () => {
  it('opens, then closes by tapping the row again', async () => {
    await render(<Harness />);
    await openIt();
    expect(row().props.accessibilityState.expanded).toBe(true);
    expect(screen.getByLabelText('Saturday 5 December 2026')).toBeTruthy();
    await openIt();
    expect(screen.queryByLabelText('Saturday 5 December 2026')).toBeNull();
  });

  it('picks a day in one tap: calls onChange with the ISO string and collapses', async () => {
    const onChange = jest.fn();
    await render(<Harness onChange={onChange} />);
    await openIt();
    await fireEvent.press(screen.getByLabelText('Sunday 20 December 2026'));
    expect(onChange).toHaveBeenCalledWith('2026-12-20');
    expect(screen.queryByLabelText('Sunday 20 December 2026')).toBeNull();
    expect(screen.getByText('Sun, 20 Dec 2026')).toBeTruthy();
  });

  it('marks the selected day (state) and today (label)', async () => {
    await render(<Harness />);
    await openIt();
    const sel = screen.getByLabelText('Saturday 5 December 2026');
    expect(sel.props.accessibilityState.selected).toBe(true);
    expect(sel.props.accessibilityRole).toBe('button');
    expect(screen.getByLabelText('Friday 4 December 2026, today')).toBeTruthy();
    expect(screen.getByLabelText('Sunday 6 December 2026').props.accessibilityState.selected).toBe(false);
  });

  it('opens on the value month, or today when empty', async () => {
    await render(<Harness initial="2027-02-14" />);
    await openIt();
    expect(screen.getByText('February 2027')).toBeTruthy();
    await screen.unmount();
    await render(<Harness initial={null} optional />);
    await openIt();
    expect(screen.getByText('December 2026')).toBeTruthy();
  });

  it('disables days outside min/max and they do not select', async () => {
    const onChange = jest.fn();
    await render(<Harness initial="2026-12-10" min="2026-12-08" max="2026-12-20" onChange={onChange} />);
    await openIt();
    const before = screen.getByLabelText('Monday 7 December 2026');
    const after = screen.getByLabelText('Tuesday 22 December 2026');
    expect(before.props.accessibilityState.disabled).toBe(true);
    expect(after.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(before);
    await fireEvent.press(after);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Tuesday 8 December 2026').props.accessibilityState.disabled).toBe(false);
    expect(screen.getByLabelText('Sunday 20 December 2026').props.accessibilityState.disabled).toBe(false);
  });

  it('an end before the start cannot be picked (min = start)', async () => {
    const onChange = jest.fn();
    await render(<Harness initial={null} optional emptyText="No end date" min="2026-12-20" label="End date" onChange={onChange} />);
    await fireEvent.press(screen.getByRole('button', { name: 'End date, No end date' }));
    await fireEvent.press(screen.getByLabelText("Monday 7 December 2026"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clamps the initial month into min/max', async () => {
    await render(<Harness initial={null} optional min="2027-03-01" />);
    await openIt();
    expect(screen.getByText('March 2027')).toBeTruthy();
  });

  it('navigates months with the arrows, across year ends, and announces politely', async () => {
    await render(<Harness initial="2026-12-05" />);
    await openIt();
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('January 2027')).toBeTruthy();
    expect(screen.getByLabelText('Friday 1 January 2027')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('November 2026')).toBeTruthy();
    expect(screen.getByRole('header', { name: /November 2026/ }).props.accessibilityLiveRegion).toBe('polite');
  });

  it('disables the arrows at the bounds', async () => {
    await render(<Harness initial="2026-12-10" min="2026-12-01" max="2026-12-31" />);
    await openIt();
    expect(screen.getByRole('button', { name: 'Previous month' }).props.accessibilityState.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Next month' }).props.accessibilityState.disabled).toBe(true);
  });

  it('switches to the month/year view and picks a month', async () => {
    await render(<Harness initial="2026-12-05" />);
    await openIt();
    await fireEvent.press(screen.getByRole('header', { name: /December 2026/ }));
    expect(screen.getByText('2026')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Next year' }));
    expect(screen.getByText('2027')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'March 2027' }));
    expect(screen.getByText('March 2027')).toBeTruthy();
    expect(screen.getByLabelText('Monday 1 March 2027')).toBeTruthy();
  });

  it('week starts on Sunday by default and Saturday when asked', async () => {
    await render(<Harness />);
    await openIt();
    expect(screen.getAllByText(WEEKDAYS).map((n) => n.props.children)).toEqual(['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']);
    await screen.unmount();
    await render(<Harness weekStartsOn={6} />);
    await openIt();
    expect(screen.getAllByText(WEEKDAYS).map((n) => n.props.children)).toEqual(['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr']);
  });

  it('footer Today picks today from the injected clock', async () => {
    const onChange = jest.fn();
    await render(<Harness initial="2026-06-01" onChange={onChange} />);
    await openIt();
    await fireEvent.press(screen.getByRole('button', { name: 'Pick today' }));
    expect(onChange).toHaveBeenCalledWith('2026-12-04');
  });

  it('optional: the footer clears the date', async () => {
    const onChange = jest.fn();
    await render(<Harness optional emptyText="No end date" onChange={onChange} />);
    await openIt();
    await fireEvent.press(screen.getByRole('button', { name: 'Clear date' }));
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.getByText('No end date')).toBeTruthy();
  });

  it('non-optional: there is no clear action', async () => {
    await render(<Harness />);
    await openIt();
    expect(screen.queryByRole('button', { name: 'Clear date' })).toBeNull();
  });

  it('is controllable: open prop and onOpenChange', async () => {
    const onOpenChange = jest.fn();
    await render(<DateField label="Date" value="2026-12-05" onChange={() => {}} open={false} onOpenChange={onOpenChange} />);
    await fireEvent.press(row());
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByLabelText('Saturday 5 December 2026')).toBeNull();
  });
});

describe('DateField shortcuts', () => {
  it('Today and Yesterday chips use the injected clock', async () => {
    const onChange = jest.fn();
    await render(<Harness shortcuts={['today', 'yesterday']} onChange={onChange} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Yesterday' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-12-03');
    await fireEvent.press(screen.getByRole('button', { name: 'Today' }));
    expect(onChange).toHaveBeenLastCalledWith('2026-12-04');
    expect(screen.getByRole('button', { name: 'Today' }).props.accessibilityState.selected).toBe(true);
  });

  it('chips respect max', async () => {
    const onChange = jest.fn();
    await render(<Harness shortcuts={['today']} max="2026-12-01" onChange={onChange} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Today' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders no chips without the prop', async () => {
    await render(<Harness />);
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
  });
});

it.each(['11/12/2025', '2026-02-31', 'yesterday'])('shows no date instead of crashing on a stored %s', async (bad) => {
  await render(<DateField label="Start date" value={bad} onChange={() => {}} />);
  expect(screen.getByText('No date')).toBeTruthy();
});
