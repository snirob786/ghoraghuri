import { MAX_PHOTOS, ValidationError } from '../../src/services/tourService';
import { setupApp } from '../helpers/appDb';

async function trip() {
  const { service, repo } = await setupApp();
  const tour = service.startTour('Sajek', 'Me', '2026-01-01');
  const me = service.tourSummary(tour.id).members[0].id;
  const ayon = service.addMember(tour.id, 'Ayon', false).id;
  const base = { tourId: tour.id, title: 'Jeep', category: 'Transport', amount: 1000, payerId: me, sharedBy: [me, ayon], date: '2026-01-02' };
  return { service, repo, tour, me, ayon, base };
}

describe('photos', () => {
  it('11 files throw ValidationError and store nothing', async () => {
    const { service, tour, me } = await trip();
    const files = Array.from({ length: MAX_PHOTOS + 1 }, (_, i) => `${i}.jpg`);
    expect(() => service.setPhotos(tour.id, 'member', me, files)).toThrow(ValidationError);
    expect(service.photos('member', me)).toEqual([]);
  });

  it('setPhotos replaces the set, keeps the given order, and re-running with the same list changes nothing', async () => {
    const { service, tour, me } = await trip();
    service.setPhotos(tour.id, 'member', me, ['a', 'b']);
    service.setPhotos(tour.id, 'member', me, ['b', 'c']);
    expect(service.photos('member', me).map((p) => p.file)).toEqual(['b', 'c']);
    const ids = service.photos('member', me).map((p) => p.id);
    service.setPhotos(tour.id, 'member', me, ['b', 'c']);
    expect(service.photos('member', me).map((p) => p.id)).toEqual(ids);
  });

  it('editing an expense keeps its photos, and deleting it keeps them so undo can bring them back', async () => {
    const { service, tour, base } = await trip();
    const e = service.addExpense({ ...base, note: 'receipt in the bag' });
    service.setPhotos(tour.id, 'expense', e.id, ['r1.jpg', 'r2.jpg']);
    service.updateExpense(e.id, { ...base, title: 'Jeep hire', note: 'receipt in the bag' });
    expect(service.photos('expense', e.id)).toHaveLength(2);
    service.deleteExpense(e.id);
    expect(service.photos('expense', e.id)).toHaveLength(2);
  });
});

describe('notes', () => {
  it('an expense note is trimmed and kept; an edit without a note keeps the old one', async () => {
    const { service, tour, base } = await trip();
    const e = service.addExpense({ ...base, note: '  paid cash  ' });
    expect(service.tourSummary(tour.id).expenses[0].note).toBe('paid cash');
    service.updateExpense(e.id, base);
    expect(service.tourSummary(tour.id).expenses[0].note).toBe('paid cash');
    service.updateExpense(e.id, { ...base, note: '' });
    expect(service.tourSummary(tour.id).expenses[0].note).toBe('');
  });

  it('a note over 2000 characters is refused', async () => {
    const { service, base } = await trip();
    expect(() => service.addExpense({ ...base, note: 'x'.repeat(2001) })).toThrow(ValidationError);
  });

  it('setMemberNote works on a removed member and addMember takes a note', async () => {
    const { service, tour, ayon } = await trip();
    service.removeMember(tour.id, ayon);
    service.setMemberNote(tour.id, ayon, 'cousin');
    expect(service.tourSummary(tour.id).members.find((m) => m.id === ayon)?.note).toBe('cousin');
    const r = service.addMember(tour.id, 'Rafi', false, null, 'friend from work');
    expect(r.note).toBe('friend from work');
  });

  it('setTransferNote changes only the note', async () => {
    const { service, tour, me, ayon } = await trip();
    service.addMember(tour.id, 'Holder', true);
    const t = service.recordPayment(tour.id, ayon, me, 500, '2026-01-03');
    const out = service.setTransferNote(t.id, 'bKash 01711');
    expect(out).toMatchObject({ note: 'bKash 01711', amount: 500, fromId: ayon, toId: me });
  });
});
