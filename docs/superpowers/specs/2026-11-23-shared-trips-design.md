# Ghoraghuri shared trips (release 1): Design

Date: 2026-11-23. Status: draft for approval. Builds on `2026-11-21-ghoraghuri-design.md` and replaces its "next phase" notes where they differ.

Items marked **[Decided]** were stated by the owner. Items marked **[Call]** are the writer's choices, to be checked.

## 1. Intent and why

Today Ghoraghuri runs on one phone: the trip owner logs everything, and friends only see the numbers that get copied into a chat. Release 1 makes trips shared. **[Decided]** Friends sign in, see the same trip on their own phones or on the web, and log their own expenses while the trip is running. People the owner added by name, for example "Ayon", become the real person, for example Ayon vai's account, without any expense or balance changing.

**Success:** a whole group runs one trip together, each person logging what they paid. Every phone and the web show the same balances. Nobody ends up listed twice.

## 2. Goals (release 1)

1. **[Decided]** Sign in with Google or email.
2. **[Decided]** Shared trips: every linked member sees the trip and can log expenses, on the phone and the web.
3. **[Decided]** Edit rule (b): a member can edit or delete the expenses they created. The trip owner can edit everything.
4. **[Decided]** Invite to a trip with a link. Opening it adds the person to the trip.
5. **[Decided]** In Add people, find a user by username, name, email or phone, and add them.
6. **[Decided]** Link a name-only member to an account (Ayon becomes Ayon vai) so they show as one person. Also merge two rows that turn out to be the same person.
7. **[Decided]** A web version with the same login and the same features.
8. **[Decided]** A "How it works" explainer for the app and the web, plus a developer doc.
9. **[Decided]** "See what you owe": a personal link per member that shows their figures on the web without signing in.
10. **[Decided]** Free hosting, including scheduled jobs.
11. The app still works fully offline. Sync happens when the phone is online.

## 3. Non-goals (release 1)

- **[Decided]** Receiver confirmation of payments. A payment counts when it is recorded, as today.
- **[Decided, release 2]** Trip wrap card, push notifications, "same gang, new trip", Bangladesh map, copying a trip budget. Ideas are in `feature-suggestions/2026-11-23_1258-ghoraghuri.md`.
- Phone number verification by SMS, because it costs money. Phone numbers are unverified profile fields.
- Offline use on the web. The web is online only.
- Moving real money, chat, or iPhone release work beyond what already exists.
- Handing trip ownership to another person (release 2).

## 4. Anti-goals

- The same person showing twice in one trip after they have joined.
- A merge or link that changes anyone's balance. Balances before and after must be identical, apart from the two merged rows becoming one.
- Anyone with a trip link being able to take over someone else's name and balance without the owner's approval.
- Being able to list users or harvest emails and phone numbers through search.
- An offline phone silently overwriting a newer edit, or a deleted expense coming back.
- A friend having to install the app just to see what they owe.

## 5. Approaches considered

**Login.**
- A: Firebase login with Supabase as the database. This works through Supabase's third-party login, but every Firebase account needs an extra `role` claim, set by a function, and it means two vendors.
- B: Supabase login (Google and email) with the Supabase database.
- **[Decided] B.** It's one vendor, the database rules read the user directly, and no extra function is needed. Firebase stays available for push notifications in release 2.

**Sync.**
- A: our own sync on top of the existing op-sqlite database.
- B: a sync service (PowerSync). It would replace the SQLite library, add a third service with its own free-plan limits, and change the repository layer.
- **[Decided] A.** Rows already have UUIDs and `updatedAt`. Under rule (b) people mostly edit their own rows, so two people rarely edit the same row and simple "newest edit wins" is safe.

**Backend.**
- **[Call]** No separate server. Supabase is the backend: Postgres, row-level security (the database checks who may read or write each row), database functions for actions that must be atomic, and `pg_cron` for scheduled jobs.
- The Next.js app is the website plus one or two server routes, such as the "See what you owe" page.
- The phone talks to Supabase directly, never through Next.js.
- A separate Express or Nest server was rejected because free servers sleep and it is one more thing to run.

## 6. Roles and permissions

