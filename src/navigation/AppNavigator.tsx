import { createNavigationContainerRef, NavigationContainer, type InitialState, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Activity from '../screens/Activity';
import Backup from '../screens/Backup';
import EditTour from '../screens/EditTour';
import ExpenseForm from '../screens/ExpenseForm';
import Ledger from '../screens/Ledger';
import ShareImage from '../screens/ShareImage';
import MoneyIn from '../screens/MoneyIn';
import NewTour from '../screens/NewTour';
import Packing from '../screens/Packing';
import Person from '../screens/Person';
import PersonalMoney from '../screens/PersonalMoney';
import Tours from '../screens/Tours';
import TransferDetails from '../screens/TransferDetails';
import { colors } from '../theme/tokens';
import TourTabs from './tourTabs';

const Stack = createNativeStackNavigator();

// test seam: tests drive back/system-back and read the current route through this ref.
export const navigationRef = createNavigationContainerRef<ParamListBase>();

/** Tours list at the root; a tour is the tabs with the forms and the activity log pushed above them. */
export default function AppNavigator({ initialState }: { initialState?: InitialState }) {
  return (
    <NavigationContainer ref={navigationRef} initialState={initialState}>
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sand } }}>
        <Stack.Screen name="Tours" component={Tours} />
        <Stack.Screen name="NewTour" component={NewTour} />
        <Stack.Screen name="Backup" component={Backup} />
        <Stack.Screen name="Tour" component={TourTabs as any} />
        <Stack.Screen name="ExpenseForm" component={ExpenseForm} />
        <Stack.Screen name="MoneyIn" component={MoneyIn} />
        <Stack.Screen name="Ledger" component={Ledger} />
        <Stack.Screen name="ShareImage" component={ShareImage} />
        <Stack.Screen name="Person" component={Person} />
        <Stack.Screen name="PersonalMoney" component={PersonalMoney} />
        <Stack.Screen name="EditTour" component={EditTour} />
        <Stack.Screen name="Activity" component={Activity} />
        <Stack.Screen name="Packing" component={Packing} />
        <Stack.Screen name="TransferDetails" component={TransferDetails} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
