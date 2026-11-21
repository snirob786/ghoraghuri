import { formatDate } from '../../ui/formatDate';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

let clock: () => Date = () => new Date();
/** Swap the clock (tests); call with no argument to restore the real one. */
export function setClock(fn?: () => Date): void {
  clock = fn ?? (() => new Date());
}

export function todayIso(): string {
  return isoOf(clock());
}

function yesterdayIso(): string {
  const d = clock();
  d.setDate(d.getDate() - 1);
  return isoOf(d);
}

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** "Today", "Yesterday", otherwise "11 Dec 2026". */
export function dayLabel(date: string): string {
  if (date === todayIso()) return 'Today';
  if (date === yesterdayIso()) return 'Yesterday';
  return formatDate(date);
}
