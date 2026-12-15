# Ghoraghuri: progress

What is built, what is not, and what is next. Update this file in the same change that ships a feature.

Last updated: 2026-12-15. Branch of record: `develop`. Stack: bare React Native CLI, TypeScript, SQLite on the phone, Android first. No account, no server.

Legend: ✅ done · 🟡 partly done · ⬜ not started

## Core

| Feature | Status | Notes |
|---|---|---|
| Money maths: integer paisa, equal and custom splits, balances | ✅ | Pure module, heavily unit tested |
| Settle-up payments (greedy matching, "a few payments") | ✅ | Not a proven minimum |
| Local SQLite storage with stable ids and updated times | ✅ | Ready for a later cloud phase |
| Activity log of every change | ✅ | Transactional with the change |
| Owner rules (one owner per tour, only the owner edits) | ✅ | |

## Tours and people

| Feature | Status | Notes |
|---|---|---|
| Create tour, tours list | ✅ | |
| Edit and delete tour | ✅ | |
| Add, remove and re-add people | ✅ | Removal needs a zero balance |
| Treasurer (who holds the pot), changeable | ✅ | |
| Person details page | ✅ | Put-in and personal money live here |

## Money

| Feature | Status | Notes |
|---|---|---|
| Add, edit, delete expenses | ✅ | Payer required |
| Equal and custom splits (exact amounts) | ✅ | Save is blocked until they add up |
| Tour budget: money in, spent, left | ✅ | |
| Personal money and personal expenses | ✅ | Never change who owes whom |
| Record payments, undo payments, delete money in | ✅ | |
| Reopen notice when balances change after payments | ✅ | |
| Pay with bKash (opens the app, copies the amount) | ✅ | No number or amount prefilled |

## Screens and experience

| Feature | Status | Notes |
|---|---|---|
| Overview: minimal summary, Settle up preview, tappable expense summary | ✅ | Header shows budget and left only |
| Category legend opens Expenses filtered to that category | ✅ | |
| Expenses list with day groups, category chips, edited tag | ✅ | |
| Calendar date picker, form ergonomics, discard guard | ✅ | |
| Snackbar, pressed states, safe-area insets, accessibility labels | ✅ | |
| Brand look: teal, marigold, sand, soft header wash | ✅ | No blur by choice |
| Copy and share tour text (totals only) | ✅ | No individual figures sent |
| Activity log screen | ✅ | |
| Backup and restore (export a .json file, restore from a file or pasted text, with checks) | ✅ | File picker: @react-native-documents/picker 10.1.7 |
| Android Google backup (Auto Backup) | ✅ | Database only (25 MB cap); photos go along only on phone-to-phone transfer. Restore not yet tested |

## Hardening

| Item | Status | Notes |
|---|---|---|
| Backup validation: meaning checks, rollback on error | ✅ | |
| Safe ids and JSON-object activity values in backups | ✅ | |
| Defensive parsing of activity snapshots | ✅ | |
| Router params: path id wins over query | ✅ | |
| Reject `__proto__` / `constructor` ids in backups | ✅ | |
| Validate fields inside activity values per entity type | ⬜ | Needs a crafted backup to exploit |
| Real release signing (private keystore, not the debug key) | 🟡 | build.gradle reads GHORAGHURI_UPLOAD_* from ~/.gradle/gradle.properties; keystore not created yet, so release still falls back to the debug key |

## Build and device checks

| Item | Status | Notes |
|---|---|---|
| Release APK builds and updates in place on an Android phone | ✅ | arm64, signed with the debug key, existing data kept |
| Overview and header wash seen on a phone | ✅ | 2026-11-23, normal text size |
| Long names and large text seen on a phone | ⬜ | |
| Category tap, View all and Settle card tapped on a phone | ⬜ | Covered by Jest only |
| Launcher icon and cold-start screen seen on a phone | ⬜ | Icon resources changed 2026-11-23 |
| Faster builds | 🟡 | Gradle tuned. JS bundling is still about 55 s per release build: React Native always passes `--reset-cache` |
| Play Store App Bundle | ✅ | `./gradlew bundleRelease`: armeabi-v7a, arm64-v8a, x86_64; target API 36; 64-bit libraries 16 KB aligned; no INTERNET permission. Local phone builds pass `-PreactNativeArchitectures=arm64-v8a` |
| README matches the bare React Native setup | ⬜ | It still describes Expo, Expo Go and EAS |

## Not started

