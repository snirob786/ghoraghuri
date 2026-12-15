import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Share, StyleSheet } from 'react-native';
import RNFS from 'react-native-fs';
import RNShare from 'react-native-share';
import { captureRef } from 'react-native-view-shot';
import Ledger from '../../src/screens/Ledger';
import Overview from '../../src/screens/Overview';
import Packing from '../../src/screens/Packing';
import People from '../../src/screens/People';
import ShareImage from '../../src/screens/ShareImage';
import Tours from '../../src/screens/Tours';
import { formatTourText } from '../../src/summary/format';
import { colors } from '../../src/theme/tokens';
import { setupApp } from '../helpers/appDb';
import { withInsets } from '../helpers/safeArea';
import { withSnackbar } from '../helpers/snackbar';

let mockParams: { id: string } = { id: '' };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('../../src/navigation/router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, []),
  usePreventRemove: () => () => {},
}));
jest.mock('@react-native-clipboard/clipboard', () => ({ __esModule: true, default: { setString: jest.fn() } }));

/**
 * The Rangamati trip from the owner's screenshots. Nirob is the treasurer and holds Ayon's ৳2,000 advance. Total cost
 * ৳24,350; ৳14,150 paid and ৳10,200 still due to the two hotels. Each share is ৳4,870. Nirob gets ৳3,400.
 */
async function rangamati() {
  const app = await setupApp();
  const { service } = app;
  const tour = service.startTour('Rangamati 2026', 'Nirob', '2026-12-10', '2026-12-13', true);
  const nirob = service.tourSummary(tour.id).members[0].id;
  const [sagar, dip, ayon, arif] = ['Sagar Da', 'Dip Da', 'Ayon Vai', 'Arif Vai'].map((n) => service.addMember(tour.id, n, false).id);
  const all = [nirob, sagar, dip, ayon, arif];
  service.recordContribution(tour.id, ayon, nirob, 200000, '2026-11-20');
  const add = (title: string, category: string, amount: number, payerId: string, sharedBy: string[], date: string) =>
    service.addExpense({ tourId: tour.id, title, category, amount, payerId, sharedBy, date });
  const booked = (title: string, amount: number, paid: [string, number][], date: string) =>
    service.addExpense({
      tourId: tour.id, title, category: 'Stay', amount, sharedBy: all, date,
      payments: paid.map(([payerId, a]) => ({ payerId, amount: a, date, kind: 'advance' as const })),
    });
  booked('Parjatan Corporation Hotel', 450000, [[nirob, 200000]], '2026-11-24');
  booked('Rangadip Resort', 1070000, [[nirob, 100000], [arif, 200000]], '2026-11-25');
  add('Dhaka to Rangamati Ticket', 'Transport', 650000, nirob, all, '2026-11-28');
  add('Return Train Ticket', 'Transport', 188000, dip, [sagar, dip, ayon, arif], '2026-12-03');
  add('Return Train Ticket', 'Transport', 47000, nirob, [nirob], '2026-12-03');
  add('Comilla Bus Stoppage Sweets', 'Food', 30000, nirob, all, '2026-12-11');
  // The journey started on the night of 10 Dec: the bookings before it were advances, the sweets came from the treasure.
  service.restoreJourney(tour.id, new Date(2026, 11, 10, 23, 25).toISOString(), null);
  mockParams = { id: tour.id };
  const show = (el: ReactElement) => render(withInsets(withSnackbar(app.ui(el))));
  return { ...app, tour, ids: { nirob, sagar, dip, ayon, arif }, show };
}

describe('the numbers in the screenshots', () => {
  it('match the app', async () => {
    const { service, tour, ids } = await rangamati();
    const s = service.tourSummary(tour.id);
    expect(s.budget.spent).toBe(2435000);
    expect(s.due).toBe(1020000);
    expect(s.balances[ids.nirob]).toBe(340000);
    expect(s.balances[ids.ayon]).toBe(-287000);
    // Ayon's ৳2,000 in, the ৳300 sweets out.
    expect(s.pots[ids.nirob]).toBe(170000);
    expect(s.treasureSpent).toBe(30000);
    // Nirob: bus ৳6,500 + hotel advances ৳2,000 + ৳1,000 + his train ৳470. Arif's resort advance, Dip's tickets.
    expect(s.advances).toEqual({ [ids.nirob]: 997000, [ids.arif]: 200000, [ids.dip]: 188000 });
  });
});

