import { BACKUP_VERSION, BackupError, exportAll, importAll } from '../../src/backup/backup';
import { migrate } from '../../src/db/migrations';
import { createTestDb } from '../helpers/testDb';
import { setupApp } from '../helpers/appDb';

async function exported() {
  const { service, db } = await setupApp();
  const tour = service.startTour('Sajek', 'Me', '2026-01-01');
  const me = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false, null, 'cousin');
  service.addExpense({ tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: me, sharedBy: [me, ayon.id], date: '2026-01-02', note: 'receipt in the bag' });
  return { json: exportAll(db), tour };
}

async function restore(json: string) {
  const db = await createTestDb();
  migrate(db);
  const result = importAll(db, json);
  return { db, result };
}

describe('backup version 3 carries notes', () => {
  it('is version 3', () => expect(BACKUP_VERSION).toBe(3));

  it('restores expense and person notes', async () => {
    const { json } = await exported();
    const { db } = await restore(json);
    expect(db.all<{ note: string }>('SELECT note FROM expenses')[0].note).toBe('receipt in the bag');
    expect(db.all<{ note: string }>("SELECT note FROM members WHERE name = 'Ayon'")[0].note).toBe('cousin');
  });

  it('restores a version 2 backup (no notes) with empty notes', async () => {
    const doc = JSON.parse((await exported()).json);
    doc.version = 2;
    for (const r of [...doc.expenses, ...doc.members]) delete r.note;
    const { db, result } = await restore(JSON.stringify(doc));
    expect(result.tours).toBe(1);
    expect(db.all<{ note: string }>('SELECT note FROM expenses').map((r) => r.note)).toEqual(['']);
    expect(db.all<{ note: string }>('SELECT note FROM members').map((r) => r.note)).toEqual(['', '']);
  });

  it('refuses a note that is not text, naming "note"', async () => {
    const doc = JSON.parse((await exported()).json);
    doc.expenses[0].note = 5;
    await expect(restore(JSON.stringify(doc))).rejects.toThrow(/"note"/);
    await expect(restore(JSON.stringify(doc))).rejects.toBeInstanceOf(BackupError);
  });

  it('refuses a version 4 backup and says it reads 1 to 3', async () => {
    const doc = JSON.parse((await exported()).json);
    doc.version = 4;
    await expect(restore(JSON.stringify(doc))).rejects.toThrow(/versions 1 to 3/);
  });
});
