import { equalSplit, checkCustomSplit } from '../../src/money/split';

describe('equalSplit', () => {
  it('splits evenly when divisible', () => {
    const r = equalSplit(110000, ['a', 'b', 'c', 'd', 'e']);
    expect(Object.values(r)).toEqual([22000, 22000, 22000, 22000, 22000]);
  });

  it('gives remainder paisa to the earliest ids and is deterministic', () => {
    const r = equalSplit(100000, ['a', 'b', 'c']);
    expect(r).toEqual({ a: 33334, b: 33333, c: 33333 });
    expect(Object.values(r).reduce((s, v) => s + v, 0)).toBe(100000);
    expect(equalSplit(100000, ['a', 'b', 'c'])).toEqual(r);
  });

  it('throws on empty id list', () => {
    expect(() => equalSplit(100, [])).toThrow(/at least one/i);
  });

  it('throws on non-positive amount', () => {
    expect(() => equalSplit(0, ['a'])).toThrow(/positive/i);
    expect(() => equalSplit(-5, ['a'])).toThrow(/positive/i);
  });

  it('throws on non-integer amount', () => {
    expect(() => equalSplit(10.5, ['a'])).toThrow(/integer/i);
  });

  it('gives 2 paisa across 5 ids as 1,1,0,0,0', () => {
    const r = equalSplit(2, ['a', 'b', 'c', 'd', 'e']);
    expect(Object.values(r)).toEqual([1, 1, 0, 0, 0]);
  });

  it('throws on duplicate ids', () => {
    expect(() => equalSplit(100, ['a', 'a'])).toThrow(/duplicate/i);
  });
});

describe('checkCustomSplit', () => {
  it('reports shortfall', () => {
    expect(checkCustomSplit(1000, { a: 600, b: 300 })).toEqual({ ok: false, difference: 100 });
  });
  it('accepts exact sum', () => {
    expect(checkCustomSplit(1000, { a: 600, b: 400 })).toEqual({ ok: true });
  });
  it('rejects negative share', () => {
    expect(checkCustomSplit(1000, { a: 1100, b: -100 }).ok).toBe(false);
  });
  it('rejects non-integer shares', () => {
    expect(checkCustomSplit(1000, { a: 500.5, b: 499.5 }).ok).toBe(false);
  });
  it('rejects NaN share with a finite difference', () => {
    const r = checkCustomSplit(1000, { a: NaN, b: 500 });
    expect(r.ok).toBe(false);
    expect(Number.isFinite((r as { difference: number }).difference)).toBe(true);
  });
  it('rejects NaN or non-integer amount with a finite difference', () => {
    for (const amt of [NaN, 10.5]) {
      const r = checkCustomSplit(amt, { a: 5 });
      expect(r.ok).toBe(false);
      expect((r as { difference: number }).difference).toBe(0);
    }
  });
});
