import {tourClock} from '../../src/features/tourClock/tourClock';

// Local times (no Z), so the expectations hold in any timezone.
const at = (iso: string) => new Date(iso);
const trip = {
  startDate: '2026-12-11',
  endDate: '2026-12-13',
  startTime: '09:00',
};

describe('tourClock before the start', () => {
  it('counts down in days, hours and minutes to the start date and time', () => {
    const c = tourClock(trip, at('2026-12-08T04:40:00'));
    expect(c).toEqual({
      kind: 'upcoming',
      headline: 'Starts in 3d 4h 20m 0s',
      detail: '11 Dec 2026, 9:00 AM',
    });
  });

  it('drops empty leading units and never shows 0s before the start', () => {
    expect(tourClock(trip, at('2026-12-11T07:00:00')).headline).toBe(
      'Starts in 2h 0m 0s',
    );
    expect(tourClock(trip, at('2026-12-11T08:59:30')).headline).toBe(
      'Starts in 30s',
    );
  });

  it('says the start time has passed once it has', () => {
    expect(tourClock(trip, at('2026-12-11T09:00:00'))).toMatchObject({
      kind: 'due',
      headline: 'Start time passed',
    });
  });

  it('counts to midnight for a tour saved before start times existed', () => {
    const c = tourClock(
      {startDate: '2026-12-11', endDate: null},
      at('2026-12-10T22:00:00'),
    );
    expect(c).toEqual({
      kind: 'upcoming',
      headline: 'Starts in 2h 0m 0s',
      detail: '11 Dec 2026',
    });
  });

  it('calls an old tour with no time and a past date simply not started', () => {
    expect(
      tourClock(
        {startDate: '2026-01-01', endDate: null},
        at('2026-12-10T10:00:00'),
      ),
    ).toMatchObject({kind: 'idle', headline: 'Not started'});
  });
});

describe('tourClock while running and after', () => {
  const started = {...trip, startedAt: at('2026-12-11T09:07:00').toISOString()};

  it('shows time left until the end of the end date', () => {
    const c = tourClock(started, at('2026-12-12T22:00:00'));
    expect(c).toEqual({
      kind: 'running',
      headline: 'Ends in 1d 2h 0m 0s',
      detail: 'Started 11 Dec 2026, 9:07 AM',
    });
  });

  it('says when the end date is behind', () => {
    expect(tourClock(started, at('2026-12-14T00:00:00')).headline).toBe(
      'Past the end date',
    );
  });

  it('counts the day of the trip when there is no end date', () => {
    expect(
      tourClock({...started, endDate: null}, at('2026-12-12T00:05:00'))
        .headline,
    ).toBe('Day 2');
  });

  it('shows a stopped tour as finished with how long it ran', () => {
    const c = tourClock(
      {...started, stoppedAt: at('2026-12-13T11:07:00').toISOString()},
      at('2026-12-20T00:00:00'),
    );
    expect(c).toEqual({
      kind: 'finished',
      headline: 'Finished after 2d 2h 0m',
      detail: 'Started 11 Dec 2026, 9:07 AM · ended 13 Dec 2026, 11:07 AM',
    });
  });
});

describe('tourClock with a transport departure', () => {
  const bus = {departsAt: '2026-12-10T23:00', title: 'Bus'};
  const now = at('2026-12-10T21:00:00');

  it('counts to the departure, and says where it came from, when the tour has no time', () => {
    expect(
      tourClock({startDate: '2026-12-11', endDate: null}, now, bus),
    ).toEqual({
      kind: 'upcoming',
      headline: 'Starts in 2h 0m 0s',
      detail: '10 Dec 2026, 11:00 PM · from Bus',
    });
  });

  it('keeps the time typed on the tour over a departure', () => {
    expect(tourClock(trip, now, bus).detail).toBe('11 Dec 2026, 9:00 AM');
  });
});

it('stops calling a tour overdue once its days are over', () => {
  expect(tourClock(trip, at('2026-12-13T23:00:00')).kind).toBe('due');
  expect(tourClock(trip, at('2026-12-14T00:00:00')).kind).toBe('idle');
});
