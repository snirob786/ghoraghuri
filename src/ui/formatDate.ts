const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-11" -> "11 Dec 2026"; anything unparseable is returned unchanged. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** "11 Dec 2025" for one day; "11 Dec – 14 Dec 2025" for a range in one year; full dates when the years differ. */
export function formatDateRange(start: string, end: string | null): string {
  if (!end || end === start) return formatDate(start);
  const a = formatDate(start);
  const b = formatDate(end);
  if (start.slice(0, 4) === end.slice(0, 4) && a.endsWith(start.slice(0, 4))) return `${a.slice(0, -5)} – ${b}`;
  return `${a} – ${b}`;
}
