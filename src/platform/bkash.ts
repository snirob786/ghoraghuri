import { Linking, Platform } from 'react-native';

const BKASH_SCHEME = 'bkash://';

const storeListing = () =>
  Platform.select({
    android: 'market://details?id=com.bkash.customerapp',
    default: 'https://apps.apple.com/app/id1051331043',
  });

/**
 * Opens the bKash app, or its store listing when it is not installed.
 * Nothing is prefilled or stored, and it never throws.
 */
export async function openBkash(): Promise<void> {
  try {
    if (await Linking.canOpenURL(BKASH_SCHEME)) {
      await Linking.openURL(BKASH_SCHEME);
      return;
    }
    await Linking.openURL(storeListing());
  } catch {
    // Nothing more to try; the user can open bKash by hand.
  }
}
