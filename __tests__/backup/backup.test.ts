import { BackupError, exportAll, importAll } from '../../src/backup/backup';
import { computeBalances } from '../../src/money/balances';
import { setupApp, seedBandarban, type TestApp } from '../helpers/appDb';

const twoDbs = async () => ({ a: await setupApp(), b: await setupApp() });

const balancesOf = (app: TestApp, tourId: string) =>
  computeBalances(app.repo.listMembers(tourId), app.repo.listExpenses(tourId), app.repo.listTransfers(tourId));

const counts = (app: TestApp) =>
  ['tours', 'members', 'expenses', 'transfers', 'activity'].map((t) => app.db.all<{ c: number }>(`SELECT COUNT(*) AS c FROM ${t}`)[0].c);

describe('backup export and import', () => {
  it('exports a versioned document with an injected clock', async () => {
    const { a } = await twoDbs();
    seedBandarban(a.service);
    const doc = JSON.parse(exportAll(a.db, () => '2026-03-01T10:00:00.000Z'));
    expect(doc.version).toBe(1);
    expect(doc.exportedAt).toBe('2026-03-01T10:00:00.000Z');
    expect(doc.tours).toHaveLength(1);
    expect(typeof doc.expenses[0].shares).toBe('object');
    expect(typeof doc.members[0].isOwner).toBe('boolean');
  });

  it('round-trips into a fresh db with identical balances and activity', async () => {
    const { a, b } = await twoDbs();
    const tour = seedBandarban(a.service);
    const result = importAll(b.db, exportAll(a.db));
    expect(result).toEqual({ tours: 1, skipped: 0 });
    expect(balancesOf(b, tour.id)).toEqual(balancesOf(a, tour.id));
    expect(b.repo.listActivity(tour.id)).toEqual(a.repo.listActivity(tour.id));
    expect(b.repo.listMembers(tour.id)).toEqual(a.repo.listMembers(tour.id));
    expect(b.repo.listExpenses(tour.id)).toEqual(a.repo.listExpenses(tour.id));
    expect(b.repo.listTransfers(tour.id)).toEqual(a.repo.listTransfers(tour.id));
    expect(b.repo.listTours()).toEqual(a.repo.listTours());
  });

  it('does not log imported records again', async () => {
    const { a, b } = await twoDbs();
    seedBandarban(a.service);
    importAll(b.db, exportAll(a.db));
    expect(counts(b)).toEqual(counts(a));
  });

  it('keeps Bangla names unchanged', async () => {
    const { a, b } = await twoDbs();
    const tour = a.service.startTour('বান্দরবান ভ্রমণ', 'নিরব', '2026-01-01');
    const friend = a.service.addMember(tour.id, 'সাগর দা', true);
    a.service.addExpense({
      tourId: tour.id, title: 'দুপুরের খাবার', category: 'Food', amount: 120000,
      payerId: friend.id, sharedBy: a.service.tourSummary(tour.id).members.map((m) => m.id), date: '2026-01-02',
    });
    importAll(b.db, exportAll(a.db));
    expect(b.repo.getTour(tour.id)?.name).toBe('বান্দরবান ভ্রমণ');
    expect(b.repo.listMembers(tour.id).map((m) => m.name)).toEqual(['নিরব', 'সাগর দা']);
    expect(b.repo.listExpenses(tour.id)[0].title).toBe('দুপুরের খাবার');
  });

  it('rejects malformed JSON with a readable error and changes nothing', async () => {
    const { b } = await twoDbs();
    expect(() => importAll(b.db, '{not json')).toThrow(BackupError);
    expect(() => importAll(b.db, '{not json')).toThrow(/not a valid backup/i);
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  it('rejects an unknown version and changes nothing', async () => {
    const { a, b } = await twoDbs();
    seedBandarban(a.service);
    const doc = JSON.parse(exportAll(a.db));
    doc.version = 2;
    expect(() => importAll(b.db, JSON.stringify(doc))).toThrow(BackupError);
    expect(() => importAll(b.db, JSON.stringify(doc))).toThrow(/version/i);
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  it.each([
    ['a non-integer amount', (d: any) => { d.expenses[1].amount = 10.5; }],
    ['a missing id', (d: any) => { delete d.members[2].id; }],
    ['an unknown transfer kind', (d: any) => { d.transfers[0].kind = 'gift'; }],
    ['an expense for an unknown tour', (d: any) => { d.expenses[0].tourId = 'nope'; }],
    ['a share that is not an integer', (d: any) => { d.expenses[0].shares = { x: 1.5 }; }],
    ['a non-boolean flag', (d: any) => { d.members[0].isOwner = 'yes'; }],
  ])('writes nothing when a record has %s', async (_name, tamper) => {
    const { a, b } = await twoDbs();
    a.service.startTour('Other', 'Nirob', '2025-01-01');
    seedBandarban(a.service);
    const doc = JSON.parse(exportAll(a.db));
    tamper(doc);
    expect(() => importAll(b.db, JSON.stringify(doc))).toThrow(BackupError);
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  it('skips a tour that already exists and never overwrites it', async () => {
    const { a, b } = await twoDbs();
    const tour = seedBandarban(a.service);
    importAll(b.db, exportAll(a.db));
    b.service.addMember(tour.id, 'Extra Person', false);
    const before = counts(b);
    const doc = JSON.parse(exportAll(a.db));
    doc.tours[0].name = 'Changed in the file';
    const result = importAll(b.db, JSON.stringify(doc));
    expect(result).toEqual({ tours: 0, skipped: 1 });
    expect(b.repo.getTour(tour.id)?.name).toBe('Bandarban');
    expect(b.repo.listMembers(tour.id).some((m) => m.name === 'Extra Person')).toBe(true);
    expect(counts(b)).toEqual(before);
  });

  it('imports only the new tours from a mixed file', async () => {
    const { a, b } = await twoDbs();
    const first = a.service.startTour('First', 'Nirob', '2026-01-01');
    importAll(b.db, exportAll(a.db));
    const second = a.service.startTour('Second', 'Nirob', '2026-02-01');
    expect(importAll(b.db, exportAll(a.db))).toEqual({ tours: 1, skipped: 1 });
    expect(b.repo.listTours().map((t) => t.id).sort()).toEqual([first.id, second.id].sort());
  });

  it('re-importing the same file skips everything', async () => {
    const { a, b } = await twoDbs();
    seedBandarban(a.service);
    const json = exportAll(a.db);
    importAll(b.db, json);
    const before = counts(b);
    expect(importAll(b.db, json)).toEqual({ tours: 0, skipped: 1 });
    expect(counts(b)).toEqual(before);
  });
});
