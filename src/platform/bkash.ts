import { Linking, Platform } from 'react-native';

const BKASH_SCHEME = 'bkash://';
const PLAY_WEB = 'https://play.google.com/store/apps/details?id=com.bkash.customerapp';

const storeListings = (): string[] =>
  Platform.select({
    android: ['market://details?id=com.bkash.customerapp', PLAY_WEB],
    default: ['https://apps.apple.com/app/id1051331043'],
  });

/**
 * Opens the bKash app, or its store listing when that fails (not installed).
 * canOpenURL is avoided: it needs a manifest <queries> entry on Android 11+.
 * Nothing is prefilled or stored, and it never throws.
 */
export async function openBkash(): Promise<void> {
  try {
    await Linking.openURL(BKASH_SCHEME);
    return;
  } catch {
    // Not installed: fall through to the store.
  }
  for (const url of storeListings()) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // Try the next listing; nothing more to do after the last.
    }
  }
}
