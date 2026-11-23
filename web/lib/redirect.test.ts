import { describe, expect, it } from 'vitest';
import { safeNext } from './redirect';

const origin = 'https://ghoraghuri.vercel.app';

describe('where to go after sign-in', () => {
  it('keeps a path on this site, with its query and hash', () => {
    expect(safeNext('/tour/x', origin)).toBe('/tour/x');
    expect(safeNext('/j/abc?pick=m1#top', origin)).toBe('/j/abc?pick=m1#top');
  });

  it.each([
    ['//evil.com'],
    ['/\\evil.com'], // what URLSearchParams gives for /%5Cevil.com; browsers read \ as /
    ['\\\\evil.com'],
    ['https://evil.com'],
    ['/\tevil'],
    ['javascript:alert(1)'],
    ['evil.com'],
    ['/..//evil.com'], // resolves to //evil.com, which a browser reads as another site
    ['/a/../..//evil.com'],
    ['/.//evil.com'],
  ])('sends %j home instead of off-site', (next) => {
    expect(safeNext(next, origin)).toBe('/');
  });

  it('leaves an encoded backslash encoded, so it stays a path here', () => {
    expect(safeNext('/%5Cevil.com', origin)).toBe('/%5Cevil.com');
  });

  it('goes home when there is nothing', () => {
    expect(safeNext(null, origin)).toBe('/');
    expect(safeNext('', origin)).toBe('/');
  });
});
