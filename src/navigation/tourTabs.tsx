import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { RouteProp } from '@react-navigation/native';
import { Receipt, Scale, Users, Wallet } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Expenses from '../screens/Expenses';
import Overview from '../screens/Overview';
import People from '../screens/People';
import Settle from '../screens/Settle';
import { colors } from '../theme/tokens';
import { TabIcon, TabLabel } from '../ui/TabItem';

/** The four tabs of a tour. Forms and the activity log are stack screens beside this group, not tabs. */
export const tabs = [
  { name: 'Overview', title: 'Overview', icon: Wallet, component: Overview },
  { name: 'Expenses', title: 'Expenses', icon: Receipt, component: Expenses },
  { name: 'Settle', title: 'Settle', icon: Scale, component: Settle },
  { name: 'People', title: 'People', icon: Users, component: People },
] as const;

const Tab = createBottomTabNavigator();

export default function TourTabs({ route }: { route: RouteProp<{ Tour: { id: string } }, 'Tour'> }) {
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.teal,
        tabBarInactiveTintColor: colors.muted,
        // Fixed height + bottom padding: the labels were being clipped by the gesture bar.
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 68 + insets.bottom, paddingTop: 8, paddingBottom: 8 + insets.bottom },
        tabBarItemStyle: { gap: 2 },
      }}
    >
      {tabs.map((t) => (
        <Tab.Screen
          key={t.name}
          name={t.name}
          component={t.component}
          initialParams={{ id: route.params.id }}
          options={{
            title: t.title,
            tabBarLabel: ({ focused, color }) => <TabLabel title={t.title} focused={focused} color={String(color)} />,
            tabBarIcon: ({ focused, color }) => <TabIcon icon={t.icon} focused={focused} color={String(color)} />,
          }}
        />
      ))}
    </Tab.Navigator>
  );
}
