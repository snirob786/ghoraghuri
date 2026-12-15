import { addMonths, clampIso, expenseDateDefault, isWithin, monthGrid, setClock, shortDate, spokenDate } from '../../src/features/expenses/dates';

const days = (grid: (string | null)[][]) => grid.flat().filter((d): d is string => d !== null);

describe('monthGrid', () => {
  it('is always 6 rows of 7', () => {
    const g = monthGrid(2026, 11);
    expect(g).toHaveLength(6);
    g.forEach((row) => expect(row).toHaveLength(7));
  });

  it('places 1 Dec 2026 (a Tuesday) in the third column with a Sunday start', () => {
    const g = monthGrid(2026, 11);
    expect(g[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(days(g)).toHaveLength(31);
  });

  it('handles leap February 2028 (29 days, starts on a Tuesday)', () => {
    const d = days(monthGrid(2028, 1));
    expect(d).toHaveLength(29);
    expect(d[28]).toBe('2028-02-29');
    expect(monthGrid(2028, 1)[0].indexOf('2028-02-01')).toBe(2);
  });

  it('has 28 days in a non-leap February', () => {
    expect(days(monthGrid(2027, 1))).toHaveLength(28);
  });

  it('handles a month starting on Saturday (Aug 2026)', () => {
    const g = monthGrid(2026, 7);
    expect(g[0].indexOf('2026-08-01')).toBe(6);
    expect(g[0].slice(0, 6).every((c) => c === null)).toBe(true);
    expect(days(g)).toHaveLength(31);
  });

  it('supports weekStartsOn 6 (Saturday first)', () => {
    const g = monthGrid(2026, 7, 6);
    expect(g[0][0]).toBe('2026-08-01');
    const dec = monthGrid(2026, 11, 6);
    expect(dec[0].indexOf('2026-12-01')).toBe(3);
  });
});

describe('addMonths', () => {
  it('moves across year ends', () => {
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
    expect(addMonths('2026-03-10', 12)).toBe('2027-03-10');
  });
  it('clamps the day to the target month length', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  });
});

describe('clampIso / isWithin', () => {
  it('clamps to bounds', () => {
    expect(clampIso('2026-05-01', '2026-05-10', '2026-05-20')).toBe('2026-05-10');
    expect(clampIso('2026-06-01', '2026-05-10', '2026-05-20')).toBe('2026-05-20');
    expect(clampIso('2026-05-15', '2026-05-10', '2026-05-20')).toBe('2026-05-15');
    expect(clampIso('2026-05-15')).toBe('2026-05-15');
  });
  it('checks inclusive bounds', () => {
    expect(isWithin('2026-05-10', '2026-05-10', '2026-05-20')).toBe(true);
    expect(isWithin('2026-05-20', '2026-05-10', '2026-05-20')).toBe(true);
    expect(isWithin('2026-05-09', '2026-05-10', '2026-05-20')).toBe(false);
    expect(isWithin('2026-05-21', '2026-05-10', '2026-05-20')).toBe(false);
    expect(isWithin('2026-05-21')).toBe(true);
  });
});

describe('spokenDate / shortDate', () => {
  it('formats weekday and month names', () => {
    expect(spokenDate('2026-12-05')).toBe('Saturday 5 December 2026');
    expect(shortDate('2026-12-05')).toBe('Sat, 5 Dec 2026');
    expect(spokenDate('2026-05-10')).toBe('Sunday 10 May 2026');
  });
});

describe('expenseDateDefault', () => {
  afterEach(() => setClock());
  it('is today while the tour runs or has no end', () => {
    setClock(() => new Date(2026, 11, 11, 12));
    expect(expenseDateDefault('2026-12-13')).toBe('2026-12-11');
    expect(expenseDateDefault(null)).toBe('2026-12-11');
  });
  it('is the last day once the tour has ended, so a late entry lands inside the tour', () => {
    setClock(() => new Date(2026, 11, 20, 12));
    expect(expenseDateDefault('2026-12-13')).toBe('2026-12-13');
  });
});
