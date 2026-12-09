import { migrate } from '../../src/db/migrations';
import { createRepo } from '../../src/db/repo';
import { createTourService } from '../../src/services/tourService';
import { createTestDb } from '../helpers/testDb';

// On a cloud trip, a signed-in member who is neither owner nor treasurer logs tour money as waiting (design §6).
async function trip({ cloud }: { cloud: boolean }) {
  const db = await createTestDb();
  migrate(db);
  let n = 0;
  let me: string | null = 'owner';
  const service = createTourService(createRepo(db, () => `id-${++n}`, () => 'now', { userId: () => me }));
  const tour = service.startTour('Sajek', 'Nirob', '2026-01-01');
  const owner = service.tourSummary(tour.id).members[0];
  const ayon = service.addMember(tour.id, 'Ayon', false);
  const sagar = service.addMember(tour.id, 'Sagar', true);
  db.run('UPDATE members SET userId = ? WHERE id = ?', ['ayon', ayon.id]);
  db.run('UPDATE members SET userId = ? WHERE id = ?', ['sagar', sagar.id]);
  if (!cloud) db.run('UPDATE tours SET cloud = 0');
  const as = (u: string | null) => { me = u; };
  const expense = (payerId: string, extra = {}) => ({
    tourId: tour.id, title: 'Boat', category: 'Transport', amount: 4000, payerId, sharedBy: [owner.id, ayon.id], date: '2026-01-02', ...extra,
  });
  return { service, tour, owner, ayon, sagar, as, expense };
}

describe('approval rule on write', () => {
  it('a member’s tour expense and money in wait for a treasurer', async () => {
    const { service, tour, ayon, sagar, as, expense } = await trip({ cloud: true });
    as('ayon');
    expect(service.addExpense(expense(ayon.id)).status).toBe('waiting');
    expect(service.recordContribution(tour.id, ayon.id, sagar.id, 1000, '2026-01-02').status).toBe('waiting');
    expect(service.recordPayment(tour.id, ayon.id, sagar.id, 1000, '2026-01-02').status).toBe('waiting');
  });

  it('editing an approved entry as a member sends it back to waiting', async () => {
    const { service, ayon, as, expense } = await trip({ cloud: true });
    const e = service.addExpense(expense(ayon.id));
    expect(e.status).toBe('approved');
    as('ayon');
    expect(service.updateExpense(e.id, expense(ayon.id, { title: 'Boat ride' })).status).toBe('waiting');
  });

  it('editing an approved advance as a member sends it back to waiting; the owner and the treasurer keep it approved', async () => {
    const { service, tour, ayon, sagar, as } = await trip({ cloud: true });
    const c = service.recordContribution(tour.id, ayon.id, sagar.id, 1000, '2026-01-02');
    expect(c.status).toBe('approved');
    as('sagar');
    expect(service.updateContribution(c.id, 2000, '2026-01-02').status).toBe('approved');
    as('owner');
    expect(service.updateContribution(c.id, 3000, '2026-01-02').status).toBe('approved');
    as('ayon');
    expect(service.updateContribution(c.id, 4000, '2026-01-02').status).toBe('waiting');
  });

  it('a member editing their own money in stays approved', async () => {
    const { service, tour, sagar, as } = await trip({ cloud: true });
    as('sagar');
    const c = service.recordContribution(tour.id, sagar.id, sagar.id, 1000, '2026-01-02');
    expect(service.updateContribution(c.id, 2000, '2026-01-02').status).toBe('approved');
  });

  it('personal expenses and a member’s own budget money are always approved', async () => {
    const { service, tour, ayon, sagar, as, expense } = await trip({ cloud: true });
    as('ayon');
    expect(service.addExpense(expense(ayon.id, { personal: true })).status).toBe('approved');
    const e = service.addExpense(expense(ayon.id));
    expect(service.updateExpense(e.id, expense(ayon.id, { personal: true })).status).toBe('approved');
    as('sagar');
    expect(service.recordContribution(tour.id, sagar.id, sagar.id, 1000, '2026-01-02').status).toBe('approved');
  });

  it('the owner and the treasurer never wait', async () => {
    const { service, tour, owner, ayon, sagar, as, expense } = await trip({ cloud: true });
    as('owner');
    expect(service.addExpense(expense(owner.id)).status).toBe('approved');
    as('sagar');
    expect(service.addExpense(expense(owner.id)).status).toBe('approved');
    expect(service.recordContribution(tour.id, ayon.id, sagar.id, 1000, '2026-01-02').status).toBe('approved');
  });

  it('a trip on this phone only, or signed out, is unchanged', async () => {
    const local = await trip({ cloud: false });
    local.as('ayon');
    expect(local.service.addExpense(local.expense(local.ayon.id)).status).toBe('approved');
    const cloud = await trip({ cloud: true });
    cloud.as(null);
    expect(cloud.service.addExpense(cloud.expense(cloud.ayon.id)).status).toBe('approved');
  });
});
