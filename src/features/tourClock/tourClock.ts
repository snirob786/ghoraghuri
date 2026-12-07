import type {Tour} from '../../money/types';
import {formatDate, formatDateTime, formatTime} from '../../ui/formatDate';

export type TourClock = {
  kind: 'idle' | 'upcoming' | 'due' | 'running' | 'finished';
  headline: string;
  detail: string;
};

type Timed = Pick<
  Tour,
  'startDate' | 'endDate' | 'startTime' | 'startedAt' | 'stoppedAt'
>;

const MINUTE = 60_000;

/** "3d 4h 20m", with seconds when asked; leading zero units are dropped. */
function span(ms: number, seconds = true): string {
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  return [
    d ? `${d}d` : '',
    d || h ? `${h}h` : '',
    !seconds || d || h || m ? `${m}m` : '',
    seconds ? `${total % 60}s` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Time still to go, rounded up so a countdown never shows 0s before its moment. */
const until = (target: Date, now: Date) =>
  Math.ceil((target.getTime() - now.getTime()) / 1000) * 1000;

/** Midnight of a "YYYY-MM-DD" day in the phone's local time. */
function dayStart(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Where a tour stands in time: counting down, running or finished. */
export function tourClock(
  tour: Timed,
  now: Date,
  departure?: {departsAt: string; title: string} | null,
): TourClock {
  const {startDate, endDate, startTime, startedAt, stoppedAt} = tour;
  if (startedAt) {
    const started = `Started ${formatDateTime(startedAt)}`;
    if (stoppedAt) {
      const ran = Math.max(0, Date.parse(stoppedAt) - Date.parse(startedAt));
      return {
        kind: 'finished',
        headline: `Finished after ${span(ran, false)}`,
        detail: `${started} · ended ${formatDateTime(stoppedAt)}`,
      };
    }
    if (endDate) {
      const end = dayStart(endDate);
      end.setDate(end.getDate() + 1);
      const left = until(end, now);
      return {
        kind: 'running',
        headline: left > 0 ? `Ends in ${span(left)}` : 'Past the end date',
        detail: started,
      };
    }
    const first = new Date(startedAt).setHours(0, 0, 0, 0);
    // Rounded: a day with a clock change is not exactly 24 hours.
    const days = Math.round(
      (new Date(now).setHours(0, 0, 0, 0) - first) / (1440 * MINUTE),
    );
    return {kind: 'running', headline: `Day ${days + 1}`, detail: started};
  }

  // A time typed on the tour wins; otherwise the first transport out is when the journey starts.
  const from = !startTime && departure ? departure : null;
  const [day, time] = from ? from.departsAt.split('T') : [startDate, startTime];
  const target = dayStart(day);
  if (time) {
    const [h, m] = time.split(':').map(Number);
    target.setHours(h, m);
  }
  const when = time
    ? `${formatDate(day)}, ${formatTime(time)}`
    : formatDate(day);
  const detail = from ? `${when} · from ${from.title}` : when;
  const left = until(target, now);
  if (left > 0)
    return {kind: 'upcoming', headline: `Starts in ${span(left)}`, detail};
  const over = dayStart(endDate && endDate > day ? endDate : day);
  over.setDate(over.getDate() + 1);
  // A tour with no time, or whose days are behind, is history and not something overdue.
  return time && now < over
    ? {kind: 'due', headline: 'Start time passed', detail}
    : {kind: 'idle', headline: 'Not started', detail};
}
