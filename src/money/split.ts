import type { Paisa } from './types';

export function equalSplit(amount: Paisa, memberIds: string[]): Record<string, Paisa> {
  if (!Number.isInteger(amount)) throw new Error('Amount must be an integer number of paisa');
  if (amount <= 0) throw new Error('Amount must be positive');
  if (memberIds.length === 0) throw new Error('Split needs at least one member');
  if (new Set(memberIds).size !== memberIds.length) throw new Error('Duplicate member ids in split');

  const base = Math.floor(amount / memberIds.length);
  const remainder = amount - base * memberIds.length;
  const result: Record<string, Paisa> = {};
  memberIds.forEach((id, i) => {
    result[id] = base + (i < remainder ? 1 : 0);
  });
  return result;
}

export function checkCustomSplit(
  amount: Paisa,
  shares: Record<string, Paisa>,
): { ok: true } | { ok: false; difference: Paisa } {
  const values = Object.values(shares);
  if (!Number.isSafeInteger(amount) || values.some((v) => !Number.isSafeInteger(v) || v < 0)) {
    const valid = Number.isSafeInteger(amount) && values.every((v) => Number.isSafeInteger(v));
    return { ok: false, difference: valid ? amount - values.reduce((sum, v) => sum + v, 0) : 0 };
  }
  const difference = amount - values.reduce((sum, v) => sum + v, 0);
  return difference === 0 ? { ok: true } : { ok: false, difference };
}
