# Ghoraghuri

> **Your data lives only on this phone.** There is no account and no cloud copy. If the phone is lost, reset or replaced, every tour is gone unless the owner has exported a backup from the **Backup** screen (on the tours list) and kept that text somewhere safe.

Ghoraghuri is a small trip-cost splitter for friends travelling together in Bangladesh. One owner keeps the books on their own phone: add people, note who holds the money pot, record contributions and expenses, and the app works out who owes whom and a short list of payments to settle up. Everything is stored locally in SQLite (no account, no server) and the tour details can be copied or shared as text, for example into a WhatsApp group. Built with Expo / React Native, TypeScript and expo-router, for Android and iPhone only.

On Settle up, **Pay with bKash** copies the amount to the clipboard before opening bKash, so it can be pasted into bKash's amount box.

## Run

```bash
npm install
npx expo start
```

Open it in Expo Go or a development build on a phone (`npm run android` / `npm run ios` also work with an emulator or simulator).

Expo Go is enough for trying the app today: every native module it uses (`expo-sqlite`, `expo-clipboard`, `expo-crypto`, `expo-font`, `expo-splash-screen`, `expo-linking`) ships inside Expo Go for SDK 58, so no custom native code is needed. Use a matching Expo Go version (SDK 58). Expo Go is **not** enough if your Expo Go does not match SDK 58, or if a native module that Expo Go does not include is added later; then build the development client (`expo-dev-client` is installed) with `eas build --profile development` and open the project in that instead. The app icon, splash screen, bundle identifiers and the iOS `bkash` query scheme from `app.json` only take effect in a real build, not in Expo Go.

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

**Data is stored only on the phone.** Reinstalling the app, clearing its storage or moving to a new phone loses every tour. Before any of those, export a backup from the Backup screen and restore it afterwards.

**First build prompt.** `eas.json` sets `"appVersionSource": "remote"`, so EAS keeps the build number on its servers. On the first `eas build` the CLI asks whether to initialise the remote version (and may offer to read it from `app.json`); answer yes. Later production builds increment it automatically.

**React Compiler is off.** `experiments.reactCompiler` is `false` in `app.json` because it has not been verified against screens that read the database directly; a stale number there would be a money bug. It can be turned back on after testing every screen on a device.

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
5. Confirm balances: Nirob −৳1,056, Ayon −৳1,116, Arif −৳716, Sagar +৳4,504, Dip −৳1,616, and Sagar's pot shows "short ৳9,120". Check that "+ Expense", tapping an expense row, "Record money in" and "Activity log" each open their own screen (not the Overview), that the system back (Android) returns to where you were, and that "Tours" at the top of the Overview leaves the tour on an iPhone.
6. Copy the details and paste into WhatsApp, both the short and the full version. Bangla titles and the ৳ sign must arrive intact, and no person's name or balance may appear.
7. Mark the 4 payments as settled and confirm the tour shows as settled, with no pot line or "Pot is short" warning. Undo one payment on the Settle screen and confirm it is needed again, then mark it paid again. Delete and re-enter one contribution on Record money in.
8. Check on Android that the keyboard does not cover the Save button on New tour, the People add form, the expense form, Record money in and Backup restore.
9. Edit the Lunch expense and confirm the "reopened" notice appears and the activity log has an entry for the edit.
10. Export a backup, then restore it on a clean install (or after deleting the tour) and confirm the balances are identical.
11. Turn on airplane mode and add another expense; it must work fully offline.
12. Check large text sizes (system font scale up) and a screen reader (TalkBack / VoiceOver): amounts should be read in words, for example "owes 1,056 taka".
13. Confirm the bKash button opens the bKash app, or its store listing if the app is not installed.
14. Check the app icon, adaptive icon (round and squircle masks) and the splash screen look right on both platforms.
