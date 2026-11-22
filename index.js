/** @format */
// MUST be first: Hermes has no crypto.getRandomValues, which new ids rely on.
import 'react-native-get-random-values';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);
