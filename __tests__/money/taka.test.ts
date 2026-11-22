import { formatTaka, parseTaka } from '../../src/money/taka';

describe('parseTaka', () => {
  it('parses valid amounts to paisa', () => {
    expect(parseTaka('1,100')).toBe(110000);
    expect(parseTaka('1100.5')).toBe(110050);
    expect(parseTaka('৳ 220')).toBe(22000);
  });

  it('rejects invalid input', () => {
    expect(parseTaka('')).toBeNull();
    expect(parseTaka('abc')).toBeNull();
    expect(parseTaka('10.999')).toBeNull();
    expect(parseTaka('-5')).toBeNull();
    expect(parseTaka('0')).toBeNull();
  });
});

describe('formatTaka', () => {
  it('formats paisa as taka', () => {
    expect(formatTaka(110000)).toBe('৳1,100');
    expect(formatTaka(110050)).toBe('৳1,100.50');
    expect(formatTaka(2308000)).toBe('৳23,080');
    expect(formatTaka(0)).toBe('৳0');
  });
});
