import { formatDateRange } from '../../src/ui/formatDate';

describe('formatDateRange', () => {
  it('formats a single day, a same-year range and a cross-year range', () => {
    expect(formatDateRange('2025-12-11', null)).toBe('11 Dec 2025');
    expect(formatDateRange('2025-12-11', '2025-12-11')).toBe('11 Dec 2025');
    expect(formatDateRange('2025-12-11', '2025-12-14')).toBe('11 Dec – 14 Dec 2025');
    expect(formatDateRange('2025-11-30', '2025-12-02')).toBe('30 Nov – 2 Dec 2025');
    expect(formatDateRange('2025-12-30', '2026-01-02')).toBe('30 Dec 2025 – 2 Jan 2026');
  });
});