describe('the tour list follows the cash book, not an advance used as a budget', () => {
  it('heads with total cost, paid and due, never "Budget" or "Over by"', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByLabelText('Total cost ৳24,350')).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳14,150')).toBeTruthy();
    expect(screen.getByLabelText('Due ৳10,200')).toBeTruthy();
    expect(screen.queryByLabelText(/^(Budget|Over by|Left) ৳/)).toBeNull();
    expect(screen.getByText('Across tours, you are owed ৳3,400')).toBeTruthy();
  });

  it('each row shows the cash in hand and how much of the cost is paid', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByLabelText('৳1,700 in treasure')).toBeTruthy();
    expect(screen.getByText('Paid ৳14,150 of ৳24,350')).toBeTruthy();
    expect(screen.queryByText(/^Over ৳/)).toBeNull();
    expect(screen.queryByText(/Spent ৳24,350 of ৳2,000/)).toBeNull();
  });

  it('each row shows the whole date range', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.getByText(/You are owed ৳3,400 · 10 – 13 Dec 2026|You are owed ৳3,400 · 10 Dec – 13 Dec 2026/)).toBeTruthy();
  });

  it('has no treasurer warning while the treasure holds money', async () => {
    const { show } = await rangamati();
    await show(<Tours />);
    expect(screen.queryByText(/^Treasurer (is short|paid)/)).toBeNull();
  });
});

