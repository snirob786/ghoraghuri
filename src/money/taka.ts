import type { Paisa } from './types';

export function parseTaka(input: string): Paisa | null {
  const cleaned = input.replace(/[৳,\s]/g, '');
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const paisa = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return paisa > 0 ? paisa : null;
}

export function formatTaka(p: Paisa): string {
  const taka = Math.floor(p / 100);
  const rem = p % 100;
  const grouped = String(taka).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `৳${grouped}${rem ? '.' + String(rem).padStart(2, '0') : ''}`;
}
