import { createSyncRunner } from '../../src/cloud/runner';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

it('many quick changes make one sync after the pause', async () => {
  const run = jest.fn(async () => {});
  const r = createSyncRunner(run, { debounceMs: 2000, pending: () => 0 });
  r.schedule();
  jest.advanceTimersByTime(1000);
  r.schedule();
  jest.advanceTimersByTime(1999);
  expect(run).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  await flush();
  expect(run).toHaveBeenCalledTimes(1);
});

it('never runs two syncs at once; a request during a sync runs once more after it', async () => {
  let finish!: () => void;
  const run = jest.fn(() => new Promise<void>((res) => { finish = res; }));
  const r = createSyncRunner(run, { debounceMs: 10, pending: () => 0 });
  const first = r.runNow();
  r.runNow();
  r.runNow();
  expect(run).toHaveBeenCalledTimes(1);
  finish();
  await first;
  await flush();
  expect(run).toHaveBeenCalledTimes(2);
  finish();
  await flush();
});

it('reports offline and what waits to upload, and tells listeners', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  let pending = 3;
  const run = jest.fn(async (): Promise<void> => { throw new Error('Network request failed'); });
  const r = createSyncRunner(run, { debounceMs: 10, pending: () => pending });
  const seen = jest.fn();
  r.subscribe(seen);
  await r.runNow();
  expect(r.status()).toEqual(expect.objectContaining({ offline: true, pending: 3 }));
  run.mockImplementation(async () => { pending = 0; });
  await r.runNow();
  expect(r.status()).toEqual(expect.objectContaining({ offline: false, pending: 0 }));
  expect(seen).toHaveBeenCalled();
});