describe('Overview: the gist', () => {
  it('leads with the treasure, then জমা and খরচ: ৳15,850 in, ৳14,150 out, ৳1,700 in hand', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    expect(screen.getByLabelText('Treasure, ৳1,700, cash in hand')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Money in ৳15,850' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Money out ৳14,150' })).toBeTruthy();
    expect(screen.getByLabelText('Paid ৳14,150')).toBeTruthy();
    expect(screen.getByLabelText('Due ৳10,200')).toBeTruthy();
    expect(screen.getByLabelText('Total cost ৳24,350')).toBeTruthy();
  });

  it('has one door into the money details, under the treasure and জমা খরচ already at the top', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    expect(screen.getByRole('button', { name: 'Money details, advances ৳13,850, ৳10,200 still due' })).toBeTruthy();
    // The panel at the top already has the treasure and money in and out; the tiles only repeated it.
    expect(screen.queryByRole('button', { name: /^Open treasure, / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Balance sheet, / })).toBeNull();
  });

  it('charts paid against cost per person; each row opens that person', async () => {
    const { show, tour, ids } = await rangamati();
    await show(<Overview />);
    // Ayon (into treasure) and Arif (resort advance) both paid ৳2,000; Nirob ৳9,970 of advances; Dip ৳1,880.
    expect(screen.getAllByText('Paid ৳2,000 · Cost ৳4,870')).toHaveLength(2);
    expect(screen.getByText('Paid ৳9,970 · Cost ৳4,870')).toBeTruthy();
    expect(screen.getByText('Paid ৳1,880 · Cost ৳4,870')).toBeTruthy();
    const nirob = screen.getByRole('button', { name: 'Nirob details' });
    expect(nirob.props.accessibilityValue.text).toBe('gets ৳3,400, paid ৳9,970, cost ৳4,870');
    await fireEvent.press(nirob);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/person?memberId=${ids.nirob}`);
  });

  it('charts spending by day, with the tour start marked', async () => {
    const { show } = await rangamati();
    await show(<Overview />);
    expect(screen.getByRole('header', { name: 'Spending by day' })).toBeTruthy();
    expect(screen.getByText('Tour starts')).toBeTruthy();
    expect(screen.getByLabelText(/^Spending by day: 24 Nov ৳2,000, 25 Nov ৳3,000, 28 Nov ৳6,500, 3 Dec ৳2,350, 11 Dec ৳300$/)).toBeTruthy();
  });
});

describe('the balance sheet and its views', () => {
  const open = async (view: string) => {
    const app = await rangamati();
    mockParams = { id: app.tour.id, view } as typeof mockParams;
    await app.show(<Ledger />);
    return app;
  };

  it('puts জমা and খরচ side by side, oldest first, and they come to the treasure', async () => {
    await open('all');
    expect(screen.getByLabelText('Money in ৳15,850')).toBeTruthy();
    expect(screen.getByLabelText('Money out ৳14,150')).toBeTruthy();
    expect(screen.getByLabelText('In − out = treasure ৳1,700')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dhaka to Rangamati Ticket, Nirob paid it as an advance, 28 Nov 2026, in ৳6,500, out ৳6,500' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Comilla Bus Stoppage Sweets, Paid from the treasure by Nirob, .*, out ৳300$/ })).toBeTruthy();
    expect(screen.getByLabelText('Total, in ৳15,850, out ৳14,150')).toBeTruthy();
    expect(screen.getByText('Not in the sheet yet: ৳10,200 still due to sellers.')).toBeTruthy();
  });

  it('shows spending in a plain colour: red is kept for money still owed', async () => {
    await open('all');
    const colour = (node: ReturnType<typeof screen.getByText>) => StyleSheet.flatten(node.props.style).color;
    expect(colour(within(screen.getByLabelText('Money out ৳14,150')).getByText('৳14,150'))).not.toBe(colors.owes);
    const sweets = screen.getByRole('button', { name: /^Comilla Bus Stoppage Sweets, / });
    expect(colour(within(sweets).getByText('৳300'))).not.toBe(colors.owes);
    await open('treasure');
    expect(colour(within(screen.getByLabelText('Spent from it ৳300')).getByText('৳300'))).not.toBe(colors.owes);
  });

  it('the treasure view is a cash book with what each treasurer holds', async () => {
    await open('treasure');
    expect(screen.getByLabelText('Into treasure ৳2,000')).toBeTruthy();
    expect(screen.getByLabelText('Spent from it ৳300')).toBeTruthy();
    expect(screen.getByLabelText('Cash in hand ৳1,700')).toBeTruthy();
    expect(screen.getByText('Treasurer Nirob holds ৳1,700')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Ayon Vai, Into the treasure, .*, in ৳2,000, cash ৳2,000$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Comilla Bus Stoppage Sweets, .*, out ৳300, cash ৳1,700$/ })).toBeTruthy();
    expect(screen.queryByText('Dhaka to Rangamati Ticket')).toBeNull();
  });

  it('the advances view totals each person', async () => {
    await open('advances');
    expect(screen.getByLabelText('Nirob, ৳9,970 in advances')).toBeTruthy();
    expect(screen.getByLabelText('Arif Vai, ৳2,000 in advances')).toBeTruthy();
    expect(screen.getByLabelText('Dip Da, ৳1,880 in advances')).toBeTruthy();
    // The All advances total, and the same figure in the sheet's footer.
    expect(screen.getAllByText('৳13,850').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Comilla Bus Stoppage Sweets')).toBeNull();
  });

  it('the due view lists each booking still owed', async () => {
    const { tour } = await open('due');
    expect(screen.getByRole('button', { name: 'Rangadip Resort, ৳7,700 due of ৳10,700' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Parjatan Corporation Hotel, ৳2,500 due of ৳4,500' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(expect.stringMatching(new RegExp(`^/tour/${tour.id}/expense-form\\?expenseId=`)));
  });

  it('switches views with the chips', async () => {
    await open('all');
    await fireEvent.press(screen.getByRole('button', { name: 'Show due' }));
    expect(screen.getByRole('button', { name: 'Rangadip Resort, ৳7,700 due of ৳10,700' })).toBeTruthy();
  });
});

describe('Share summary', () => {
  it('sends only the totals and each person: paid, cost, and + to get back or − to pay', async () => {
    const { service, tour } = await rangamati();
    const text = formatTourText(service.tourSummary(tour.id), 'Rangamati 2026', '10–13 Dec 2026', 'summary');
    expect(text).toBe([
      'Rangamati 2026 · 10–13 Dec 2026\n5 people',
      'Total collected: ৳15,850\nTotal cost: ৳24,350\nCost per person: ৳4,870\nStill to pay the sellers: ৳10,200',
      [
        'Per person: paid · cost · status',
        'Nirob: paid ৳9,970 · cost ৳4,870 · +৳3,400 (holds ৳1,700 of the treasure)',
        'Sagar Da: paid ৳0 · cost ৳4,870 · −৳4,870',
        'Dip Da: paid ৳1,880 · cost ৳4,870 · −৳2,990',
        'Ayon Vai: paid ৳2,000 · cost ৳4,870 · −৳2,870',
        'Arif Vai: paid ৳2,000 · cost ৳4,870 · −৳2,870',
      ].join('\n'),
      '+ gets money back at settle · − has to pay',
    ].join('\n\n'));
    // Nothing else: no expense list, no categories.
    expect(text).not.toMatch(/Sweets|By category|Resort/);
  });

  it('says settled once everyone has settled, and gives one cost when it is the same for all', async () => {
    const { service } = await rangamati();
    const t = service.startTour('Sajek', 'Nirob', '2026-12-20', '2026-12-21', true);
    const me = service.tourSummary(t.id).members[0].id;
    const sagar = service.addMember(t.id, 'Sagar Da', false).id;
    service.addExpense({ tourId: t.id, title: 'Jeep', category: 'Transport', amount: 200000, payerId: me, sharedBy: [me, sagar], date: '2026-12-20' });
    const open = formatTourText(service.tourSummary(t.id), 'Sajek', '20–21 Dec', 'summary');
    expect(open).toContain('Total collected: ৳2,000\nTotal cost: ৳2,000\nCost per person: ৳1,000');
    expect(open).toContain('Nirob: paid ৳2,000 · cost ৳1,000 · +৳1,000');
    expect(open).toContain('Sagar Da: paid ৳0 · cost ৳1,000 · −৳1,000');
    service.recordPayment(t.id, sagar, me, 100000, '2026-12-21');
    const done = formatTourText(service.tourSummary(t.id), 'Sajek', '20–21 Dec', 'summary');
    expect(done).toContain('Sagar Da: paid ৳0 · cost ৳1,000 · settled');
  });

  it('has its own Share summary button', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const { service, tour, show } = await rangamati();
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share summary' }));
    const sent = share.mock.calls[0][0].message ?? '';
    const dates = sent.split('\n')[0].split(' · ')[1];
    expect(sent).toBe(formatTourText(service.tourSummary(tour.id), 'Rangamati 2026', dates, 'summary'));
    expect(sent).toContain('Nirob: paid ৳9,970 · cost ৳4,870 · +৳3,400');
    share.mockRestore();
  });
});

describe('Share as image', () => {
  it('the picture shows what was collected and spent, the facts and each person, from the same figures as the text', async () => {
    const { show } = await rangamati();
    await show(<ShareImage />);
    expect(screen.getByLabelText('Summary picture of Rangamati 2026')).toBeTruthy();
    expect(screen.getByText('Collected')).toBeTruthy();
    expect(screen.getByText('Total cost')).toBeTruthy();
    // The picture goes to the group in English only; the app's own screens keep জমা and খরচ.
    expect(screen.queryByText('জমা')).toBeNull();
    expect(screen.queryByText('খরচ')).toBeNull();
    expect(screen.getByText('৳15,850')).toBeTruthy();
    expect(screen.getByText('৳24,350')).toBeTruthy();
    expect(screen.getByText('Cost per person')).toBeTruthy();
    expect(screen.getByText('Treasure in hand')).toBeTruthy();
    expect(screen.getByText('Still to pay the sellers')).toBeTruthy();
    expect(screen.getByText('holds ৳1,700 treasure')).toBeTruthy();
    expect(screen.getByText('+৳3,400')).toBeTruthy();
    expect(screen.getByText('−৳4,870')).toBeTruthy();
    expect(screen.getAllByText('−৳2,870')).toHaveLength(2);
    expect(screen.getByText('৳9,970')).toBeTruthy();
  });

  it('captures the card and opens the share sheet with the picture', async () => {
    const { show } = await rangamati();
    await show(<ShareImage />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share image' }));
    expect(captureRef).toHaveBeenCalledWith(expect.anything(), { format: 'png', quality: 1, result: 'data-uri' });
    // useInternalStorage: the library's file provider cannot share from the external cache, so the share failed on the phone.
    expect(RNShare.open).toHaveBeenCalledWith({ url: 'data:image/png;base64,AAAA', type: 'image/png', filename: 'Rangamati 2026 summary', failOnCancel: false, useInternalStorage: true });
  });

  it('says so when the picture cannot be made', async () => {
    (captureRef as jest.Mock).mockRejectedValueOnce(new Error('no view'));
    const { show } = await rangamati();
    await show(<ShareImage />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share image' }));
    expect(await screen.findByText('Could not make the picture. Please try again.')).toBeTruthy();
  });

  it('saves the picture to the phone, where the Gallery finds it', async () => {
    const { show } = await rangamati();
    await show(<ShareImage />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save to phone' }));
    expect(await screen.findByText('Saved to the Gallery, in Pictures/Ghoraghuri')).toBeTruthy();
    expect(RNFS.mkdir).toHaveBeenCalledWith('/pictures/Ghoraghuri');
    const [path, data, encoding] = (RNFS.writeFile as jest.Mock).mock.calls[0];
    expect(path).toMatch(/^\/pictures\/Ghoraghuri\/Rangamati 2026 summary \d{8}-\d{6}\.png$/);
    expect([data, encoding]).toEqual(['AAAA', 'base64']);
    expect(RNFS.scanFile).toHaveBeenCalledWith(path);
  });

  it('says so when the picture cannot be saved', async () => {
    (RNFS.writeFile as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    const { show } = await rangamati();
    await show(<ShareImage />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save to phone' }));
    expect(await screen.findByText('Could not save the picture. Please try again.')).toBeTruthy();
  });

  it('is opened from Overview', async () => {
    const { show, tour } = await rangamati();
    await show(<Overview />);
    await fireEvent.press(screen.getByRole('button', { name: 'Share as image' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/tour/${tour.id}/share-image`);
  });
});