- **Owner:** the member flagged `isOwner`, linked to the creator's account. Can do everything: edit the trip, add, remove, link and merge people, approve claims, edit any expense or money entry, and create and revoke invite links.
- **Member (linked):**
  - Reads the whole trip, except other people's personal money (see below).
  - Creates expenses and money entries (money in and payments).
  - Edits or deletes the ones they created. **[Decided]** for expenses. **[Call]** the same rule applies to money entries.
  - Edits their own personal money. **[Call]**
  - Cannot add or remove people or edit trip details. **[Call]**
- **Two balances per person [Decided]**, both shown on the person's page:
  - **Tour budget:** money they put into the trip, their share of tour expenses, and what's left or owed. This is today's money in and balance.
  - **Personal budget:** their own personal money and the personal expenses taken from it. This is today's personal money. It never changes who owes whom.
- **Approval [Decided]:**
  - A member adds personal expenses freely. They count straight away, with no approval.
  - Any tour expense a member adds needs a treasurer (pot holder) to approve it before it counts.
  - **[Call]** Money in and payments added by a member also need approval, because they move the tour budget too.
  - Entries by the owner or a treasurer never need approval.
  - Until approved, the entry shows as "Waiting for treasurer" and is left out of every balance, total, settle-up figure and share text.
  - Any treasurer (or the owner) can approve or reject it. Rejecting marks it deleted. Both actions are logged.
  - When a member edits an approved tour entry, it goes back to waiting. **[Call]**
  - Approving needs internet. Logging works offline and syncs as waiting.
