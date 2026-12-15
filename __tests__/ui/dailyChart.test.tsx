import { render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import { DailyChart } from '../../src/ui/Gist';

const days = [
  { date: '2026-11-25', out: 300000 },
  { date: '2026-11-28', out: 450000 },
  { date: '2026-12-03', out: 150000 },
  { date: '2026-12-11', out: 600000 },
  { date: '2026-12-12', out: 700000 },
  { date: '2026-12-13', out: 1234567 },
];

describe('Spending by day', () => {
  it('fits a short tour on screen, so no day hides off the edge', async () => {
    await render(<DailyChart days={days} startDay="2026-12-10" />);
    expect(screen.UNSAFE_queryAllByType(ScrollView)).toHaveLength(0);
    expect(screen.getByText('13 Dec')).toBeTruthy();
  });

  it('keeps the biggest day amount on one line', async () => {
    await render(<DailyChart days={days} startDay="2026-12-10" />);
    expect(screen.getByText('৳12,345.67').props.numberOfLines).toBe(1);
  });

  it('scrolls sideways, with a visible scroll bar, only when there are too many days to fit', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, out: 1000 * (i + 1) }));
    await render(<DailyChart days={many} startDay={null} />);
    const [scroll] = screen.UNSAFE_queryAllByType(ScrollView);
    expect(scroll.props.horizontal).toBe(true);
    expect(scroll.props.showsHorizontalScrollIndicator).toBe(true);
  });
});
