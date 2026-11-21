import { Tabs } from 'expo-router';
import { Receipt, Scale, Users, Wallet } from 'lucide-react-native';
import { colors, fontFamily } from '../../../src/theme/tokens';
import { Icon } from '../../../src/ui/Icon';

const tabs = [
  { name: 'index', title: 'Overview', icon: Wallet },
  { name: 'expenses', title: 'Expenses', icon: Receipt },
  { name: 'settle', title: 'Settle', icon: Scale },
  { name: 'people', title: 'People', icon: Users },
] as const;

export default function TourLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.teal,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fontFamily.semibold, fontSize: 11 },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarIcon: ({ color }) => <Icon icon={t.icon} color={String(color)} />,
          }}
        />
      ))}
    </Tabs>
  );
}
