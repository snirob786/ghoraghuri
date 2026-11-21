import { Tabs } from 'expo-router';
import { Receipt, Scale, Users, Wallet } from 'lucide-react-native';
import { colors } from '../../../src/theme/tokens';
import { TabIcon, TabLabel } from '../../../src/ui/TabItem';

export const tabs = [
  { name: 'index', title: 'Overview', icon: Wallet },
  { name: 'expenses', title: 'Expenses', icon: Receipt },
  { name: 'settle', title: 'Settle', icon: Scale },
  { name: 'people', title: 'People', icon: Users },
] as const;

/** Routes in this folder that are pushed onto, not shown in the tab bar. */
export const hiddenRoutes = ['expense-form', 'money-in', 'activity'] as const;

export default function TourLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.teal,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarLabel: ({ focused, color }) => <TabLabel title={t.title} focused={focused} color={String(color)} />,
            tabBarIcon: ({ focused, color }) => <TabIcon icon={t.icon} focused={focused} color={String(color)} />,
          }}
        />
      ))}
      {hiddenRoutes.map((name) => (
        <Tabs.Screen key={name} name={name} options={{ href: null }} />
      ))}
    </Tabs>
  );
}
