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

/** "21:30" -> "9:30 PM". */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "2026-02-01T09:05:00.000Z" -> "1 Feb 2026, 3:05 PM" in the phone's local time; unparseable input is returned unchanged. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const h = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h % 12 || 12}:${minutes} ${h < 12 ? 'AM' : 'PM'}`;
}
