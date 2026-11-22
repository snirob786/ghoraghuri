import * as tabsLayout from '../../app/tour/[id]/(tabs)/_layout';

jest.mock('expo-router', () => ({
  Tabs: Object.assign(() => null, { Screen: () => null }),
  Stack: () => null,
}));

describe('Tour tab layout', () => {
  it('shows exactly four tabs and no hidden routes', () => {
    const { tabs } = tabsLayout;
    expect(tabs.map((t) => t.title)).toEqual(['Overview', 'Expenses', 'Settle', 'People']);
    expect(tabs.map((t) => t.name)).toEqual(['index', 'expenses', 'settle', 'people']);
    expect('hiddenRoutes' in tabsLayout).toBe(false);
  });
});
