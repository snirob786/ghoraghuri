import { BACKUP_VERSION, BackupError, exportAll, importAll } from '../../src/backup/backup';
import { setupApp } from '../helpers/appDb';

async function packed() {
  const app = await setupApp();
  const tour = app.service.startTour('Sajek', 'Nirob', '2026-01-01');
  app.service.setPacked(app.service.addPackingItem(tour.id, 'Charger').id, true);
  app.service.addPackingItem(tour.id, 'টর্চ');
  app.service.removePackingItem(app.service.addPackingItem(tour.id, 'Gone').id);
  return { ...app, tour };
}
const listOf = (app: Awaited<ReturnType<typeof setupApp>>, id: string) => app.service.packingList(id).map((i) => [i.name, i.packed]);

describe('backup version 4 carries the packing list', () => {
  it('is version 6', () => expect(BACKUP_VERSION).toBe(6));

  it('restores the live items with their ticks on another phone', async () => {
    const from = await packed();
    const to = await setupApp();
    importAll(to.db, exportAll(from.db));
    expect(listOf(to, from.tour.id)).toEqual([['টর্চ', false], ['Charger', true]]);
  });

  it('restores over a tour deleted on this phone', async () => {
    const app = await packed();
    const backup = exportAll(app.db);
    app.service.deleteTour(app.tour.id);
    expect(importAll(app.db, backup).tours).toBe(1);
    expect(listOf(app, app.tour.id)).toEqual([['টর্চ', false], ['Charger', true]]);
  });

  it('restores a version 3 backup, which has none', async () => {
    const doc = JSON.parse(exportAll((await packed()).db));
    doc.version = 3;
    delete doc.packing;
    const to = await setupApp();
    expect(importAll(to.db, JSON.stringify(doc)).tours).toBe(1);
  });

  it.each([
    ['a missing list', (d: any) => delete d.packing],
    ['a blank name', (d: any) => (d.packing[0].name = '  ')],
    ['a name that is too long', (d: any) => (d.packing[0].name = 'x'.repeat(61))],
    ['a bad tick', (d: any) => (d.packing[0].packed = 'yes')],
    ['an unknown tour', (d: any) => (d.packing[0].tourId = 'nope')],
    ['a repeated id', (d: any) => d.packing.push(d.packing[0])],
  ])('refuses %s and writes nothing', async (_, damage) => {
    const doc = JSON.parse(exportAll((await packed()).db));
    damage(doc);
    const to = await setupApp();
    expect(() => importAll(to.db, JSON.stringify(doc))).toThrow(BackupError);
    expect(to.service.listTours()).toEqual([]);
  });
});
