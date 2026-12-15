/**
 * Made-up tours for Play Store screenshots, built through the real service and saved as a normal backup file.
 * Run `DEMO_OUT=/path/ghoraghuri-demo.json npx jest __tests__/demo` to write the file, then restore it from Backup.
 * Every name is invented: no real trip or friend appears here.
 */
import fs from 'fs';
import { exportAll, importAll } from '../../src/backup/backup';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { randomUUID } from '../../src/db/uuid';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

const tk = (taka: number) => taka * 100;

async function buildDemo() {
  const db = await createTestDb();
  migrate(db);
  // Each step is stamped at a moment of the trip, so the activity log reads like a real one.
  let at = '2026-10-01T09:00:00.000Z';
  const service = createTourService(createRepo(db, randomUUID, () => at));
  const when = (iso: string) => { at = new Date(iso).toISOString(); };

  // A finished, settled weekend, so the Tours list has a past trip.
  when('2026-10-08T20:00:00+06:00');
  const cox = service.startTour("Cox's Bazar weekend", 'Shuvo', '2026-10-10', '2026-10-12');
  const coxShuvo = service.tourSummary(cox.id).members[0].id;
  const coxTania = service.addMember(cox.id, 'Tania', false).id;
  const coxFarhan = service.addMember(cox.id, 'Farhan', false).id;
  const coxAll = [coxShuvo, coxTania, coxFarhan];
  when('2026-10-10T13:00:00+06:00');
  service.addExpense({ tourId: cox.id, title: 'Sea-view hotel, 2 nights', category: 'Stay', amount: tk(9000), payerId: coxShuvo, sharedBy: coxAll, date: '2026-10-10' });
  when('2026-10-11T21:00:00+06:00');
  service.addExpense({ tourId: cox.id, title: 'Seafood dinner', category: 'Food', amount: tk(3000), payerId: coxTania, sharedBy: coxAll, date: '2026-10-11' });
  service.restoreJourney(cox.id, '2026-10-10T07:00:00+06:00', '2026-10-12T19:30:00+06:00');
  when('2026-10-12T20:00:00+06:00');
  service.recordPayment(cox.id, coxFarhan, coxShuvo, tk(4000), '2026-10-12');
  service.recordPayment(cox.id, coxTania, coxShuvo, tk(1000), '2026-10-12');

  // The main trip, running now: bookings before it, a treasure, a seller still owed, personal spending.
  when('2026-11-28T21:00:00+06:00');
  const tour = service.startTour('Sylhet tea trail', 'Shuvo', '2026-12-12', '2026-12-16', true);
  const shuvo = service.tourSummary(tour.id).members[0].id;
  const tania = service.addMember(tour.id, 'Tania', false).id;
  const imran = service.addMember(tour.id, 'Imran Bhai', false).id;
  const nusrat = service.addMember(tour.id, 'Nusrat', false).id;
  const farhan = service.addMember(tour.id, 'Farhan', false).id;
  const all = [shuvo, tania, imran, nusrat, farhan];

  when('2026-12-02T22:00:00+06:00');
  service.addExpense({ tourId: tour.id, title: 'Night bus to Sylhet', category: 'Transport', amount: tk(6000), payerId: shuvo, sharedBy: all, date: '2026-12-02' });
  when('2026-12-05T18:00:00+06:00');
  const resort = service.addExpense({
    tourId: tour.id, title: 'Tea garden resort, 3 nights', category: 'Stay', amount: tk(20000), sharedBy: all, date: '2026-12-05',
    payments: [{ payerId: tania, amount: tk(8000), date: '2026-12-05', kind: 'advance' }],
  });

  service.restoreJourney(tour.id, '2026-12-12T06:30:00+06:00', null);
  when('2026-12-12T07:00:00+06:00');
  for (const m of [tania, imran, nusrat, farhan]) service.recordContribution(tour.id, m, shuvo, tk(4000), '2026-12-12');
  service.setPersonalFund(tour.id, nusrat, tk(1500));

  const spend = (iso: string, title: string, category: string, taka: number, date: string) => {
    when(iso);
    service.addExpense({ tourId: tour.id, title, category, amount: tk(taka), sharedBy: all, date, payments: [{ payerId: shuvo, amount: tk(taka), date, kind: 'full', from: 'tour' }] });
  };
  spend('2026-12-12T08:30:00+06:00', 'Breakfast at Panshi', 'Food', 1250, '2026-12-12');
  spend('2026-12-12T10:00:00+06:00', 'CNG to Ratargul', 'Transport', 1800, '2026-12-12');
  spend('2026-12-12T11:30:00+06:00', 'Boat through the swamp forest', 'Activities', 1500, '2026-12-12');
  spend('2026-12-12T14:00:00+06:00', 'Lunch by the river', 'Food', 2400, '2026-12-12');
  spend('2026-12-13T09:30:00+06:00', 'Tea garden entry', 'Other', 500, '2026-12-13');
  spend('2026-12-13T12:00:00+06:00', 'Jeep to Jaflong', 'Transport', 4000, '2026-12-13');
  spend('2026-12-13T20:30:00+06:00', 'Dinner, seven-layer tea', 'Food', 3100, '2026-12-13');
  when('2026-12-14T11:00:00+06:00');
  service.updateExpense(resort.id, {
    tourId: tour.id, title: resort.title, category: 'Stay', amount: tk(20000), sharedBy: all, date: resort.date,
    payments: [
      { payerId: tania, amount: tk(8000), date: '2026-12-05', kind: 'advance' },
      { payerId: imran, amount: tk(7000), date: '2026-12-14', kind: 'balance' },
    ],
  });
  when('2026-12-14T16:00:00+06:00');
  service.addExpense({ tourId: tour.id, title: 'Tea leaves for home', category: 'Food', amount: tk(650), payerId: nusrat, personal: true, sharedBy: [nusrat], date: '2026-12-14' });

  when('2026-12-10T22:00:00+06:00');
  const packing = ['Rain jacket', 'Power bank', 'Torch', 'Sandals', 'Sunscreen', 'Medicine kit', 'Cash in small notes', 'Phone charger'];
  for (const name of packing) {
    const item = service.addPackingItem(tour.id, name);
    if (!['Sunscreen', 'Torch'].includes(name)) service.setPacked(item.id, true);
  }

  return { db, service, tour, cox };
}

describe('demo backup for store screenshots', () => {
  it('restores into an empty phone with both tours, balances that add up, and no real names', async () => {
    const { db, service, tour, cox } = await buildDemo();
    const json = exportAll(db, () => '2026-12-15T09:00:00.000Z');

    const fresh = await createTestDb();
    migrate(fresh);
    expect(importAll(fresh, json)).toMatchObject({ tours: 2, skipped: 0, unreadable: 0 });

    const sylhet = service.tourSummary(tour.id);
    expect(sylhet.addsUp).toBe(true);
    expect(sylhet.due).toBe(tk(5000)); // the resort's last ৳5,000 is still owed
    expect(service.tourSummary(cox.id).settled).toBe(true);
    expect(json).not.toMatch(/Nirob|Sagar|Ayon|Arif|Dip Da|Rangamati/);
    expect(json).toContain('"name":"Shuvo"');

    if (process.env.DEMO_OUT) fs.writeFileSync(process.env.DEMO_OUT, json);
  });
});
