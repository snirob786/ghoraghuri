import { formatDateRange, formatDateTime } from '../../src/ui/formatDate';

describe('formatDateRange', () => {
  it('formats a single day, a same-year range and a cross-year range', () => {
    expect(formatDateRange('2025-12-11', null)).toBe('11 Dec 2025');
    expect(formatDateRange('2025-12-11', '2025-12-11')).toBe('11 Dec 2025');
    expect(formatDateRange('2025-12-11', '2025-12-14')).toBe('11 Dec – 14 Dec 2025');
    expect(formatDateRange('2025-11-30', '2025-12-02')).toBe('30 Nov – 2 Dec 2025');
    expect(formatDateRange('2025-12-30', '2026-01-02')).toBe('30 Dec 2025 – 2 Jan 2026');
  });
});

describe('formatDateTime', () => {
  it('formats a timestamp in local time with a 12-hour clock', () => {
    expect(formatDateTime(new Date(2026, 1, 1, 15, 5).toISOString())).toBe('1 Feb 2026, 3:05 PM');
    expect(formatDateTime(new Date(2026, 1, 1, 0, 30).toISOString())).toBe('1 Feb 2026, 12:30 AM');
    expect(formatDateTime(new Date(2026, 1, 1, 12, 0).toISOString())).toBe('1 Feb 2026, 12:00 PM');
    expect(formatDateTime('not a date')).toBe('not a date');
  });
});
