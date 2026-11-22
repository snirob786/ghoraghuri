import type { Paisa } from './types';

const BANGLA_ZERO = '০'.charCodeAt(0);

/** Bangla digits ০-৯ become ASCII 0-9, so a Bangla keyboard types amounts too. */
export const asciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - BANGLA_ZERO));

export function parseTaka(input: string): Paisa | null {
  const cleaned = asciiDigits(input).replace(/[৳,\s]/g, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const paisa = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return paisa > 0 ? paisa : null;
}

/** "1056" / "1100.50": plain digits for an input box or a payment app (no ৳, no commas). */
export function plainTaka(p: Paisa): string {
  const rem = p % 100;
  return `${Math.floor(p / 100)}${rem ? `.${String(rem).padStart(2, '0')}` : ''}`;
}

export function formatTaka(p: Paisa): string {
  if (p < 0) return `−${formatTaka(-p)}`;
  const taka = Math.floor(p / 100);
  const rem = p % 100;
  const grouped = String(taka).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `৳${grouped}${rem ? '.' + String(rem).padStart(2, '0') : ''}`;
}
