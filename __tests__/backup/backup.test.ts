import {BackupError, exportAll, importAll} from '../../src/backup/backup';
import {computeBalances} from '../../src/money/balances';
import {setupApp, seedBandarban, type TestApp} from '../helpers/appDb';

const twoDbs = async () => ({a: await setupApp(), b: await setupApp()});

const balancesOf = (app: TestApp, tourId: string) =>
  computeBalances(
    app.repo.listMembers(tourId),
    app.repo.listExpenses(tourId),
    app.repo.listTransfers(tourId),
  );

const counts = (app: TestApp) =>
  ['tours', 'members', 'expenses', 'transfers', 'activity'].map(
    t => app.db.all<{c: number}>(`SELECT COUNT(*) AS c FROM ${t}`)[0].c,
  );

describe('backup export and import', () => {
  it('exports a versioned document with an injected clock', async () => {
    const {a} = await twoDbs();
    seedBandarban(a.service);
    const doc = JSON.parse(exportAll(a.db, () => '2026-03-01T10:00:00.000Z'));
    expect(doc.version).toBe(6);
    expect(doc.exportedAt).toBe('2026-03-01T10:00:00.000Z');
    expect(doc.tours).toHaveLength(1);
    expect(typeof doc.expenses[0].shares).toBe('object');
    expect(typeof doc.members[0].isOwner).toBe('boolean');
  });

  it('round-trips into a fresh db with identical balances and activity', async () => {
    const {a, b} = await twoDbs();
    const tour = seedBandarban(a.service);
    const result = importAll(b.db, exportAll(a.db));
    expect(result).toEqual({tours: 1, skipped: 0, unreadable: 0});
    expect(balancesOf(b, tour.id)).toEqual(balancesOf(a, tour.id));
    expect(b.repo.listActivity(tour.id)).toEqual(a.repo.listActivity(tour.id));
    expect(b.repo.listMembers(tour.id)).toEqual(a.repo.listMembers(tour.id));
    expect(b.repo.listExpenses(tour.id)).toEqual(a.repo.listExpenses(tour.id));
    expect(b.repo.listTransfers(tour.id)).toEqual(
      a.repo.listTransfers(tour.id),
    );
    expect(b.repo.listTours()).toEqual(a.repo.listTours());
  });

  it('does not log imported records again', async () => {
    const {a, b} = await twoDbs();
    seedBandarban(a.service);
    importAll(b.db, exportAll(a.db));
    expect(counts(b)).toEqual(counts(a));
  });

  it('keeps Bangla names unchanged', async () => {
    const {a, b} = await twoDbs();
    const tour = a.service.startTour('বান্দরবান ভ্রমণ', 'নিরব', '2026-01-01');
    const friend = a.service.addMember(tour.id, 'সাগর দা', true);
    a.service.addExpense({
      tourId: tour.id,
      title: 'দুপুরের খাবার',
      category: 'Food',
      amount: 120000,
      payerId: friend.id,
      sharedBy: a.service.tourSummary(tour.id).members.map(m => m.id),
      date: '2026-01-02',
    });
    importAll(b.db, exportAll(a.db));
    expect(b.repo.getTour(tour.id)?.name).toBe('বান্দরবান ভ্রমণ');
    expect(b.repo.listMembers(tour.id).map(m => m.name)).toEqual([
      'নিরব',
      'সাগর দা',
    ]);
    expect(b.repo.listExpenses(tour.id)[0].title).toBe('দুপুরের খাবার');
  });

  it('rejects malformed JSON with a readable error and changes nothing', async () => {
    const {b} = await twoDbs();
    expect(() => importAll(b.db, '{not json')).toThrow(BackupError);
    expect(() => importAll(b.db, '{not json')).toThrow(/not a valid backup/i);
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  it('rejects ids that could break navigation paths and changes nothing', async () => {
    const {a, b} = await twoDbs();
    seedBandarban(a.service);
    const doc = JSON.parse(exportAll(a.db));
    doc.members[0].id = 'x/settle?id=other';
    expect(() => importAll(b.db, JSON.stringify(doc))).toThrow(BackupError);
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  // Refusing these would make every backup from a phone that already holds one unrestorable;
  // the log is only history, so the unreadable value is dropped and everything else restores.
  it('restores activity values that are not JSON objects as empty, and keeps the rest', async () => {
    for (const bad of ['{oops', '"text"', '[1]']) {
      const {a, b} = await twoDbs();
      seedBandarban(a.service);
      const doc = JSON.parse(exportAll(a.db));
      doc.activity[0].newValue = bad;
      expect(importAll(b.db, JSON.stringify(doc))).toEqual({
        tours: 1,
        skipped: 0,
        unreadable: 1,
      });
      expect(
        b.db.all<{newValue: string | null}>(
          'SELECT newValue FROM activity WHERE id = ?',
          [doc.activity[0].id],
        )[0].newValue,
      ).toBeNull();
      expect(counts(b)).toEqual(counts(a));
    }
  });

  it('still reads a version 1 backup, made before advance payments, as fully paid by each payer', async () => {
    const a = await setupApp();
    const b = await setupApp();
    const {tour, owner} = a.repo.createTourWithOwner({
      name: 'Old',
      startDate: '2026-01-01',
      endDate: null,
      ownerName: 'Me',
    });
    a.repo.saveExpense({
      tourId: tour.id,
      title: 'Jeep',
      category: 'Transport',
      amount: 1000,
      payerId: owner.id,
      shares: {[owner.id]: 1000},
      date: '2026-01-02',
    });
    const doc = JSON.parse(exportAll(a.db));
    doc.version = 1;
    importAll(b.db, JSON.stringify(doc));
    const [e] = b.repo.listExpenses(tour.id);
    expect(e.payments).toBeUndefined();
    expect(e.payerId).toBe(owner.id);
  });

  it('rejects an unknown version and changes nothing', async () => {
    const {a, b} = await twoDbs();
    seedBandarban(a.service);
    const doc = JSON.parse(exportAll(a.db));
    doc.version = 7;
    expect(() => importAll(b.db, JSON.stringify(doc))).toThrow(BackupError);
    expect(() => importAll(b.db, JSON.stringify(doc))).toThrow(/version/i);
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  it.each([
    [
      'a non-integer amount',
      (d: any) => {
        d.expenses[1].amount = 10.5;
      },
      /whole number of paisa/,
    ],
    [
      'a missing id',
      (d: any) => {
        delete d.members[2].id;
      },
      /person #3 has no valid "id"/,
    ],
    [
      'the id __proto__',
      (d: any) => {
        d.members[2].id = '__proto__';
      },
      /person #3 has no valid "id"/,
    ],
    [
      'the id constructor',
      (d: any) => {
        d.expenses[0].payerId = 'constructor';
      },
      /expense #1 has no valid "payerId"/,
    ],
    [
      'an unknown transfer kind',
      (d: any) => {
        d.transfers[0].kind = 'gift';
      },
      /transfer #1 has an unknown "kind"/,
    ],
    [
      'an expense for an unknown tour',
      (d: any) => {
        d.expenses[0].tourId = 'nope';
      },
      /expense #1 belongs to a tour that is not in the backup/,
    ],
    [
      'a share that is not an integer',
      (d: any) => {
        d.expenses[0].shares = {x: 1.5};
      },
      /share that is not a whole number of paisa/,
    ],
    [
      'a non-boolean flag',
      (d: any) => {
        d.members[0].isOwner = 'yes';
      },
      /person #1 has no valid "isOwner"/,
    ],
    [
      'a negative expense amount',
      (d: any) => {
        d.expenses[0].amount = -100;
      },
      /Expense "Resort" .* greater than zero/,
    ],
    [
      'a zero transfer amount',
      (d: any) => {
        d.transfers[0].amount = 0;
      },
      /Transfer .* greater than zero/,
    ],
    [
      'shares that do not add up',
      (d: any) => {
        d.expenses[0].amount += 100000;
      },
      /Expense "Resort" has shares that add up to ৳7,000 but the amount is ৳8,000/,
    ],
    [
      'a negative share',
      (d: any) => {
        const k = Object.keys(d.expenses[0].shares);
        d.expenses[0].shares[k[0]] -= 10000000;
        d.expenses[0].shares[k[1]] += 10000000;
      },
      /negative share/,
    ],
    [
      'a share for someone not on the tour',
      (d: any) => {
        const k = Object.keys(d.expenses[0].shares)[0];
        d.expenses[0].shares.ghost = d.expenses[0].shares[k];
        delete d.expenses[0].shares[k];
      },
      /Expense "Resort" .* not on its tour/,
    ],
    [
      'a payer from another tour',
      (d: any) => {
        d.expenses[0].payerId = d.tours.find(
          (t: any) => t.name === 'Other',
        ).ownerMemberId;
      },
      /Expense "Resort" .* not on its tour/,
    ],
    [
      'a payment to the same person',
      (d: any) => {
        d.transfers[0].kind = 'payment';
        d.transfers[0].toId = d.transfers[0].fromId;
      },
      /same person/,
    ],
    [
      'a transfer to someone unknown',
      (d: any) => {
        d.transfers[0].toId = 'ghost';
      },
      /Transfer .* not on its tour/,
    ],
    [
      'a tour owner who is not a person of that tour',
      (d: any) => {
        d.tours[1].ownerMemberId = 'ghost';
      },
      /Tour "Bandarban" has an owner/,
    ],
    [
      'a duplicate expense id',
      (d: any) => {
        d.expenses[1].id = d.expenses[0].id;
      },
      /expenses list has the id ".*" more than once/,
    ],
    [
      'a duplicate member id',
      (d: any) => {
        d.members[1].id = d.members[0].id;
      },
      /people list has the id/,
    ],
  ])('writes nothing when a record has %s', async (_name, tamper, message) => {
    const {a, b} = await twoDbs();
    a.service.startTour('Other', 'Nirob', '2025-01-01');
    seedBandarban(a.service);
    const doc = JSON.parse(exportAll(a.db));
    tamper(doc);
    const attempt = () => importAll(b.db, JSON.stringify(doc));
    expect(attempt).toThrow(BackupError);
    expect(attempt).toThrow(message);
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  it('rolls everything back when a write fails inside the transaction', async () => {
    const {a, b} = await twoDbs();
    seedBandarban(a.service);
    // A different tour already on the target owns an activity row with an id the backup also uses.
    const other = {id: 'existing-tour'};
    b.db.run(
      "INSERT INTO tours (id, name, startDate, endDate, ownerMemberId, updatedAt) VALUES ('existing-tour', 'Existing', '2025-01-01', NULL, 'nobody', '')",
    );
    const doc = JSON.parse(exportAll(a.db));
    b.db.run(
      "INSERT INTO activity (id, tourId, action, entityType, entityId, oldValue, newValue, at) VALUES ('clash-id', ?, 'create', 'tour', ?, NULL, NULL, '2025-01-01T00:00:00.000Z')",
      [other.id, other.id],
    );
    doc.activity[doc.activity.length - 1].id = 'clash-id';
    const before = counts(b);
    const attempt = () => importAll(b.db, JSON.stringify(doc));
    expect(attempt).toThrow(BackupError);
    expect(attempt).toThrow(
      /log entries clash with ones already on this phone/,
    );
    expect(counts(b)).toEqual(before);
    expect(b.repo.listTours().map(t => t.id)).toEqual([other.id]);
  });

  it('reports other write failures honestly and changes nothing', async () => {
    const {a, b} = await twoDbs();
    seedBandarban(a.service);
    let runs = 0;
    const failing = {
      ...b.db,
      run: (sql: string, params?: unknown[]) => {
        if (++runs === 5) throw new Error('disk is full');
        b.db.run(sql, params);
      },
    };
    expect(() => importAll(failing, exportAll(a.db))).toThrow(
      /The backup could not be restored: disk is full/,
    );
    expect(counts(b)).toEqual([0, 0, 0, 0, 0]);
  });

  it('skips a tour that already exists and never overwrites it', async () => {
    const {a, b} = await twoDbs();
    const tour = seedBandarban(a.service);
    importAll(b.db, exportAll(a.db));
    b.service.addMember(tour.id, 'Extra Person', false);
    const before = counts(b);
    const doc = JSON.parse(exportAll(a.db));
    doc.tours[0].name = 'Changed in the file';
    const result = importAll(b.db, JSON.stringify(doc));
    expect(result).toEqual({tours: 0, skipped: 1, unreadable: 0});
    expect(b.repo.getTour(tour.id)?.name).toBe('Bandarban');
    expect(
      b.repo.listMembers(tour.id).some(m => m.name === 'Extra Person'),
    ).toBe(true);
    expect(counts(b)).toEqual(before);
  });

  it('imports only the new tours from a mixed file', async () => {
    const {a, b} = await twoDbs();
    const first = a.service.startTour('First', 'Nirob', '2026-01-01');
    importAll(b.db, exportAll(a.db));
    const second = a.service.startTour('Second', 'Nirob', '2026-02-01');
    expect(importAll(b.db, exportAll(a.db))).toEqual({
      tours: 1,
      skipped: 1,
      unreadable: 0,
    });
    expect(
      b.repo
        .listTours()
        .map(t => t.id)
        .sort(),
    ).toEqual([first.id, second.id].sort());
  });

  it('re-importing the same file skips everything', async () => {
    const {a, b} = await twoDbs();
    seedBandarban(a.service);
    const json = exportAll(a.db);
    importAll(b.db, json);
    const before = counts(b);
    expect(importAll(b.db, json)).toEqual({
      tours: 0,
      skipped: 1,
      unreadable: 0,
    });
    expect(counts(b)).toEqual(before);
  });
});
