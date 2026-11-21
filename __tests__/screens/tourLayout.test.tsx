import { hiddenRoutes, tabs } from '../../app/tour/[id]/_layout';

jest.mock('expo-router', () => ({ Tabs: Object.assign(() => null, { Screen: () => null }) }));

describe('Tour tab layout', () => {
  it('shows exactly four tabs and hides the form routes', () => {
    expect(tabs.map((t) => t.title)).toEqual(['Overview', 'Expenses', 'Settle', 'People']);
    expect([...hiddenRoutes]).toEqual(['expense-form', 'money-in', 'activity']);
    expect(tabs.map((t) => t.name)).not.toContain('money-in');
  });
});
