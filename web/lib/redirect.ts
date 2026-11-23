/**
 * A same-site path to go to after sign-in, or '/'. Browsers read "\" as "/", so "/\evil.com" would leave the site:
 * backslashes and control characters are refused, and the result must resolve to this very origin.
 */
export function safeNext(next: string | null, origin: string): string {
  // eslint-disable-next-line no-control-regex
  if (!next || !next.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(next)) return '/';
  try {
    const url = new URL(next, origin);
    // Check the resolved path too: "/..//evil.com" resolves to "//evil.com", another site to the browser.
    const path = url.pathname + url.search + url.hash;
    return url.origin === origin && !path.startsWith('//') ? path : '/';
  } catch {
    return '/';
  }
}
