import { tabs } from '../../src/navigation/tourTabs';

describe('Tour tab layout', () => {
  it('shows exactly four tabs in order', () => {
    expect(tabs.map((t) => t.title)).toEqual(['Overview', 'Expenses', 'Settle', 'People']);
    expect(tabs.map((t) => t.name)).toEqual(['Overview', 'Expenses', 'Settle', 'People']);
  });
});
