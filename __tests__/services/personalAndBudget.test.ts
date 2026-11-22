import { exportAll, importAll } from '../../src/backup/backup';
import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService, ValidationError } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

async function setup() {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  const repo = createRepo(db, () => `id-${++n}`, () => '2026-02-01T00:00:00.000Z');
  const svc = createTourService(repo);
  const tour = svc.startTour('Cox', 'Nirob', '2026-01-01', undefined, true);
  const nirob = svc.tourSummary(tour.id).members[0].id;
  const ayon = svc.addMember(tour.id, 'Ayon', false).id;
  return { svc, db, tour, nirob, ayon };
}
const expense = (o: object) => ({ category: 'Food', date: '2026-01-02', ...o }) as never;

describe('edit people', () => {
  it('renames a member and refuses a blank or duplicate name', async () => {
    const { svc, tour, ayon } = await setup();
    expect(svc.renameMember(tour.id, ayon, '  Ayon Khan ').name).toBe('Ayon Khan');
    expect(() => svc.renameMember(tour.id, ayon, ' ')).toThrow(ValidationError);
    expect(() => svc.renameMember(tour.id, ayon, 'nirob')).toThrow('already on this tour');
    expect(svc.renameMember(tour.id, ayon, 'Ayon Khan').name).toBe('Ayon Khan');
  });
});

describe('tour budget', () => {
  it('the treasurer can add their own money, and members add theirs; budget sums and shared expenses use it', async () => {
    const { svc, tour, nirob, ayon } = await setup();
    svc.recordContribution(tour.id, nirob, nirob, 300000, '2026-01-02'); // treasurer's own money
    svc.recordContribution(tour.id, ayon, nirob, 200000, '2026-01-02');
    svc.addExpense(expense({ tourId: tour.id, title: 'Boat', amount: 120000, payerId: nirob, sharedBy: [nirob, ayon] }));
    const s = svc.tourSummary(tour.id);
    expect(s.budget).toEqual({ total: 500000, spent: 120000, left: 380000 });
    // A self-contribution creates no debt between people.
    expect(s.balances[nirob]).toBe(120000 - 60000 - 200000);
    expect(s.balances[ayon]).toBe(-60000 + 200000);
  });

  it('only the treasurer may receive budget money; others cannot give to themselves', async () => {
    const { svc, tour, nirob, ayon } = await setup();
    expect(() => svc.recordContribution(tour.id, nirob, ayon, 1000, '2026-01-02')).toThrow('treasurer');
    expect(() => svc.recordPayment(tour.id, nirob, nirob, 1000, '2026-01-02')).toThrow('different people');
  });

  it('the treasurer\'s own money counts in their cash held', async () => {
    const { svc, tour, nirob } = await setup();
    svc.recordContribution(tour.id, nirob, nirob, 300000, '2026-01-02');
    expect(svc.tourSummary(tour.id).pots[nirob]).toBe(300000);
  });
});

describe('personal money and personal expenses', () => {
  it('a personal expense reduces only that person\'s personal money, not balances, totals or the budget', async () => {
    const { svc, tour, nirob, ayon } = await setup();
    svc.setPersonalFund(tour.id, ayon, 200000);
    svc.recordContribution(tour.id, ayon, nirob, 500000, '2026-01-02');
    svc.addExpense(expense({ tourId: tour.id, title: 'Souvenir', amount: 45000, payerId: ayon, sharedBy: [], personal: true }));
    const s = svc.tourSummary(tour.id);
    expect(s.expenses).toHaveLength(0);
    expect(s.personalExpenses.map((e) => e.title)).toEqual(['Souvenir']);
    expect(s.personal[ayon]).toEqual({ fund: 200000, spent: 45000, left: 155000 });
    expect(s.budget).toEqual({ total: 500000, spent: 0, left: 500000 });
    expect(s.balances[ayon]).toBe(500000);
    expect(s.addsUp).toBe(true);
  });

  it('can change an expense between shared and personal, and edits keep totals right', async () => {
    const { svc, tour, nirob, ayon } = await setup();
    const e = svc.addExpense(expense({ tourId: tour.id, title: 'Tea', amount: 10000, payerId: nirob, sharedBy: [nirob, ayon] }));
    expect(svc.tourSummary(tour.id).budget.spent).toBe(10000);
    svc.updateExpense(e.id, expense({ tourId: tour.id, title: 'Tea', amount: 10000, payerId: nirob, sharedBy: [], personal: true }));
    const s = svc.tourSummary(tour.id);
    expect(s.budget.spent).toBe(0);
    expect(s.personal[nirob].spent).toBe(10000);
    expect(s.balances[nirob]).toBe(0);
  });

  it('needs a person, and a negative personal fund is refused', async () => {
    const { svc, tour, nirob } = await setup();
    expect(() => svc.addExpense(expense({ tourId: tour.id, title: 'X', amount: 100, payerId: '', sharedBy: [], personal: true }))).toThrow('whose personal money');
    expect(() => svc.setPersonalFund(tour.id, nirob, -1)).toThrow('negative');
  });

  it('personal expenses do not reopen a settled tour', async () => {
    const { svc, tour, nirob, ayon } = await setup();
    svc.addExpense(expense({ tourId: tour.id, title: 'Tea', amount: 10000, payerId: nirob, sharedBy: [nirob, ayon] }));
    svc.recordPayment(tour.id, ayon, nirob, 5000, '2026-01-03');
    expect(svc.tourSummary(tour.id).settled).toBe(true);
    svc.addExpense(expense({ tourId: tour.id, title: 'Gift', amount: 2000, payerId: ayon, sharedBy: [], personal: true }));
    const s = svc.tourSummary(tour.id);
    expect(s.settled).toBe(true);
    expect(s.reopened).toBe(false);
  });
});

describe('backup keeps personal money', () => {
  it('round-trips personal funds and personal expenses, and still reads an older backup without them', async () => {
    const a = await setup();
    a.svc.setPersonalFund(a.tour.id, a.ayon, 200000);
    a.svc.recordContribution(a.tour.id, a.nirob, a.nirob, 300000, '2026-01-02');
    a.svc.addExpense(expense({ tourId: a.tour.id, title: 'Gift', amount: 5000, payerId: a.ayon, sharedBy: [], personal: true }));
    const json = exportAll(a.db);

    const b = await setup();
    const fresh = await createTestDb();
    migrate(fresh);
    importAll(fresh, json);
    const repo = createRepo(fresh, () => 'x', () => 't');
    expect(repo.listMembers(a.tour.id).find((m) => m.name === 'Ayon')!.personalFund).toBe(200000);
    expect(repo.listExpenses(a.tour.id)[0].personalOf).toBe(a.ayon);

    // An old backup has neither field.
    const old = JSON.parse(json);
    for (const m of old.members) delete m.personalFund;
    for (const e of old.expenses) { delete e.personalOf; e.shares = { [a.nirob]: e.amount }; }
    const legacy = await createTestDb();
    migrate(legacy);
    importAll(legacy, JSON.stringify(old));
    expect(createRepo(legacy, () => 'x', () => 't').listMembers(a.tour.id).every((m) => m.personalFund === 0)).toBe(true);
    void b;
  });
});
