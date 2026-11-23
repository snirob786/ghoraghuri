import { createNavigationContainerRef, NavigationContainer, type InitialState, type LinkingOptions, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { cloudEnabled, webBaseUrl } from '../cloud/config';
import { linkingFor } from '../cloud/people';
import Account from '../screens/Account';
import Activity from '../screens/Activity';
import Backup from '../screens/Backup';
import EditTour from '../screens/EditTour';
import HowItWorks from '../screens/HowItWorks';
import Join from '../screens/Join';
import ExpenseForm from '../screens/ExpenseForm';
import MoneyIn from '../screens/MoneyIn';
import NewTour from '../screens/NewTour';
import Person from '../screens/Person';
import Tours from '../screens/Tours';
import Waiting from '../screens/Waiting';
import { colors } from '../theme/tokens';
import TourTabs from './tourTabs';

const Stack = createNativeStackNavigator();

// test seam: tests drive back/system-back and read the current route through this ref.
export const navigationRef = createNavigationContainerRef<ParamListBase>();

// Invite links (ghoraghuri://j/<token>, and <webBaseUrl>/j/<token> once App Links are set up) open Join.
const linking = cloudEnabled ? (linkingFor(webBaseUrl) as unknown as LinkingOptions<ParamListBase>) : undefined;

/** Tours list at the root; a tour is the tabs with the forms and the activity log pushed above them. */
export default function AppNavigator({ initialState }: { initialState?: InitialState }) {
  return (
    <NavigationContainer ref={navigationRef} initialState={initialState} linking={linking}>
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.sand } }}>
        <Stack.Screen name="Tours" component={Tours} />
        <Stack.Screen name="NewTour" component={NewTour} />
        <Stack.Screen name="Backup" component={Backup} />
        <Stack.Screen name="Account" component={Account} />
        <Stack.Screen name="Tour" component={TourTabs as any} />
        <Stack.Screen name="ExpenseForm" component={ExpenseForm} />
        <Stack.Screen name="MoneyIn" component={MoneyIn} />
        <Stack.Screen name="Person" component={Person} />
        <Stack.Screen name="EditTour" component={EditTour} />
        <Stack.Screen name="Activity" component={Activity} />
        <Stack.Screen name="Waiting" component={Waiting} />
        <Stack.Screen name="Join" component={Join} />
        <Stack.Screen name="HowItWorks" component={HowItWorks} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