- **Who sees which tours [Decided]:**
  - Everyone sees only the tours they were invited to or joined.
  - A treasurer sees everything in the tours they're a treasurer of, including everyone's personal money.
  - The **system admin** is one account (the app's owner), marked by hand in the database (`profiles.isAdmin`). There's no admin screen. The admin sees every tour in the app.
  - **[Call]** The admin can view tours they aren't in, but can't edit them. Edits still follow the tour's own roles.
- **Personal money is private [Decided]:** personal expenses (`personalOf`), personal budget (`personalFund`) and own-budget transfers are visible only to that person, the owner, the tour's treasurers and the system admin. This is enforced by row security and by sync, so other phones never download those rows, and on the web.
- **Name-only member:** no account, as today. Shown in every trip calculation.
- **Visitor with a "See what you owe" link:** read-only. Sees that one member's figures plus the trip totals that the share text already shows.
- Every change records the account that made it (`updatedBy`), and the activity log shows the person's name. This replaces "every change is by the owner".
- These rules are enforced in Supabase row-level security, not only in the UI, so the web and any modified app follow them too.

## 7. People: linking, claiming and merging

The money code ties everything to `members.id`, not to names. So linking only sets `members.userId` and touches no money data.

**Ways a member row gets linked to an account:**

1. **Personal invite link** (the owner taps "Invite Ayon" on Ayon's row): opening it shows Ayon's figures. "Join this trip" signs the person in and creates a claim for Ayon's row, already selected. **[Call, after the builder check]** Personal links get forwarded in group chats, so linking to a name always needs the owner's approval. The personal link only saves the picking step.
2. **General trip link:** after signing in, the person sees "Which one is you?" with the unlinked names, plus "I'm not on the list".
   - Picking a name creates a claim. The owner approves or rejects it, and on approval the row is linked.
   - "Not on the list" adds them as a new member straight away. **[Call]** The owner shared the link, so that is consent enough.
3. **Search** (in Add people): the owner finds an account and either adds it as a new member, or links it to an existing unlinked name ("Ayon → @ayonvai").
   - The person sees the trip next time they open the app, with "Added by Nirob".
   - They can leave under the same zero-balance rule as removal. **[Call]**

**One person per trip.**
- A row with an account can't be linked again.
- An account can't be linked to two rows in the same trip. Linking or adding would create a second row, so the app offers **Merge into one** instead.

**Merge into one** (owner only, online only):
- It is a single database function, so it runs in one transaction. It moves every reference from the dropped row to the kept row:
  - expense `payerId`
  - `shares` keys (adding the amounts together if both rows had shares in one expense)
  - `personalOf`
  - transfer `fromId` and `toId`
  - a transfer between the two merged rows becomes a transfer to themselves, so it is deleted (marked with `deletedAt`)
  - `personalFund` (summed)
  - pot holder flag (kept if either row had it)
- The dropped row is marked deleted, and the merge is logged.
- **Test:** every other member's balance is unchanged, and the kept row's balance equals the two old balances added together.

**Display name [Call]:** inside a trip, the person keeps the name the owner typed ("Ayon"), with the account's photo and @username shown on their person page. The owner can rename them. This avoids names suddenly changing in the middle of a trip.

**Across trips:** the same account is linked separately in each trip where it appears. The Tours list then shows all of that account's trips.

## 8. Invites and "See what you owe"

- **Links:** `https://<web domain>/j/<token>`.
  - Android App Links open the app if it is installed. This needs `/.well-known/assetlinks.json` on the web domain.
  - Otherwise the link opens the web version.
- **Tokens:** random and at least 128-bit. Stored as `invites(token, tourId, memberId nullable, createdBy, revokedAt)`.
  - `memberId` set means a personal invite. Empty means a general trip link.
  - The owner can revoke and regenerate a link. **[Call]** Links don't expire otherwise.
- **"See what you owe":** a personal invite link opened without signing in.
  - It shows that member's balance, how it adds up, what to pay and to whom with the bKash amount, and the trip totals.
  - It never shows other members' balances.
  - Buttons: "Join this trip" (sign in, then link) and "Get the app".
  - **[Call]** The data comes from a Next.js server route that uses the Supabase service key and returns only those fields. The service key never reaches the browser.
- **Claims:** `claims(id, tourId, memberId, userId, status, createdAt)`. The owner sees pending claims on the People tab. A claim waits if the owner is offline.

## 9. Search

- **Profile:** `profiles(id = auth user id, username unique, displayName, email, phone nullable, avatarUrl, findableByEmail, findableByPhone)`.
  - Username is chosen at first sign-in, with a suggestion from the Google name.
  - The two "findable" switches default to on. **[Call]**
- **What search matches:**
  - username: starts with what you type
  - name: contains what you type
  - email or phone: the full value only, when the user allows it
- **What it returns:** at most 20 results. Only id, username, name and photo, never email or phone. Signed-in users only, through one database function. There is no table access to `profiles` beyond your own row.
- Phone numbers are stored as typed and are unverified. The UI says so on the profile screen.

## 10. Sync (phone ↔ Supabase)

**Local changes (one migration, with an upgrade test from today's schema):**
- Add `deletedAt` to tours, members, expenses and transfers. `repo.ts` stops using `DELETE` and sets `deletedAt` instead. Every read filters these rows out.
- Add `userId` to members, `createdBy` and `updatedBy` to synced tables, and `actorUserId` to activity.
- Add a `sync_state` table holding the last pull cursor and a dirty flag per row, or an outbox table. **[Call]** Choose whichever keeps `repo.ts` simplest.

**Cloud tables:** they mirror the local tables, plus `serverUpdatedAt`, set by a trigger using the server's clock.

**Push:**
- Send rows changed locally since the last push.
- Each pushed row carries the server version it was based on. The server applies it if that version is still current, or if it is older but no other account has changed the row since (newest edit wins per row), and the security rules allow it. **[Call, after the builder check]** The phone's clock is never used to decide conflicts.
- A merged member keeps a `mergedInto` pointer. Offline edits that still point at the dropped row are switched to the kept row on push.
- A rejected row comes back with its server copy, and the phone replaces its own copy.

**Pull:**
- Fetch rows for my trips with `serverUpdatedAt` after the cursor, then apply them locally.
- Using the server clock for the cursor means a phone with a wrong clock can't miss rows.

**Activity log:** append-only rows, so no conflicts.

**When sync runs:** on app start, when the app returns to the foreground, after each local change once online (debounced), and with a manual pull-to-refresh. A small "3 changes waiting to upload" line appears while offline. **[Call]**

**Must be online:** link, claim, approve, merge, invites, search and sign-in. These are server actions, and the UI says "Needs internet".

**First sign-in on a phone with existing trips:**
- **[Call]** Ask "Upload your N trips to your account?"
- On yes, upload them and link the owner row to the account.
- Trips stay local-only until uploaded.

**Sign out:**
- **[Call]** Allowed only when nothing is waiting to upload. It removes shared trips from the phone; they are safe in the cloud.

**Backup and restore:** still works.
- Restoring while signed in adds trips whose ids are new.
- Trips that already exist in the cloud are skipped, with a message.

**Old deletions:** a phone that hasn't synced for longer than the deleted-row retention period does a full re-download instead of an incremental pull.

## 11. Web version

- Next.js (App Router) and TypeScript, with supabase-js in the browser. Google login uses Supabase OAuth redirect. Email login uses a one-time code or magic link.
- The same screens and rules as the app. Online only. Data is read and written directly to Supabase, under the same security rules.
- **Shared money code [Call]:**
  - The web imports `src/money` and `src/summary` from this repo as they are (Next.js `transpilePackages`/`externalDir` or a tsconfig path), so every number is computed by one tested module.
  - **[Call, revised in chunk 2]** They stay where they are instead of moving to a `packages/core` workspace. They are already plain TypeScript, and the move would touch 33 files and the bundler for no gain. `__tests__/money/boundary.test.ts` keeps them free of React, React Native and runtime imports from the rest of the app.
  - Copying the code instead was rejected, because the numbers could drift apart.
- Pages:
  - sign-in
  - Tours
  - trip Overview, Expenses, People, Settle and Activity
  - add or edit expense
  - `/j/<token>`
  - How it works

## 12. "How it works"

- **In the app and on the web** (a screen or page reached from the Tours list menu and from first run):
  1. Make a trip and add your friends by name.
  2. Everyone logs what they paid, even offline. It syncs when online.
  3. Send each friend their link. They see what they owe, and can join to log their own expenses.
  4. Settle up with bKash or cash.

  Plus short answers to "Who can edit what?", "What happens when Ayon joins?" and "Is my data private?".
- **Developer doc:** `docs/how-it-works.md`, with the system diagram, the sync flow, the link and merge flow, the security rules summary and the hosting map.

## 13. Hosting and scheduled jobs (free)

| Piece | Where | Notes |
|---|---|---|
| Database, login, security rules, functions | Supabase Free | 500 MB database, 50k monthly users. The project pauses after 7 days with no requests. |
| Email login emails | Supabase with a free SMTP provider (for example Resend) | Supabase's built-in email is rate-limited to a few per hour and is not for production. |
| Website and server routes | Vercel Hobby, at `<name>.vercel.app` | **[Decided]** The app stays personal and free, so the non-commercial rule is fine. **[Decided]** No custom domain. Invite links depend on this address, so the project name must not change after the first invite is sent. |
| Scheduled jobs | `pg_cron` in Supabase | Expire old claims. Purge deleted rows older than the retention period (**[Call]** 180 days). |
| Keep the project awake | GitHub Actions schedule, every 3 days | A paused project can't run its own cron, so the ping has to come from outside. It calls a cheap read endpoint, with the key kept in a GitHub secret. |
| Android app links | `assetlinks.json` served by the website | |

These limits were written from memory. The builder must check each provider's current free plan before starting.

## 14. Testing

- **Money:** the merge keeps every other balance unchanged and sums the two merged balances (unit tests on `packages/core`, plus a database-function test).
- **Migration:** upgrade from today's schema keeps all trips, and deleted rows stay hidden everywhere (balances, exports, share text).
- **Sync:** newest edit wins, deletes don't come back, a rejected push restores the server copy, and a wrong phone clock still pulls correctly.
- **Security rules:** tested against a local Supabase (`supabase start`, pgTAP) for:
  - a member editing someone else's expense (denied)
  - the owner editing anything (allowed)
  - an outsider reading a trip (denied)
  - search not exposing email or phone
- **On the phone:** sign in, invite, claim, merge and offline logging, then sync on two devices.
- `security-review` runs before release, because of login, tokens, the service key and search.

- Waiting entries: they count nowhere until approved. Only a treasurer or the owner can approve. Personal money rows never reach another member's phone or browser.

## 15. Left to the builder

- Accounts and keys: the owner creates the Supabase project, the Google Cloud OAuth client and the SMTP account. The builder asks for the Android signing fingerprint (Play App Signing or the local release key) when App Links are set up, because that touches release signing.

- Session storage on the phone: secure storage versus the existing database, decided after a security review.
- The Google sign-in library for React Native CLI 0.77.
- Exact cloud schema and indexes.
- Sync batch sizes and debounce timing.
- Web styling details, following the brand tokens.
- Username rules.
- Build order. Suggested: cloud schema and security rules, then login, then sync, then links and claims, then search, then merge, then web, then How it works, then hosting and scheduled jobs.
