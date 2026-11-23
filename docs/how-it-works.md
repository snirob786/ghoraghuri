# How Ghoraghuri works (for developers)

Design: `docs/superpowers/specs/2026-11-23-shared-trips-design.md`. This page is the short map.

## The pieces

```mermaid
flowchart LR
  phone["Android app<br/>React Native + SQLite<br/>works offline"]
  web["Website<br/>Next.js on Vercel Hobby<br/>online only"]
  core["Shared money code<br/>src/money, src/summary<br/>(+ tourService rules)"]
  sb[("Supabase<br/>Postgres + row security<br/>login, functions, pg_cron")]
  gh["GitHub Actions<br/>ping every 3 days"]

  phone -- "sync: push and pull rows" --> sb
  web -- "reads and writes as the signed-in user" --> sb
  phone -. imports .-> core
  web -. imports .-> core
  gh -- "one cheap read" --> sb
```

- There is no server of our own. Supabase is the backend: tables, row security (the database checks every read and write), a few database functions for actions that must be atomic, and `pg_cron` for clean-up.
- The phone and the web compute every figure with the same code. `src/money` and `src/summary` are plain TypeScript; `__tests__/money/boundary.test.ts` keeps React and React Native out of them. The web also runs the phone's `tourSummary` and expense checks from `src/services/tourService.ts` through a small read-only adapter (`web/lib/summary.ts`), so waiting entries and personal expenses are left out of tour figures exactly as on the phone.
- Money is always integer paisa. ৳1 = 100 paisa.

## Sync (phone ↔ Supabase), as designed

Design §10. Not built yet (chunk 6); this is the plan.

- Every row has a UUID, `updatedAt`, and in the cloud `server_updated_at`, set by the server's clock.
- Deleting sets `deletedAt`; rows are never removed straight away, so a delete reaches other phones.
- **Push:** rows changed on the phone since the last push. Each carries the server version it was based on. The server takes it if nobody else changed the row since (newest edit wins per row) and the row rules allow it. A refused row comes back with the server copy, which replaces the phone's.
- **Pull:** rows of my trips with `server_updated_at` after my cursor. The phone's clock is never used, so a wrong clock cannot lose rows.
- A merged person keeps `merged_into`; offline edits that still point at the old row are moved on push.
- Must be online: sign-in, links, claims, approvals, merge, search.

## People: link, claim, merge

```mermaid
sequenceDiagram
  participant O as Owner
  participant F as Friend
  participant DB as Supabase
  O->>DB: add "Ayon" by name (members row, no account)
  O->>F: send a link /j/<token>
  F->>DB: invite_view(token) without signing in
  Note over F: personal link: "See what you owe"<br/>trip link: "Which one is you?"
  F->>DB: sign in, join_tour(token, picked name)
  alt picked a name (or personal link)
    DB-->>F: 'claimed' (waits for the owner)
    O->>DB: pending_claims(trip), approve_claim(claim, true)
    DB->>DB: members.user_id = friend's account
  else "I'm not on the list"
    DB-->>F: 'joined' (new members row at once)
  end
```

- Money is tied to `members.id`, never to names or accounts, so linking only sets `user_id` and no balance moves.
- One person per trip: a unique index stops an account being on two live rows of one trip. When that happens the owner uses **Merge into one** (`merge_members(keep, drop)`): one transaction moves payer, shares, personal expenses, transfers and personal money to the kept row, deletes money between the two, and marks the dropped row deleted with `merged_into`. Every other balance stays the same; the kept balance is the two added together (pgTAP tested).
- Search (`search_profiles`): username from the start, name anywhere, email or phone only in full and only when the person allows it. At most 20 results; never returns email or phone.

## Security rules in one table

| Who | Can |
|---|---|
| Owner | Everything in their trip: people, links, claims, merge, any entry |
| Treasurer | Add and edit any entry; approve or reject waiting ones; see everyone's personal money |
| Member | Read the trip (not others' personal money); add entries (tour entries arrive as `waiting`); edit or delete only what they added, which sends a tour entry back to `waiting`; add their own personal expenses (counted at once) |
| Admin (`profiles.is_admin`, set by hand) | Read every trip; edit nothing unless they are in it |
| Visitor with a link | Only what `invite_view` returns: trip name and unlinked names (trip link), or what one person's figures are computed from, with people as names and roles only (personal link) |

- Authors (`created_by`, `updated_by`, `actor_user_id`) and `server_updated_at` are stamped by a trigger; the phone or browser cannot fake them.
- A row cannot move to another trip.
- Personal money (`personal_funds`, personal expenses, own-money transfers, their log entries) is visible only to that person, the owner, treasurers and the admin.
- Functions that cross row rules on purpose (`join_tour`, `approve_claim`, `search_profiles`, `merge_members`, `invite_view`, `pending_claims`) are `security definer` with an empty `search_path`, and each checks the caller itself.
- `invite_view` sends approved shared expenses and payments so the web can compute that person's balance and settle-up with the shared code. Expense titles are sent only for expenses the person is on. The page shows only their own figures; the raw response is enough to work out other balances, which is the accepted trade-off of computing on the client.
- The site uses only the public anon key. There is no service key anywhere in the web project.

## Hosting and scheduled jobs

| Piece | Where | Notes |
|---|---|---|
| Database, login, rules, functions | Supabase Free | Pauses after 7 days with no requests |
| Login emails | Supabase + free SMTP (e.g. Resend) | Built-in sender is rate-limited |
| Website | Vercel Hobby, `<project>.vercel.app` | Root Directory `web`. Never rename the project once invites exist |
| Nightly clean-up | `pg_cron` job `ghoraghuri-clean-up`, 03:30 UTC | `clean_up()`: purge rows deleted over 180 days ago, close claims older than 30 days |
| Keep-awake ping | `.github/workflows/supabase-keep-awake.yml`, every 3 days | Needs repo secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`; skips until they exist |
| Android App Links | `web/public/.well-known/assetlinks.json` | Placeholder fingerprint until the owner fills it in |

## Running the tests

- Phone app and shared code: `npx tsc --noEmit` and `npx jest` at the repo root.
- Website: `cd web && npm test` (vitest) and `npm run build`.
- Database rules and functions (pgTAP, files in `supabase/tests/`): start Docker, then `supabase db start`, `supabase db reset --local` (applies every migration), and `supabase test db`.
