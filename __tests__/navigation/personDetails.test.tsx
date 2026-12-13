import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AppNavigator, { navigationRef } from '../../src/navigation/AppNavigator';
import { ServiceProvider } from '../../src/providers/providers';
import { seedBandarban, setupApp, type TestApp } from '../helpers/appDb';

jest.setTimeout(30000);

const settle = () =>
  act(async () => {
    jest.runOnlyPendingTimers();
  });
const where = () => navigationRef.getCurrentRoute()?.name;

async function open(tab: 'Overview' | 'People', prepare?: (app: TestApp, tourId: string) => void) {
  const app = await setupApp();
  const tour = seedBandarban(app.service);
  prepare?.(app, tour.id);
  const initialState = {
    routes: [{ name: 'Tours' }, { name: 'Tour', params: { id: tour.id }, state: { routes: [{ name: tab, params: { id: tour.id } }] } }],
  };
  await render(
    <ServiceProvider value={{ db: app.db, service: app.service }}>
      <AppNavigator initialState={initialState} />
    </ServiceProvider>,
  );
  await settle();
  return { ...app, tour };
}

async function tap(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
  await settle();
}

const idOf = (app: TestApp, tourId: string, name: string) => app.service.tourSummary(tourId).members.find((m) => m.name === name)!.id;

describe('person details', () => {
  it.each([
    ['Ayon details', 'Ayon owes ৳1,116'],
    ['Sagar Da details', 'Sagar Da gets ৳4,504'],
    ['Nirob details', 'You owe Sagar Da ৳1,056'],
  ])('%s opens from the balance list with that position first', async (button, headline) => {
    await open('Overview');
    await tap(button);
    expect(where()).toBe('Person');
    expect(screen.getByText(headline)).toBeTruthy();
  });

  it('Back returns to the balance list', async () => {
    await open('Overview');
    await tap('Ayon details');
    await tap('Back');
    expect(where()).toBe('Overview');
  });

  it('explains the balance and says whom to pay', async () => {
    await open('Overview');
    await tap('Ayon details');
    for (const t of ['How the balance adds up', 'Into treasure and paid back', 'Share of expenses', 'Settle', 'Pays Sagar Da']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getByText('−৳4,616')).toBeTruthy();
    expect(screen.getByText('+৳3,500')).toBeTruthy();
  });

  it("shows only that person's personal expenses", async () => {
    await open('Overview', (app, tourId) => {
      const base = { tourId, category: 'Other', sharedBy: [], personal: true, date: '2026-01-03' };
      const ayon = idOf(app, tourId, 'Ayon');
      app.service.setPersonalFund(tourId, ayon, 200000);
      app.service.addExpense({ ...base, title: 'Shawl', amount: 45000, payerId: ayon });
      app.service.addExpense({ ...base, title: 'Honey', amount: 30000, payerId: idOf(app, tourId, 'Dip') });
    });
    await tap('Ayon details');
    // The person page is about the tour; personal spending is one tap away on its own page.
    expect(screen.queryByText('Shawl')).toBeNull();
    expect(screen.getByText('Personal money: ৳1,550 left of ৳2,000')).toBeTruthy();
    await tap('Personal money and spending, Personal money: ৳1,550 left of ৳2,000');
    expect(where()).toBe('PersonalMoney');
    expect(screen.getByText('Shawl')).toBeTruthy();
    expect(screen.queryByText('Honey')).toBeNull();
    expect(screen.getByText('৳1,550 left')).toBeTruthy();
  });

  it('a payment in their history opens that expense for editing', async () => {
    await open('Overview');
    await tap('Sagar Da details');
    await fireEvent.press(screen.getAllByText('Paid Resort')[0]);
    await settle();
    expect(where()).toBe('ExpenseForm');
    expect(screen.getByLabelText('What for').props.value).toBe('Resort');
  });

  it('opens from People too', async () => {
    await open('People');
    await tap('Dip details');
    expect(screen.getByText('Dip owes ৳1,616')).toBeTruthy();
  });

  it('opens for a removed person', async () => {
    await open('People', (app, tourId) => {
      app.service.removeMember(tourId, app.service.addMember(tourId, 'Temp', false).id);
    });
    await tap('Temp details');
    expect(screen.getByText('Temp is even')).toBeTruthy();
  });

  it('says so when the person is not on the tour', async () => {
    const { tour } = await open('Overview');
    await act(async () => (navigationRef as any).navigate('Person', { id: tour.id, memberId: 'gone' }));
    await settle();
    expect(screen.getByText('This person is not on this tour.')).toBeTruthy();
  });
});

