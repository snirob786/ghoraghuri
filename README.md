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

## Cloud sign-in and sync

Sign-in (Google or an emailed code) and syncing trips through Supabase stay switched off until three values are filled in, in `src/cloud/config.ts`. While any of them is empty, the app works fully offline as before, and the Tours screen shows "Cloud sign-in is not set up yet".

1. **Supabase project.** Push the schema with `supabase link --project-ref <ref>` and then `supabase db push` (migrations are in `supabase/migrations`). Then copy, from Project Settings > API:
   - `supabaseUrl`: the Project URL.
   - `supabaseAnonKey`: the `anon` `public` key. It is meant to be public: row security protects the data. **Never** put the `service_role` key in the app.
2. **Google.** In Google Cloud console > APIs & Services > Credentials, create two OAuth clients:
   - A **Web application** client. Its client id is `googleWebClientId`. Put this id and its secret in Supabase > Authentication > Providers > Google.
   - An **Android** client for package `com.ghoraghuri.app` with the SHA-1 of the key that signs the APK (`cd android && ./gradlew signingReport`). Without it, Google sign-in fails with `DEVELOPER_ERROR`. A new signing key needs a new SHA-1 here.
3. **Email codes.** In Supabase > Authentication > Email Templates > Magic Link, put the code in the email, for example `Your Ghoraghuri code is {{ .Token }}`. The app asks for the 6-digit code, so no link or deep link is needed. Set up custom SMTP (for example Resend) before real use, because the built-in mailer sends only a few emails an hour.
4. Rebuild the APK. These values are compiled into the app, so commit them only if you are happy for them to be public. The anon key is public anyway, but keep the repository private if you prefer.

How it works on the phone: the login session is kept in the Android Keystore (`react-native-keychain`), not in the trip database or in backups. Sync runs when the app starts, when it comes back to the front, a few seconds after each change, and when you pull down on Tours. Every row is sent with the server version it was based on, so the phone's clock never decides which edit wins. The server side is `sync_push` and `sync_pull` in `supabase/migrations/20261124000000_sync.sql`, tested by `supabase test db`.

### Invite links

The owner shares links from People ("Invite link" for the whole trip, "Invite Ayon" for one name). A link is `<webBaseUrl>/j/<token>`, with `webBaseUrl` in `src/cloud/config.ts` (the website's address, no trailing slash). While `webBaseUrl` is empty the app shares `ghoraghuri://j/<token>`, which opens only on phones with the app installed. The app already opens `ghoraghuri://j/<token>` links (intent filter in `android/app/src/main/AndroidManifest.xml`) and, once `webBaseUrl` is set, it also reads `https` links handed to it.

To make `https` links open the app straight away (Android App Links), once the domain and the release signing key are final:

1. Get the SHA-256 fingerprint of the key that signs the release APK: `cd android && ./gradlew signingReport`.
2. Serve `https://<domain>/.well-known/assetlinks.json` from the website:

   ```json
   [{ "relation": ["delegate_permission/common.handle_all_urls"],
      "target": { "namespace": "android_app", "package_name": "com.ghoraghuri.app",
                  "sha256_cert_fingerprints": ["<SHA-256 from step 1>"] } }]
   ```
3. Add this inside the `MainActivity` `<activity>` in `AndroidManifest.xml`, with your domain, and rebuild:

   ```xml
   <intent-filter android:autoVerify="true">
       <action android:name="android.intent.action.VIEW" />
       <category android:name="android.intent.category.DEFAULT" />
       <category android:name="android.intent.category.BROWSABLE" />
       <data android:scheme="https" android:host="<domain>" android:pathPrefix="/j/" />
   </intent-filter>
   ```

Without these steps an `https` link opens the website, which offers "Get the app".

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
