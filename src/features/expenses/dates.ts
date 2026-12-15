import { formatDate } from '../../ui/formatDate';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

let clock: () => Date = () => new Date();
/** Swap the clock (tests); call with no argument to restore the real one. */
export function setClock(fn?: () => Date): void {
  clock = fn ?? (() => new Date());
}

export const now = (): Date => clock();

export function todayIso(): string {
  return isoOf(clock());
}

/** A new expense's date: today, or the tour's last day once it has ended, so a late entry still falls inside the tour. */
export function expenseDateDefault(endDate: string | null): string {
  const today = todayIso();
  return endDate && today > endDate ? endDate : today;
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

// ---- Calendar helpers (pure; all arithmetic in UTC so a timezone offset never shifts a day) ----

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const monthName = (month0: number): string => MONTH_NAMES[month0];

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number);
  return [y, m - 1, d];
}
const daysInMonth = (year: number, month0: number) => new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
const make = (year: number, month0: number, day: number) =>
  `${String(year).padStart(4, '0')}-${pad(month0 + 1)}-${pad(day)}`;

/** 6 rows x 7 columns of ISO dates for the month; null for cells outside it. */
export function monthGrid(year: number, month0: number, weekStartsOn: 0 | 6 = 0): (string | null)[][] {
  const lead = (new Date(Date.UTC(year, month0, 1)).getUTCDay() - weekStartsOn + 7) % 7;
  const total = daysInMonth(year, month0);
  const rows: (string | null)[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: (string | null)[] = [];
    for (let c = 0; c < 7; c++) {
      const day = r * 7 + c - lead + 1;
      row.push(day >= 1 && day <= total ? make(year, month0, day) : null);
    }
    rows.push(row);
  }
  return rows;
}

/** Shift by whole months, clamping the day to the target month ("31 Jan" + 1 -> "28 Feb"). */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = parts(iso);
  const index = y * 12 + m + n;
  const year = Math.floor(index / 12);
  const month0 = index - year * 12;
  return make(year, month0, Math.min(d, daysInMonth(year, month0)));
}

export function clampIso(iso: string, min?: string, max?: string): string {
  if (min && iso < min) return min;
  if (max && iso > max) return max;
  return iso;
}

export function isWithin(iso: string, min?: string, max?: string): boolean {
  return (!min || iso >= min) && (!max || iso <= max);
}

function weekdayOf(iso: string): number {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m, d)).getUTCDay();
}

/** "Saturday 5 December 2026" */
export function spokenDate(iso: string): string {
  const [y, m, d] = parts(iso);
  return `${WEEKDAY_NAMES[weekdayOf(iso)]} ${d} ${MONTH_NAMES[m]} ${y}`;
}

/** "Sat, 5 Dec 2026" */
export function shortDate(iso: string): string {
  const [y, m, d] = parts(iso);
  return `${WEEKDAY_NAMES[weekdayOf(iso)].slice(0, 3)}, ${d} ${MONTH_NAMES[m].slice(0, 3)} ${y}`;
}

/** Yesterday per the injectable clock. */
export function yesterdayOf(today: string): string {
  const [y, m, d] = parts(today);
  return isoOfUtc(new Date(Date.UTC(y, m, d - 1)));
}
const isoOfUtc = (d: Date) => make(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
