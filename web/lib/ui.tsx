import { categoryTotals } from '@core/money/categories';
import { formatTaka } from '@core/money/taka';
import type { Expense, Paisa } from '@core/money/types';
import { categoryPalette } from '@core/theme/tokens';

/** A balance: + gets money back (green), − owes (red). */
export const Balance = ({ p }: { p: Paisa }) =>
  p === 0 ? <span className="amt">even</span> : <span className={`amt ${p < 0 ? 'neg' : 'pos'}`}>{p < 0 ? formatTaka(p) : `+${formatTaka(p)}`}</span>;

export const nameIn = (members: { id: string; name: string }[]) => (id: string | null) => members.find((m) => m.id === id)?.name ?? 'Someone';

/** The spending bar: the legend carries the words, the colours only help. */
export function CategoryBar({ expenses }: { expenses: Expense[] }) {
  const cats = categoryTotals(expenses).filter((c) => c.total > 0);
  if (cats.length === 0) return null;
  const color = (i: number) => categoryPalette[i % categoryPalette.length];
  return (
    <>
      <div className="bar" aria-hidden="true">{cats.map((c, i) => <i key={c.category} style={{ flex: c.total, background: color(i) }} />)}</div>
      <ul className="legend">{cats.map((c, i) => <li key={c.category}><i style={{ background: color(i) }} />{c.category} {formatTaka(c.total)}</li>)}</ul>
    </>
  );
}
