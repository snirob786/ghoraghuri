import { formatTaka, parseTaka, plainTaka } from '../../src/money/taka';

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

describe('parseTaka with Bangla digits', () => {
  it('reads Bangla digits the same as ASCII ones', () => {
    expect(parseTaka('১২০')).toBe(12000);
    expect(parseTaka('১,১০০')).toBe(110000);
    expect(parseTaka('৳ ৯৯.৫০')).toBe(9950);
    expect(parseTaka('১2০')).toBe(12000);
  });

  it('still rejects zero and bad input written in Bangla digits', () => {
    expect(parseTaka('০')).toBeNull();
    expect(parseTaka('১০.৯৯৯')).toBeNull();
  });
});

describe('plainTaka', () => {
  it('writes paisa as digits a payment app accepts, with no symbol or commas', () => {
    expect(plainTaka(105600)).toBe('1056');
    expect(plainTaka(110050)).toBe('1100.50');
    expect(plainTaka(5)).toBe('0.05');
    expect(parseTaka(plainTaka(123456))).toBe(123456);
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
