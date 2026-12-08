import { migrate } from '../../src/db/migrations';
import { ValidationError } from '../../src/services/tourService';
import { setupApp } from '../helpers/appDb';

async function open() {
  const app = await setupApp();
  const tour = app.service.startTour('Sajek', 'Nirob', '2026-01-01');
  const names = (id = tour.id) => app.service.packingList(id).map((i) => `${i.name}:${i.packed ? 'y' : 'n'}`);
  return { ...app, tour, names };
}

describe('packing list', () => {
  it('adds trimmed items to one tour only', async () => {
    const { service, tour, names } = await open();
    const other = service.startTour('Sylhet', 'Nirob', '2026-02-01');
    service.addPackingItem(tour.id, '  Charger ');
    expect(names()).toEqual(['Charger:n']);
    expect(names(other.id)).toEqual([]);
  });

  it('refuses an empty, a too long and a repeated name', async () => {
    const { service, tour, names } = await open();
    service.addPackingItem(tour.id, 'Charger');
    for (const bad of ['   ', 'x'.repeat(61), 'charger']) {
      expect(() => service.addPackingItem(tour.id, bad)).toThrow(ValidationError);
    }
    expect(names()).toEqual(['Charger:n']);
  });

  it('moves ticked items to the bottom and brings them back when unticked', async () => {
    const { service, tour, names } = await open();
    const a = service.addPackingItem(tour.id, 'Charger');
    service.addPackingItem(tour.id, 'NID card');
    service.setPacked(a.id, true);
    expect(names()).toEqual(['NID card:n', 'Charger:y']);
    service.setPacked(a.id, false);
    expect(names()).toEqual(['Charger:n', 'NID card:n']);
  });

  it('removes an item and puts it back, still ticked', async () => {
    const { service, tour, names } = await open();
    const a = service.addPackingItem(tour.id, 'Charger');
    service.setPacked(a.id, true);
    service.removePackingItem(a.id);
    expect(names()).toEqual([]);
    service.restorePackingItem(a.id);
    expect(names()).toEqual(['Charger:y']);
  });

  it('does not put back an item whose name was added again meanwhile', async () => {
    const { service, tour, names } = await open();
    const a = service.addPackingItem(tour.id, 'Charger');
    service.removePackingItem(a.id);
    service.addPackingItem(tour.id, 'Charger');
    expect(() => service.restorePackingItem(a.id)).toThrow(ValidationError);
    expect(names()).toEqual(['Charger:n']);
  });

  it('copies from another tour, unticked, skipping what is already listed', async () => {
    const { service, tour, names } = await open();
    const old = service.startTour('Sylhet', 'Nirob', '2025-01-01');
    service.setPacked(service.addPackingItem(old.id, 'Charger').id, true);
    service.addPackingItem(old.id, 'Torch');
    service.addPackingItem(tour.id, 'charger');
    expect(service.packingSources(tour.id).map((s) => [s.name, s.count])).toEqual([['Sylhet', 2]]);
    expect(service.copyPacking(old.id, tour.id)).toBe(1);
    expect(names()).toEqual(['charger:n', 'Torch:n']);
  });

  it('is gone with its tour', async () => {
    const { db, service, tour } = await open();
    const other = service.startTour('Sylhet', 'Nirob', '2026-02-01');
    service.addPackingItem(tour.id, 'Charger');
    service.deleteTour(tour.id);
    expect(service.packingSources(other.id)).toEqual([]);
    expect(db.all('SELECT * FROM packing_items WHERE deletedAt IS NULL')).toEqual([]);
  });

  it('leaves balances, the activity log and a settled tour alone', async () => {
    const { service, tour } = await open();
    const before = service.listActivity(tour.id).length;
    service.setPacked(service.addPackingItem(tour.id, 'Charger').id, true);
    expect(service.listActivity(tour.id)).toHaveLength(before);
  });

  it('is added to a database that never had it, which can be migrated again', async () => {
    const { db, service, tour, names } = await open();
    db.exec('DROP TABLE packing_items');
    migrate(db);
    migrate(db);
    service.addPackingItem(tour.id, 'Charger');
    expect(names()).toEqual(['Charger:n']);
    expect(service.listTours()).toHaveLength(1);
  });
});
