# Ghoraghuri

> **Your data lives only on this phone.** There is no account and no cloud copy. If the phone is lost, reset or replaced, every tour is gone unless the owner has exported a backup from the **Backup** screen (on the tours list) and kept that text somewhere safe.

Ghoraghuri is a small trip-cost splitter for friends travelling together in Bangladesh. One owner keeps the books on their own phone: add people, choose a treasurer, add money to the tour budget, record expenses, and the app works out who owes whom and a short list of payments to settle up. Everything is stored locally in SQLite (no account, no server). Tour totals can be copied or shared as text, for example into a WhatsApp group; individual balances stay on each person's page and are never in the shared text.

Built with bare React Native 0.77 (React Native CLI, no Expo), TypeScript, React Navigation and op-sqlite. Android first; the iPhone project exists but is not set up yet (see below).

On Settle up, **Pay with bKash** copies the amount to the clipboard before opening bKash, so it can be pasted into bKash's amount box.

## Requirements

- Node 22.11 or newer
- JDK 17 and the Android SDK, with `ANDROID_HOME` pointing at it (for example `~/Library/Android/sdk` on a Mac)
- An Android phone with USB debugging on, or an emulator

## Run on a phone

```bash
npm install
npm start                 # Metro, the JavaScript server
npm run android           # in a second terminal: builds a debug app and installs it on the connected phone
```

`npm run devices` lists connected phones. If the phone cannot reach Metro over USB, run `npm run reverse`. `npm run logcat` shows the app's log.

## Test

```bash
npx jest            # unit, screen and navigation tests
npx tsc --noEmit    # type check
npm run lint        # ESLint
```

Jest runs in Node, not on the phone's JavaScript engine (Hermes), so a passing test run does not prove a change works on a device. Anything visible, any navigation and anything touching stored data should also be tried on a phone.

## Build an APK

```bash
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The APK is at `android/app/build/outputs/apk/release/app-release.apk`. Leave out `-PreactNativeArchitectures=arm64-v8a` to build for every CPU type (much slower; only needed for old or unusual phones and emulators).

Install it over the existing app, which keeps the app's data:

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

Never uninstall the app or clear its data to "fix" an install: that deletes every tour on the phone. Export a backup first if you must.

**Not ready to share or publish yet:**
- Release builds are signed with React Native's public debug key (`android/app/debug.keystore`). Anyone could sign an update with it, so do not hand these APKs to other people. Add a private release key before sharing or uploading to Google Play. Changing the key later means uninstalling, which deletes the data on that phone, so back up first.
- `targetSdk` is 34; Google Play requires a newer target for new apps.
- The app id `com.ghoraghuri.app` cannot be changed once the app is published. Confirm it before the first upload.

**Upgrading from the earlier Expo build:** that build kept its database at a different path. Tours created in it do not appear in this build. They are still on the phone as long as the app is not uninstalled or cleared.

## iPhone

Not set up yet. Before the first iPhone build, run `bundle install` and `cd ios && bundle exec pod install`, add the fonts in `assets/fonts` to the Xcode target and to `UIAppFonts` in `Info.plist`, and add the app icon images. Building needs Xcode and an Apple Developer account (US$99 per year).

## Icons

The app icon, Android launcher icons and splash image are rendered from logo B by a script (uses `sharp`, which installs a prebuilt binary):

```bash
npm run icons
```

## Manual device checklist

Run on a real Android phone with a release APK. Do not use a phone whose real tours you need: this checklist adds and deletes data.

1. Create a tour named "Bandarban Tour" (you are the owner, "Nirob").
2. Add 4 more people: Ayon, Arif, Sagar Da, Dip. Make Sagar Da the treasurer.
3. Add to the tour budget, given to Sagar Da: Nirob ৳3,560, Ayon ৳3,500, Arif ৳3,900, Dip ৳3,000.
4. Enter these 22 expenses, all paid by Sagar Da and shared equally by all 5 people:
   Resort 7000 (Stay); Cng to sangu 200 (Transport); Sangu boat 1600 (Transport); Restaurant auto 50 (Transport); Sangu river snacks 220 (Food); Lunch 2100 (Food); Transport to Nilachol 400 (Transport); Morning breakfast 380 (Food); Meghla to resort 100 (Transport); Food in resort 3000 (Food); Debotakhum form 50 (Activities); guide fee 1100 (Activities); lunch fee 1200 (Food); Bazar to Debotakhum 800 (Transport); Debotakhum transport 2700 (Transport); boat and life jacket 1000 (Activities); Meghla ticket and food 460 (Activities); Nilachol to resort 220 (Transport); Nilachol swing 200 (Activities); Nilachol chips 50 (Food); Meghla to resort 100 (Transport); Debotakhum 150 (Other).
5. Confirm balances: Nirob −৳1,056, Ayon −৳1,116, Arif −৳716, Sagar Da +৳4,504, Dip −৳1,616, and "Treasurer is short ৳9,120". Tap each person and check their page adds up to the same balance.
6. Check that "+ Expense", tapping an expense, "Add budget", "Edit" and "Activity log" each open their own screen, and that Android's back gesture returns to where you were.
7. Copy the details and paste into WhatsApp, both the short and the full version. Bangla titles and the ৳ sign must arrive intact, and no person's name or balance may appear.
8. Mark the 4 payments paid and confirm the tour shows as settled. Undo one payment on Settle and confirm it is needed again, then mark it paid again.
9. Edit the Lunch expense and confirm "Payments were recorded, but balances changed" appears and the activity log has the edit.
10. Export a backup, delete the tour from Edit, restore the backup and confirm the balances are identical.
11. Check the keyboard does not cover Save on New tour, Edit tour, People, the expense form, Add to tour budget and Backup restore.
12. Turn on airplane mode and add an expense; everything works offline.
13. Raise the system font size and turn on TalkBack: nothing is cut off, and amounts are read in words, for example "owes 1,056 taka". Put the font size back afterwards.
14. Confirm Pay with bKash opens the bKash app, or its store listing if bKash is not installed.
15. Check the launcher icon (round and squircle masks) and the splash screen.
