import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { BudgetSummary } from '../../src/ui/Summary';
import { rideFraction } from '../../src/ui/Rickshaw';

describe('how far the rickshaw has ridden', () => {
  it.each([
    [{ total: 2500000, spent: 520000, left: 1980000 }, 0.208],
    [{ total: 2500000, spent: 0, left: 2500000 }, 0],
    [{ total: 100000, spent: 150000, left: -50000 }, 1],
    [{ total: 0, spent: 5000, left: -5000 }, 0],
  ])('%j rides %d of the road', (budget, fraction) => {
    expect(rideFraction(budget)).toBeCloseTo(fraction, 3);
  });
});

describe('the budget road', () => {
  it('has a rickshaw on it once there is a budget, hidden from screen readers', async () => {
    await render(<BudgetSummary budget={{ total: 2500000, spent: 520000, left: 1980000 }} settled={false} />);
    const road = screen.getByTestId('rickshaw-road', { includeHiddenElements: true });
    expect(road.props.accessibilityElementsHidden).toBe(true);
    expect(screen.getByTestId('rickshaw', { includeHiddenElements: true })).toBeTruthy();
  });

  it('marks the overspend as its own stretch of road', async () => {
    await render(<BudgetSummary budget={{ total: 100000, spent: 150000, left: -50000 }} settled={false} />);
    const over = screen.getByTestId('road-over', { includeHiddenElements: true });
    expect(StyleSheet.flatten(over.props.style).width).toMatch(/^33\.33+\d*%$/);
  });

  it('has no overspend stretch within budget', async () => {
    await render(<BudgetSummary budget={{ total: 100000, spent: 50000, left: 50000 }} settled={false} />);
    expect(screen.queryByTestId('road-over', { includeHiddenElements: true })).toBeNull();
  });

  it('has no road without a budget', async () => {
    await render(<BudgetSummary budget={{ total: 0, spent: 5000, left: -5000 }} settled={false} />);
    expect(screen.queryByTestId('rickshaw-road', { includeHiddenElements: true })).toBeNull();
  });

  it('parks the rickshaw where it belongs at once when animations are off', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(<BudgetSummary budget={{ total: 1000, spent: 500, left: 500 }} settled={false} />);
    const road = screen.getByTestId('rickshaw-road', { includeHiddenElements: true });
    await act(async () => {
      road.props.onLayout({ nativeEvent: { layout: { width: 264, height: 60, x: 0, y: 0 } } });
    });
    const style = [screen.getByTestId('rickshaw', { includeHiddenElements: true }).props.style].flat(Infinity);
    const transform = style.find((s: any) => s && s.transform)?.transform ?? [];
    const x = transform.find((t: any) => 'translateX' in t)?.translateX;
    // Half of the 200px the rickshaw can travel (264 road − 64 rickshaw).
    expect(typeof x === 'number' ? x : x.__getValue()).toBe(100);
  });
});
