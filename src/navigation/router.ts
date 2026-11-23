import { StackActions, useFocusEffect, useNavigation, usePreventRemove as usePreventRemoveRN, useRoute } from '@react-navigation/native';

export { useFocusEffect };

/** While `prevent` is true a back gesture/button calls `onBlocked`; `repeat()` then performs the blocked navigation. */
export function usePreventRemove(prevent: boolean, onBlocked: (e: { repeat: () => void }) => void) {
  const nav = useNavigation();
  usePreventRemoveRN(prevent, ({ data }) => onBlocked({ repeat: () => nav.dispatch(data.action) }));
}

/** Tabs inside a tour; every other tour page is a stack screen pushed above them. */
const TAB: Record<string, string> = { expenses: 'Expenses', settle: 'Settle', people: 'People' };
const STACK: Record<string, string> = { waiting: 'Waiting', activity: 'Activity', edit: 'EditTour', person: 'Person', 'money-in': 'MoneyIn', 'expense-form': 'ExpenseForm' };

/**
 * Screens keep calling `router.push('/tour/<id>/settle')`-style paths; this maps them onto
 * React Navigation routes. shortcut: a fixed path table, not general URL matching; add a row when a screen is added.
 */
export function useRouter() {
  const nav = useNavigation();
  const go = (href: string, replace: boolean) => {
    // A second tap lands on a screen that is already covered: it must not stack a second, stale copy.
    if (!replace && !nav.isFocused()) return;
    const [path, query = ''] = href.split('?');
    const seg = path.split('/').filter(Boolean).map(decodeURIComponent);
    // Parsed by hand: React Native's URLSearchParams silently ignores string input.
    const params = Object.fromEntries(query.split('&').filter(Boolean).map((pair) => {
      const eq = pair.indexOf('=');
      return eq < 0 ? [decodeURIComponent(pair), ''] : [decodeURIComponent(pair.slice(0, eq)), decodeURIComponent(pair.slice(eq + 1))];
    }));
    const act = replace ? StackActions.replace : StackActions.push;
    // Tours is always the root, so going home unwinds instead of stacking a second copy.
    if (seg.length === 0) return nav.dispatch(StackActions.popToTop());
    if (seg[0] === 'backup') return nav.dispatch(act('Backup'));
    if (seg[0] === 'account') return nav.dispatch(act('Account'));
    if (seg[0] === 'new-tour') return nav.dispatch(act('NewTour'));
    if (seg[0] === 'how-it-works') return nav.dispatch(act('HowItWorks'));
    const id = seg[1];
    if (seg.length === 2) return nav.dispatch(act('Tour', { id }));
    if (TAB[seg[2]]) return (nav as any).navigate('Tour', { id, screen: TAB[seg[2]], params: { ...params, id } }, { pop: true });
    if (STACK[seg[2]]) return nav.dispatch(act(STACK[seg[2]], { ...params, id }));
    throw new Error(`Unknown route ${href}`);
  };
  return { push: (href: string) => go(href, false), replace: (href: string) => go(href, true), back: () => nav.goBack() };
}

export function useLocalSearchParams<T extends Record<string, string | undefined>>(): T {
  return (useRoute().params ?? {}) as T;
}