describe('People summary', () => {
  // "Money in", as on the Overview tile: "paid" there means paid to sellers, a different number.
  it('leads with the total cost, money in and the treasure', async () => {
    const { show } = await rangamati();
    await show(<People />);
    expect(screen.getByLabelText('Tour summary: total cost ৳24,350, money in ৳15,850, treasure ৳1,700')).toBeTruthy();
    expect(screen.getByText('Money in')).toBeTruthy();
    expect(screen.getByText('Cost per person ৳4,870 · Still to pay the sellers ৳10,200')).toBeTruthy();
  });

  it('each person shows paid and cost, and how the paid splits', async () => {
    const { show } = await rangamati();
    await show(<People />);
    expect(screen.getByText('Paid ৳9,970 · Cost ৳4,870')).toBeTruthy();
    expect(screen.getByText('Advance ৳9,970')).toBeTruthy();
    expect(screen.getByText('Into treasure ৳2,000')).toBeTruthy();
    expect(screen.getByText('Paid ৳0 · Cost ৳4,870')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nirob details' }).props.accessibilityValue.text)
      .toBe('Owner, Treasurer, gets ৳3,400, Paid ৳9,970 · Cost ৳4,870, Advance ৳9,970');
  });

  it('the totals come before the people, and adding a person comes after them', async () => {
    const { show } = await rangamati();
    await show(<People />);
    const json = JSON.stringify(screen.toJSON());
    expect(json.indexOf('Tour summary')).toBeLessThan(json.indexOf('Nirob'));
    expect(json.indexOf('Arif Vai')).toBeLessThan(json.indexOf('Add person'));
  });
});

describe('Packing suggestions', () => {
  it('does not suggest Medicine when medicine is already on the list', async () => {
    const { service, tour, show } = await rangamati();
    service.addPackingItem(tour.id, 'Paracetamol tabs');
    await show(<Packing />);
    expect(screen.queryByText('Medicine')).toBeNull();
  });

  it('still suggests Medicine on a list without any', async () => {
    const { service, tour, show } = await rangamati();
    service.addPackingItem(tour.id, 'Towel');
    await show(<Packing />);
    expect(screen.getByText('Medicine')).toBeTruthy();
  });
});