describe('person rows on People', () => {
  it('tapping a row while editing someone keeps what was typed', async () => {
    await open('People');
    await tap('Edit Ayon');
    await fireEvent.changeText(screen.getByLabelText('Name of Ayon'), 'Ayon Khan');
    await tap('Dip details');
    expect(where()).toBe('People');
    expect(screen.getByLabelText('Name of Ayon').props.value).toBe('Ayon Khan');
  });

  it('still reads the balance to TalkBack', async () => {
    await open('People');
    const row = screen.getByRole('button', { name: 'Sagar Da details' });
    expect(row.props.accessibilityValue.text).toBe('Treasurer, gets ৳4,504');
  });
});

describe('TalkBack keeps every line of a row', () => {
  const withMoney = (app: TestApp, tourId: string) => app.service.setPersonalFund(tourId, idOf(app, tourId, 'Ayon'), 200000);
  const spoken = () => screen.getByRole('button', { name: 'Ayon details' }).props.accessibilityValue.text;

  it('on the balance list', async () => {
    await open('Overview', withMoney);
    expect(spoken()).toBe('owes ৳1,116, Paid ৳3,500, Cost ৳4,616, advance ৳0, into treasure ৳3,500, Personal money: ৳2,000 left of ৳2,000');
  });

  it('on People', async () => {
    await open('People', withMoney);
    expect(spoken()).toBe('owes ৳1,116, Into treasure: ৳3,500, Personal money: ৳2,000 left of ৳2,000');
  });
});

describe('even and settled', () => {
  it('a settled tour says settled on the rows and at the top of the page', async () => {
    await open('Overview', (app, tourId) => {
      for (const p of app.service.tourSummary(tourId).payments) app.service.recordPayment(tourId, p.fromId, p.toId, p.amount, '2026-02-02');
    });
    expect(screen.getByRole('button', { name: 'Ayon details' }).props.accessibilityValue.text).toMatch(/^settled/);
    await tap('Ayon details');
    expect(screen.getByText('Ayon is settled')).toBeTruthy();
  });

  it('with no payments a zero balance is even on both', async () => {
    await open('People', (app, tourId) => {
      app.service.addMember(tourId, 'Temp', false);
    });
    expect(screen.getByRole('button', { name: 'Temp details' }).props.accessibilityValue.text).toBe('even');
    await tap('Temp details');
    expect(screen.getByText('Temp is even')).toBeTruthy();
    expect(screen.queryByText(/settled/)).toBeNull();
  });
});

describe('Settle with only equal spending', () => {
  it('says even, not settled, when nobody had to pay', async () => {
    const { tour, service } = await open('Overview', (app, tourId) => {
      for (const e of app.service.tourSummary(tourId).expenses) app.service.deleteExpense(e.id);
      for (const t of app.service.tourSummary(tourId).transfers) app.service.deleteTransfer(t.id);
      const me = app.service.tourSummary(tourId).members[0].id;
      app.service.addExpense({ tourId, title: 'Tea', category: 'Food', amount: 5000, payerId: me, sharedBy: [me], date: '2026-01-02' });
    });
    expect(service.tourSummary(tour.id).settled).toBe(false);
    // Nothing needs paying, so the Overview offers no Settle up card; the Settle tab still says why.
    expect(screen.queryByRole('button', { name: 'Settle up' })).toBeNull();
    await tap('Settle');
    expect(screen.getByText('Everyone is even')).toBeTruthy();
  });
});