| Idea | Status | Notes |
|---|---|---|
| Spending pace: "budget lasts N more days" | ⬜ | Money logic: test first |
| Per-day spending strip | ⬜ | |
| Quick-add expense (remember last payer and category) | ⬜ | |
| Receipt photos | ⬜ | |
| Per-category budgets | ⬜ | |
| Bangla UI toggle (fonts already bundled) | ⬜ | |
| `PRODUCT.md` for the design tooling | ⬜ | |

## Shared trips: release 1 (next)

Design: `docs/superpowers/specs/2026-11-23-shared-trips-design.md`. Stack: Supabase (login with Google and email, Postgres, row security, `pg_cron`), our own sync on op-sqlite, Next.js web on Vercel Hobby. Each chunk ships on its own branch and leaves the app working offline as today.

| # | Chunk | Status | Done when |
|---|---|---|---|
| 0 | Accounts and keys: Supabase project, Google Cloud OAuth client, SMTP (Resend), Vercel project name fixed | ⬜ | Owner creates these. Check current free-plan limits first |
| 1 | Local schema for sync: `deletedAt` instead of `DELETE`, `userId`, `createdBy`/`updatedBy`, `status` (waiting/approved), actor on activity | ✅ | Upgrade test from today's schema. Deleted rows hidden from balances, exports and share text |
| 2 | Money code shareable with the web: `src/money` and `src/summary` stay in place, guarded by `__tests__/money/boundary.test.ts` (no move to `packages/core`, see design §11) | ✅ | Guard fails on a React Native or service import |
| 3 | Waiting entries in the money maths: only approved tour entries count. Personal expenses count straight away | ✅ | Test first. Tour budget and personal budget both on the person page |
| 4 | Cloud schema and row security: tours, members, expenses, transfers, activity, profiles (`isAdmin`), invites, claims | ✅ | pgTAP tests: visibility (member, treasurer, admin), personal money privacy, edit rule (b), approvals |
| 5 | Login on the phone: Google and email, profile with username, first-sign-in upload of existing trips, sign-out guard | 🟡 | Built: Google and emailed-code sign-in, username, first upload, sign-out guard, session in the Keychain. Waits for credentials; not seen on a phone |
| 6 | Sync: push with server version check, pull by server time, `mergedInto` remap, "N changes waiting" line | 🟡 | Built: `sync_push`/`sync_pull` with server version check (pgTAP) and phone sync (Jest, fake client). Not run against a real Supabase or on two phones |
| 7 | Treasurer approvals: "Waiting for treasurer" list, approve or reject, logged | 🟡 | Built: Waiting for treasurer list, approve and reject. Not seen on a phone |
| 8 | Invites: general and personal links, App Links (`assetlinks.json`), "Which one is you?", claims approved by owner | 🟡 | Built: general and personal links, `ghoraghuri://j/<token>`, "Which one is you?", claims. https App Links need the web address and signing fingerprint (README) |
| 9 | Search in Add people: username, name, exact email or phone, "findable" switches | 🟡 | Built: search in Add person, add or link straight to a name (`link_member`). Phone numbers are unverified: decision pending |
| 10 | Merge into one: database function, one person per trip | 🟡 | Built: Merge into one on the person page, offered when linking would make a second row |
| 11 | Web: Next.js sign-in, Tours, trip screens, add/edit expense, approvals, `/j/<token>` | 🟡 | Built in `web/` (Next.js): sign-in, trip screens, approvals, people tools. Not run against a real Supabase; not seen in a browser |
| 12 | "See what you owe" page (server route, service key never in the browser) | 🟡 | Built: `/j/<token>` with `invite_view` (pgTAP). Not seen in a browser |
| 13 | "How it works": app screen, web page, `docs/how-it-works.md` | 🟡 | Built: phone screen, web page, `docs/how-it-works.md`. Not seen on a phone |
| 14 | Scheduled jobs: `pg_cron` (expire claims, purge deleted rows after 180 days), GitHub Actions keep-awake ping every 3 days | 🟡 | Built and tested locally (pgTAP). Ping starts once `SUPABASE_URL` and `SUPABASE_ANON_KEY` repo secrets exist; confirm the project stays awake for 2 weeks |
| 15 | Release check: `security-review`, code review, two-device and web walk-through | ⬜ | |

## Later phase (out of scope for now)

Release 2 of shared trips: trip wrap card, push notifications, "same gang, new trip", Bangladesh map, copy a trip budget, handing over ownership (ideas in `feature-suggestions/2026-11-23_1258-ghoraghuri.md`). Also other currencies.

## Quality gate

`npx tsc --noEmit`, `npx eslint . --ext .ts,.tsx` and `npx jest` all pass on `develop`; the cloud access rules pass `supabase test db` (Docker running, `supabase db start` then `supabase db reset --local`) (492 tests at the last update). Jest cannot see layout: also build and look on the phone.
