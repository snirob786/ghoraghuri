import { render, screen } from '@testing-library/react-native';
import { Money } from '../../src/ui/Money';

describe('Money', () => {
  it('renders owed amounts with real minus and "owes"', async () => {
    await render(<Money value={-105600} signed />);
    expect(screen.getByText(/−৳1,056/)).toBeTruthy();
    expect(screen.getByText(/owes/)).toBeTruthy();
  });
  it('renders positive amounts with plus and "gets"', async () => {
    await render(<Money value={450400} signed />);
    expect(screen.getByText(/\+৳4,504/)).toBeTruthy();
    expect(screen.getByText(/gets/)).toBeTruthy();
  });
  it('renders zero as even, and as settled only once the tour is settled', async () => {
    const view = await render(<Money value={0} signed />);
    expect(screen.getByText(/৳0/)).toBeTruthy();
    expect(screen.getByText(/even/)).toBeTruthy();
    expect(screen.queryByText(/settled/)).toBeNull();
    view.rerender(<Money value={0} signed settled />);
    expect(screen.getByText(/settled/)).toBeTruthy();
    expect(screen.queryByText(/[+−]৳/)).toBeNull();
  });
  it('unsigned shows only the absolute amount', async () => {
    await render(<Money value={-105600} />);
    expect(screen.getByText('৳1,056')).toBeTruthy();
    expect(screen.queryByText(/owes|gets|settled|even/)).toBeNull();
  });
  it('groups large numbers', async () => {
    await render(<Money value={2308000} />);
    expect(screen.getByText('৳23,080')).toBeTruthy();
  });
});

describe('Money accessibility', () => {
  it('speaks signed amounts without the minus sign', async () => {
    await render(<Money value={-105600} signed />);
    expect(screen.getByLabelText('owes 1,056 taka')).toBeTruthy();
  });
  it('speaks gets, even and settled', async () => {
    await render(<Money value={450400} signed />);
    expect(screen.getByLabelText('gets 4,504 taka')).toBeTruthy();
    await render(<Money value={0} signed />);
    expect(screen.getByLabelText('even')).toBeTruthy();
    await render(<Money value={0} signed settled />);
    expect(screen.getByLabelText('settled')).toBeTruthy();
  });
  it('accepts an explicit label', async () => {
    await render(<Money value={100} accessibilityLabel="one taka" />);
    expect(screen.getByLabelText('one taka')).toBeTruthy();
  });
});
