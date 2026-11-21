# Ghoraghuri

Ghoraghuri is a small trip-cost splitter for friends travelling together in Bangladesh. One owner keeps the books on their own phone: add people, note who holds the money pot, record contributions and expenses, and the app works out who owes whom and a short list of payments to settle up. Everything is stored locally in SQLite (no account, no server) and the tour details can be copied or shared as text, for example into a WhatsApp group. Built with Expo / React Native, TypeScript and expo-router, for Android and iPhone only.

## Run

```bash
npm install
npx expo start
```

Open it in Expo Go or a development build on a phone (`npm run android` / `npm run ios` also work with an emulator or simulator).

## Test

```bash
npx jest            # unit and screen tests
npx tsc --noEmit    # type check
```

## Icons

The app icon, Android adaptive icon and splash image are rendered from logo B by a script (uses `sharp`, which installs a prebuilt binary):

```bash
npm run icons
```

It writes `assets/icon.png`, `assets/adaptive-icon.png` and `assets/splash-icon.png`. The taka sign is drawn as vector paths, so no fonts are needed.

## Build and release (owner steps)

These need the owner's own Expo, Apple and Google accounts, so they have not been run by the developers.

**Before the first store upload, confirm the app identity in `app.json`.** The Android package and iOS bundle identifier are placeholders (`com.ghoraghuri.app`), as are the name, slug and scheme. They cannot be changed after the app is published.

One-time setup:

```bash
npm i -g eas-cli
eas login
eas build:configure      # only if eas.json is missing; one is already included
```

Profiles in `eas.json`: `development` (dev client, internal), `preview` (internal distribution, Android as an APK) and `production` (store builds, auto-incrementing build number).

Android (APK you can install directly on a phone):

```bash
eas build --platform android --profile preview
```

Download the APK from the link EAS prints and install it. For the Play Store use `--profile production` (an app bundle) and `eas submit --platform android`; a Google Play developer account costs a one-time US$25.

iPhone:

```bash
eas build --platform ios --profile preview
```

This needs an Apple Developer account (US$99 per year). Internal distribution requires registering test devices (`eas device:create`); for wider testing use `--profile production` then `eas submit --platform ios` and install through TestFlight.

## Manual device checklist

Run on a real Android phone and an iPhone with the preview build. Nothing below has been checked on a device by the developers; only the automated tests, type check and a JS bundle export were run, so every visual and platform behaviour is unverified.

1. Create a tour named "Bandarban Tour" (you are the owner, "Nirob").
2. Add 4 more people: Ayon, Arif, Sagar Da, Dip. Mark Sagar Da as the pot holder.
3. Enter the 4 contributions to Sagar Da: Nirob ৳3,560, Ayon ৳3,500, Arif ৳3,900, Dip ৳3,000.
4. Enter these 22 expenses, all paid by Sagar Da and shared equally by all 5 people:
   Resort 7000 (Stay); Cng to sangu 200 (Transport); Sangu boat 1600 (Transport); Restaurant auto 50 (Transport); Sangu river snacks 220 (Food); Lunch 2100 (Food); Transport to Nilachol 400 (Transport); Morning breakfast 380 (Food); Meghla to resort 100 (Transport); Food in resort 3000 (Food); Debotakhum form 50 (Activities); guide fee 1100 (Activities); lunch fee 1200 (Food); Bazar to Debotakhum 800 (Transport); Debotakhum transport 2700 (Transport); boat and life jacket 1000 (Activities); Meghla ticket and food 460 (Activities); Nilachol to resort 220 (Transport); Nilachol swing 200 (Activities); Nilachol chips 50 (Food); Meghla to resort 100 (Transport); Debotakhum 150 (Other).
5. Confirm balances: Nirob −৳1,056, Ayon −৳1,116, Arif −৳716, Sagar +৳4,504, Dip −৳1,616, and Sagar's pot shows "short ৳9,120".
6. Copy the details and paste into WhatsApp, both the short and the full version. The Bangla name and the ৳ sign must arrive intact.
7. Mark the 4 payments as settled and confirm the tour shows as settled.
8. Edit the Lunch expense and confirm the "reopened" notice appears and the activity log has an entry for the edit.
9. Export a backup, then restore it on a clean install (or after deleting the tour) and confirm the balances are identical.
10. Turn on airplane mode and add another expense; it must work fully offline.
11. Check large text sizes (system font scale up) and a screen reader (TalkBack / VoiceOver): amounts should be read in words, for example "owes 1,056 taka".
12. Confirm the bKash button opens the bKash app, or its store listing if the app is not installed.
13. Check the app icon, adaptive icon (round and squircle masks) and the splash screen look right on both platforms.
