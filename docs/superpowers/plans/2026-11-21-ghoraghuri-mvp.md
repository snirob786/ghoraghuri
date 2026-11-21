# Ghoraghuri MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the single-user Ghoraghuri (ঘোরাঘুরি) trip-expense app for Android and iPhone: the tour owner creates tours, adds people, records pot contributions and expenses, sees balances and a short settle-up list, and copies the tour details as text for WhatsApp/Facebook.

**Architecture:** A pure, unit-tested money module (integer paisa) sits under a thin service layer that writes every change and its activity-log entry in one SQLite transaction. Expo Router screens read from the service and render balances computed on the fly (never stored). All data is local to the phone; records carry stable ids and `updatedAt` so a later cloud phase can sync them.

**Tech Stack:** Expo (React Native) + TypeScript, expo-router, expo-sqlite, expo-clipboard, jest-expo + @testing-library/react-native, better-sqlite3 (tests only), lucide-react-native + react-native-svg, @expo-google-fonts/plus-jakarta-sans and noto-sans-bengali.

**Spec:** `docs/superpowers/specs/2026-11-21-ghoraghuri-design.md` (approved visuals: `docs/superpowers/specs/assets/mockup-v2-screens.html`; the Invite/Google-sign-in/Join parts of the mockups are next phase and must not be built).

## Global Constraints

- Currency is taka (৳) only; amounts are stored as integer paisa (1 ৳ = 100); users may type up to 2 decimals.
- MVP is single-user: no accounts, no Google sign-in, no server, no Firebase, no invites, no push notifications, no chat.
- One owner per tour. Only the owner's phone edits. Other people are named members with no editing rights.
- Android and iPhone from one Expo + TypeScript codebase.
- Storage is local SQLite. Every record has a stable string id (uuid) and `updatedAt` (ISO string).
- Balance per person = `expenses they paid + transfers they sent − transfers they received − their share of all expenses`; all balances of a tour sum to 0, and the app warns if they ever do not.
- Pot cash per pot holder = `transfers received − expenses paid by them − transfers they sent onward`; show "Pot: ৳X left" or "Pot is short ৳X".
- Settle-up copy says "a few payments", never "fewest". Greedy matching of largest creditor with largest debtor.
- Custom splits are exact amounts that must sum to the expense; Save is disabled until they do. Payer is required when adding an expense.
- A member can be removed only when that member's balance is zero; history and log entries stay.
- Owed/owing is never shown by color alone: amounts carry +/− and words ("owes", "gets").
- Colors: Lake Teal `#0F766E`, Deep Forest `#0B2F2E`, Marigold `#F5A623` (primary action, dark text `#241500` on it), Sand `#FAF6EE`, gets-back green `#0A6B45`, owes red `#B42328`, line `#E7E0D2`, muted `#4A5B5A`.
- Type: Plus Jakarta Sans (Latin), Noto Sans Bengali (Bangla); money is bold, tabular numerals; text at least 12px; tap targets at least 44px.
- Logo B: map pin holding ৳ on a teal rounded square (SVG symbol `gB` in the mockup file).
- Categories: Food, Transport, Stay, Activities, Other, plus user-added.
- Scale: up to about 15 people per tour, a few dozen tours.
- Copy-as-text is plain text only (no images) and must keep ৳ and Bangla names intact.
- "Pay with bKash" only opens the bKash app; no amount or number is prefilled or stored.
- Icons are drawn SVG (lucide), one stroke weight; no emoji or Unicode glyphs as icons.

## Review Focus

Failure modes the spec implies but a happy-path test would miss, most likely first. Each has a test in the owning task.

1. An amount that does not divide evenly (৳1,000 across 3) must still produce shares that sum exactly to the amount (Task 2).
2. An expense with no payer (payer removed or bad data) must show "Needs a payer" and flag, not crash or hide a wrong total (Tasks 3, 9).
3. Editing or deleting an expense after payments were recorded must recompute balances and re-open settle-up, with the change in the activity log (Tasks 5, 6).
4. A save interrupted midway must not leave a change without its log entry (Task 5).
5. Empty and tiny tours: zero expenses, one member, amount 0 or negative, name with only spaces, must not divide by zero or save (Tasks 1, 2, 6, 8, 11).
6. The copied text with Bangla names, ৳, and 200 expenses stays pasteable, with a short version that fits a chat message (Task 13).

---

### Task 1: Project scaffold, test setup, and Taka helpers

**Files:**
- Create: repo root Expo project (via a temporary `_scaffold` folder), `jest.config.js`, `.gitignore`, `src/money/types.ts`, `src/money/taka.ts`
- Test: `__tests__/money/taka.test.ts`

**Interfaces:**
- Produces: `type Paisa = number` (integer); `parseTaka(input: string): Paisa | null`; `formatTaka(p: Paisa): string`; shared types `Member`, `Expense`, `Transfer` in `types.ts` (below).

```ts
export type Paisa = number;
export interface Member { id: string; tourId: string; name: string; isPotHolder: boolean; isOwner: boolean; removed: boolean; updatedAt: string }
export interface Expense { id: string; tourId: string; title: string; category: string; amount: Paisa; payerId: string | null; shares: Record<string, Paisa>; date: string; updatedAt: string }
export interface Transfer { id: string; tourId: string; fromId: string; toId: string; amount: Paisa; kind: 'contribution' | 'payment'; date: string; note: string; updatedAt: string }
```

- [ ] **Step 1:** `git init`; run `npx create-expo-app@latest _scaffold --template default`, move its contents to the repo root (keep existing `docs/`), delete `_scaffold` and the template's example screens/components, add `.superpowers/` and `node_modules/` to `.gitignore`. Install: `npx expo install expo-sqlite expo-clipboard react-native-svg expo-font @expo-google-fonts/plus-jakarta-sans @expo-google-fonts/noto-sans-bengali` and `npm i lucide-react-native` and dev deps `jest-expo @testing-library/react-native @types/jest better-sqlite3 @types/better-sqlite3`. Configure jest with the `jest-expo` preset and `__tests__` as the test root.
- [ ] **Step 2:** Run `npx expo start` once, confirm it bundles, then stop it. Expected: no bundling errors.
- [ ] **Step 3: Write the failing test** `__tests__/money/taka.test.ts`:
  - `parseTaka("1,100") === 110000`; `parseTaka("1100.5") === 110050`; `parseTaka("৳ 220") === 22000`
  - `parseTaka("") === null`; `parseTaka("abc") === null`; `parseTaka("10.999") === null`; `parseTaka("-5") === null`; `parseTaka("0") === null`
  - `formatTaka(110000) === "৳1,100"`; `formatTaka(110050) === "৳1,100.50"`; `formatTaka(2308000) === "৳23,080"`; `formatTaka(0) === "৳0"`
- [ ] **Step 4:** Run `npx jest __tests__/money/taka.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 5:** Implement `parseTaka` and `formatTaka` in `src/money/taka.ts` (strip `৳`, commas and spaces; require a positive value with at most 2 decimals; group thousands with commas, English digits only).
- [ ] **Step 6:** Run the test. Expected: PASS.
- [ ] **Step 7:** Commit: `git add -A && git commit -m "chore: scaffold Expo app, jest, taka helpers"`.

### Task 2: Split engine

**Files:**
- Create: `src/money/split.ts`
- Test: `__tests__/money/split.test.ts`

**Interfaces:**
- Consumes: `Paisa` (Task 1).
- Produces: `equalSplit(amount: Paisa, memberIds: string[]): Record<string, Paisa>`; `checkCustomSplit(amount: Paisa, shares: Record<string, Paisa>): { ok: true } | { ok: false; difference: Paisa }` (difference = amount − sum, positive means short).

- [ ] **Step 1: Write the failing tests:**
  - `equalSplit(110000, five ids)` gives 22000 to each.
  - `equalSplit(100000, ["a","b","c"])` values sum to exactly 100000 and differ by at most 1 paisa; the extra paisa go to the earliest ids in the given order (a gets 33334, b 33333, c 33333); calling it twice gives the same result.
  - `equalSplit(100, [])` throws; `equalSplit(0, ["a"])` throws.
  - `checkCustomSplit(1000, {a:600, b:300})` is `{ok:false, difference:100}`; `{a:600,b:400}` is `{ok:true}`; a negative share is `{ok:false}`.
- [ ] **Step 2:** Run `npx jest __tests__/money/split.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement both functions in `src/money/split.ts`: base share = floor(amount / n), remainder paisa handed out one each from the first id onward.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git commit -am "feat: split engine"` (add new files first).

### Task 3: Balances, pot status, category totals

**Files:**
- Create: `src/money/balances.ts`, `src/money/categories.ts`, `__tests__/fixtures/bandarban.ts`
- Test: `__tests__/money/balances.test.ts`

**Interfaces:**
- Consumes: `Member`, `Expense`, `Transfer`, `equalSplit`.
- Produces:
  - `computeBalances(members: Member[], expenses: Expense[], transfers: Transfer[]): { balances: Record<string, Paisa>; addsUp: boolean }` (`addsUp` is false when the sum is not 0).
  - `potStatus(holderId: string, expenses: Expense[], transfers: Transfer[]): Paisa` (positive means cash left, negative means short).
  - `expensesNeedingPayer(expenses: Expense[]): Expense[]`.
  - `categoryTotals(expenses: Expense[]): { category: string; total: Paisa }[]` sorted by total descending.
  - `DEFAULT_CATEGORIES = ['Food','Transport','Stay','Activities','Other']`.
- Fixture `bandarban.ts` exports members Nirob (owner), Ayon, Arif, Sagar (pot holder), Dip; contributions Nirob 3,560, Ayon 3,500, Arif 3,900, Dip 3,000 → Sagar; and the 22 expenses from the owner's sheet paid by Sagar, each split equally among the 5: Resort 7000, Cng to sangu 200, Sangu boat 1600, Restaurant auto 50, Sangu river snacks 220, Lunch 2100, Transport to Nilachol 400, Morning breakfast 380, Meghla to resort 100, Food in resort 3000, Debotakhum form 50, guide fee 1100, lunch fee 1200, Bazar to Debotakhum 800, Debotakhum transport 2700, boat and life jacket 1000, Meghla ticket and food 460, Nilachol to resort 220, Nilachol swing 200, Nilachol chips 50, Meghla to resort 100, Debotakhum 150 (all in taka; store as paisa).

- [ ] **Step 1: Write the failing tests:**
  - Bandarban: expenses total 2,308,000 paisa; balances are Nirob −105,600, Ayon −111,600, Arif −71,600, Sagar +450,400, Dip −161,600 (paisa); `addsUp === true`. This is the owner's sheet with the ৳380 error corrected (Nirob −1,056, not −676).
  - `potStatus(sagarId, …)` equals −912,000 paisa: Sagar received 1,396,000 from the four contributors and paid out 2,308,000, so he is ৳9,120 short, which is exactly the ৳9,120 the owner's sheet shows him as having paid from his own pocket.
  - An expense with `payerId: null` is returned by `expensesNeedingPayer`, and `computeBalances` reports `addsUp === false` for it without throwing.
  - Empty tour (no expenses, no transfers): all balances 0, `addsUp` true. One-member tour: balance 0.
  - A removed member who appears in a past expense still has a balance entry.
  - `categoryTotals` groups and sorts; an expense category not in the defaults is still counted.
- [ ] **Step 2:** Run `npx jest __tests__/money/balances.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the functions in `src/money/balances.ts` and `categories.ts`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: balances, pot status, category totals"`.

### Task 4: Settle-up

**Files:**
- Create: `src/money/settle.ts`
- Test: `__tests__/money/settle.test.ts`

**Interfaces:**
- Produces: `settlePayments(balances: Record<string, Paisa>): { fromId: string; toId: string; amount: Paisa }[]` — greedy largest-creditor/largest-debtor matching; ties broken by id for determinism.

- [ ] **Step 1: Write the failing tests:** Bandarban balances give exactly 4 payments from Dip 161,600, Ayon 111,600, Nirob 105,600, Arif 71,600 to Sagar; applying the payments to the balances leaves all zeros; all-zero balances give `[]`; balances that do not sum to 0 throw an error whose message names the difference; two runs on the same input give identical output.
- [ ] **Step 2:** Run `npx jest __tests__/money/settle.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `settlePayments`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: settle-up payments"`.

### Task 5: SQLite layer and activity-logged repositories

**Files:**
- Create: `src/db/db.ts`, `src/db/expoDb.ts`, `src/db/migrations.ts`, `src/db/repo.ts`, `__tests__/helpers/testDb.ts`
- Test: `__tests__/db/repo.test.ts`

**Interfaces:**
- Produces:
  - `interface Db { exec(sql: string): void; run(sql: string, params?: unknown[]): void; all<T>(sql: string, params?: unknown[]): T[]; transaction<T>(fn: () => T): T }` implemented by `expoDb.ts` (expo-sqlite) and `testDb.ts` (better-sqlite3, in-memory).
  - `migrate(db: Db): void` creating tables `tours(id, name, startDate, endDate, ownerMemberId, updatedAt)`, `members`, `expenses` (shares stored as JSON), `transfers`, `activity(id, tourId, action, entityType, entityId, oldValue, newValue, at)`, and a `schema_version` row.
  - `createRepo(db: Db, newId: () => string, now: () => string)` returning methods: `createTour`, `listTours`, `getTour`, `addMember`, `updateMember`, `listMembers(tourId)`, `saveExpense(e)` (insert or update), `deleteExpense(id)`, `listExpenses(tourId)`, `saveTransfer(t)`, `deleteTransfer(id)`, `listTransfers(tourId)`, `listActivity(tourId)`. Every mutating method writes its activity row (old and new value as JSON, with old null on create) in the same `db.transaction` as the change.

- [ ] **Step 1: Write the failing tests** using `testDb`:
  - Create tour, add members, save an expense, edit its amount: `listActivity` returns three-plus entries in order with the edit's `oldValue`/`newValue` containing the old and new amount.
  - Delete an expense: the expense is gone and the activity has a `delete` entry holding the deleted record.
  - Atomicity: make the activity insert fail (a repo built on a db wrapper whose second `run` throws); the expense table is unchanged after the failure.
  - Records round-trip with their ids and `updatedAt`; `migrate` run twice does not error or duplicate.
  - Activity entries cannot be changed through the repo (no update or delete method exists; assert the repo object has none).
- [ ] **Step 2:** Run `npx jest __tests__/db/repo.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the db interface, both adapters, migrations, and repo. Use `expo-crypto` `randomUUID` for the production `newId`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: sqlite repo with transactional activity log"`.

### Task 6: Tour service (owner operations and rules)

**Files:**
- Create: `src/services/tourService.ts`
- Test: `__tests__/services/tourService.test.ts`

**Interfaces:**
- Consumes: repo (Task 5), `equalSplit`, `checkCustomSplit`, `computeBalances`, `settlePayments`.
- Produces `createTourService(repo)` with:
  - `startTour(name: string, ownerName: string, startDate: string, endDate?: string): Tour` (owner becomes a member with `isOwner: true`); rejects a blank or whitespace-only name.
  - `addMember(tourId, name, isPotHolder): Member`; rejects blank names and duplicate names (case-insensitive) within a tour; enforces at most 15 members.
  - `removeMember(tourId, memberId): Member` — throws `MemberHasBalanceError` unless the member's balance is exactly 0; the owner can never be removed; sets `removed: true` (history stays).
  - `addExpense(input: { tourId; title; category; amount: Paisa; payerId: string; sharedBy: string[]; customShares?: Record<string, Paisa>; date: string })` and `updateExpense(id, input)`, `deleteExpense(id)` — reject amount ≤ 0, empty title, no payer, `sharedBy` empty, and custom shares that fail `checkCustomSplit`.
  - `recordContribution(tourId, fromId, toPotHolderId, amount, date, note?)` and `recordPayment(tourId, fromId, toId, amount, date)`; reject amount ≤ 0 and from === to.
  - `tourSummary(tourId)` returning `{ members, expenses, transfers, balances, addsUp, pots: Record<string, Paisa>, needsPayer: Expense[], payments: Payment[], settled: boolean, reopened: boolean }` where `settled` means all balances are 0 and at least one payment transfer exists, and `reopened` is true when a payment transfer exists but balances are not all 0.

- [ ] **Step 1: Write the failing tests** (use `testDb` and the Bandarban fixture seeded through the service):
  - Seeded Bandarban summary has the expected balances and 4 payments; recording those 4 payments makes `settled` true and `payments` empty.
  - After settling, `updateExpense` raising Lunch from ৳2,100 to ৳2,600 makes `reopened` true, `settled` false, and the log has the edit with old and new amount.
  - `removeMember` of Ayon (non-zero balance) throws `MemberHasBalanceError`; of a member with balance 0 succeeds and the member's past expenses still count; removing the owner throws.
  - Validation: each rejected input above throws and writes nothing (no expense row, no log row).
  - An expense whose payer was later removed appears in `needsPayer`.
  - 16th member rejected.
- [ ] **Step 2:** Run `npx jest __tests__/services`. Expected: FAIL.
- [ ] **Step 3:** Implement the service, composing the pure money functions; no balance is ever stored.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: tour service with owner rules"`.

### Task 7: Theme, fonts, icons, shared UI, app shell

**Files:**
- Create: `src/theme/tokens.ts`, `src/theme/fonts.ts`, `src/ui/Button.tsx`, `src/ui/ListRow.tsx`, `src/ui/Money.tsx`, `src/ui/Icon.tsx`, `src/ui/EmptyState.tsx`, `src/ui/Logo.tsx`, `src/app/providers.tsx` (db + service context), `app/_layout.tsx`
- Test: `__tests__/ui/Money.test.tsx`

**Interfaces:**
- Produces: `<Money value={Paisa} signed />` rendering `+৳1,056` / `−৳1,056` plus the word "gets" or "owes" when `signed`, never color alone; `<Button variant="primary"|"teal"|"outline" />` (min height 48, primary is Marigold with `#241500` text); `<ListRow title subtitle right onPress />` (min height 48, divider line); `<Logo size />` drawing logo B with react-native-svg; `useTourService()` and `useDb()` hooks.

- [ ] **Step 1: Write the failing test:** `<Money value={-105600} signed />` renders text containing `−৳1,056` and `owes`; `<Money value={450400} signed />` contains `+৳4,504` and `gets`; `value={0}` renders `৳0` and `settled`; unsigned renders only `৳1,056`.
- [ ] **Step 2:** Run `npx jest __tests__/ui`. Expected: FAIL.
- [ ] **Step 3:** Implement tokens from Global Constraints, font loading (hold the splash screen until fonts load), the components, providers that open the SQLite database and run `migrate`, and the root layout.
- [ ] **Step 4:** Run the test. Expected: PASS. Then `npx expo start`, open on a device or emulator, and confirm the shell renders with Plus Jakarta Sans and the logo.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: theme, shared UI, app shell"`.

### Task 8: Tours list and new tour

**Files:**
- Create: `app/index.tsx`, `app/new-tour.tsx`
- Test: `__tests__/screens/tours.test.tsx`

**Interfaces:**
- Consumes: `useTourService`, `tourSummary`, `<ListRow>`, `<EmptyState>`.
- Produces: route `/` (tours list: sentence "Across tours, you owe ৳X" or "you are owed ৳X" or "You are all settled", one row per tour with owner's balance in words, warning line "Pot is short" / "Needs a payer" when present, "+ New tour" button in the thumb zone) and route `/new-tour` (tour name, your name, optional dates; Save disabled while name is blank).

- [ ] **Step 1: Write the failing tests:** with no tours the list shows the empty state with "New tour"; creating a tour named "Cox's Bazar Trip" navigates to its overview; a blank name keeps Save disabled; with the seeded Bandarban tour the row shows "You owe Sagar Da"-style words for the owner's balance.
- [ ] **Step 2:** Run `npx jest __tests__/screens/tours.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement both screens following the "Tours" phone in the v2 mockup.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: tours list and new tour"`.

### Task 9: Tour overview

**Files:**
- Create: `app/tour/[id]/_layout.tsx` (tab bar: Overview, Expenses, Settle, People), `app/tour/[id]/index.tsx`, `src/ui/CategoryBar.tsx`
- Test: `__tests__/screens/overview.test.tsx`

**Interfaces:**
- Consumes: `tourSummary`, `categoryTotals`, `formatTaka`.
- Produces: the overview: sentence first ("You owe Sagar Da ৳1,056" / "You are owed ৳X" / "All settled"), "Settle up" button, "Total ৳X · ৳Y each", `<CategoryBar>` with a legend, per-person balance rows with `<Money signed>`, "Pot: ৳X left" or "Pot is short ৳X" per pot holder, a "Needs a payer" warning listing the affected expenses, a "reopened" notice, and a warning banner "Balances do not add up by ৳X" when `addsUp` is false.

- [ ] **Step 1: Write the failing tests** with the seeded Bandarban tour: sentence "You owe Sagar Da ৳1,056" for owner Nirob; total line "৳23,080 · ৳4,616 each"; five balance rows each with words; "Pot is short ৳9,120" appears for Sagar; a tour with a payer-less expense shows "Needs a payer" and the add-up warning; an empty tour shows "No expenses yet" and no division error.
- [ ] **Step 2:** Run `npx jest __tests__/screens/overview.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement the tab layout, screen, and `CategoryBar` (segments from `categoryTotals`; a category with zero total is omitted; legend text labels each segment so color is not the only cue).
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: tour overview"`.

### Task 10: People tab

**Files:**
- Create: `app/tour/[id]/people.tsx`
- Test: `__tests__/screens/people.test.tsx`

**Interfaces:**
- Consumes: `addMember`, `removeMember`, `MemberHasBalanceError`, `tourSummary`.
- Produces: people list with owner and pot-holder labels and each balance in words; "Add person" form (name, "Holds the pot" toggle); remove action that shows "Settle up first: Ayon Vai still owes ৳1,116" when `MemberHasBalanceError` is thrown; removed members are listed separately and greyed but not deletable.

- [ ] **Step 1: Write the failing tests:** adding "Snigdha" shows her in the list; a duplicate name shows an inline error and adds nothing; removing a member with a balance shows the settle-first message and keeps the member; removing a zero-balance member moves them to "Removed"; the 16th person is refused with a message.
- [ ] **Step 2:** Run `npx jest __tests__/screens/people.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement the screen; inline validation near the field.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: people tab"`.

### Task 11: Expenses list and add/edit expense

**Files:**
- Create: `app/tour/[id]/expenses.tsx`, `app/tour/[id]/expense-form.tsx`
- Test: `__tests__/screens/expenses.test.tsx`

**Interfaces:**
- Consumes: `addExpense`, `updateExpense`, `deleteExpense`, `parseTaka`, `equalSplit`, `checkCustomSplit`, `DEFAULT_CATEGORIES`.
- Produces: expenses grouped by day (Today, Yesterday, then dates) with filter chips (All plus categories, at most 4 visible then "More"), rows showing title, "X paid · split N", amount, and an "edited" label when the activity log shows an edit; `+ Expense` button in the thumb zone; the form: amount (large), title, category chips, "Who paid?" avatar row, "Split equally between N" with a per-person preview and a "Shares add up to ৳X" check, a "Custom amounts" mode with an inline remaining-amount line, Save disabled until valid, delete with a confirmation sheet.

- [ ] **Step 1: Write the failing tests:** entering 1,100 with 5 people shows 5 rows of ৳220 and "Shares add up to ৳1,100"; ৳1,000 across 3 shows ৳333.34 / ৳333.33 / ৳333.33 and still adds up; custom shares that are ৳100 short disable Save and show "৳100 left to assign"; amount 0, blank title, or no payer disable Save; editing an expense shows the "edited" label afterwards; deleting asks for confirmation and removes the row; filter chip "Food" shows only Food expenses.
- [ ] **Step 2:** Run `npx jest __tests__/screens/expenses.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement both screens following the "Expenses" and "Add expense" phones in the v2 mockup.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: expenses list and form"`.

### Task 12: Record money in, and Settle up

**Files:**
- Create: `app/tour/[id]/money-in.tsx`, `app/tour/[id]/settle.tsx`, `src/platform/bkash.ts`
- Test: `__tests__/screens/settle.test.tsx`

**Interfaces:**
- Consumes: `recordContribution`, `recordPayment`, `tourSummary`, `settlePayments`.
- Produces: `openBkash(): Promise<void>` (tries to open the bKash app via its URL scheme; if not installed, opens the store listing); `/money-in` form (who gave, to which pot holder, amount, date, note; Save disabled until valid); `/settle` screen showing "A few payments left to even everyone out" (or "Everyone is settled"), one row per payment with "Pay with bKash" (calls `openBkash`) and "Paid cash", and a "Mark paid" action that records the payment through `recordPayment`; paid rows stay visible as "Paid"; a reopened notice when `reopened`; the "adds up to ৳0" check line.

- [ ] **Step 1: Write the failing tests:** recording ৳3,560 from Nirob to Sagar updates Nirob's balance and the pot line; settle screen for the seeded tour lists 4 payments; tapping "Paid cash" on Nirob's payment records a transfer of ৳1,056 and that row shows "Paid"; "Pay with bKash" calls `openBkash` and records nothing; recording all four leaves "Everyone is settled"; copy never contains "fewest".
- [ ] **Step 2:** Run `npx jest __tests__/screens/settle.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement. For iOS add the bKash URL scheme to `LSApplicationQueriesSchemes` in `app.json` so the app can detect it.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: money in and settle up"`.

### Task 13: Copy and share tour details as text

**Files:**
- Create: `src/summary/format.ts`, `src/ui/ShareBar.tsx`
- Modify: `app/tour/[id]/index.tsx` (add the ShareBar)
- Test: `__tests__/summary/format.test.ts`

**Interfaces:**
- Consumes: `tourSummary` result, `formatTaka`.
- Produces: `formatTourText(summary, tourName: string, dateLabel: string, mode: 'short' | 'full'): string`. Short: title line, total and per-person share, balances with "owes"/"gets", payments to settle. Full: short plus "By category" and the complete expense list (`title ৳amount (payer)`). `<ShareBar>` with "Copy details" (expo-clipboard, then a "Copied" confirmation), "Copy short version", and "Share" (React Native `Share.share` with the same text).

- [ ] **Step 1: Write the failing tests:**
  - Bandarban short text contains the lines `Total ৳23,080 · ৳4,616 each (5 people)`, `Sagar Da: gets ৳4,504`, `Dip Da: owes ৳1,616`, and `Dip Da → Sagar Da ৳1,616`.
  - Full text contains a "By category" section and all 22 expenses.
  - A member named in Bangla (e.g. `সাগর দা`) and a `৳` appear unchanged; the output contains no Markdown or HTML.
  - 200 expenses: short text stays under 2,000 characters and does not list expenses; full text is complete.
  - An empty tour yields a short text saying "No expenses yet" with no `NaN` or `undefined`.
  - A tour that does not add up includes the line "Balances do not add up".
- [ ] **Step 2:** Run `npx jest __tests__/summary`. Expected: FAIL.
- [ ] **Step 3:** Implement the formatter (pure) and the share bar; a test in `__tests__/screens/overview.test.tsx` asserts tapping "Copy details" calls `Clipboard.setStringAsync` with the full text.
- [ ] **Step 4:** Run `npx jest`. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: copy and share tour details as text"`.

### Task 14: Activity log screen and backup/restore

**Files:**
- Create: `app/tour/[id]/activity.tsx`, `src/backup/backup.ts`, `app/backup.tsx`
- Test: `__tests__/backup/backup.test.ts`, `__tests__/screens/activity.test.tsx`

**Interfaces:**
- Consumes: repo.
- Produces: `exportAll(db: Db): string` (a JSON string with `{ version: 1, tours, members, expenses, transfers, activity }`); `importAll(db: Db, json: string): { tours: number }` — validates the version and shape, refuses to overwrite existing records with the same id, and runs in one transaction; the activity screen lists entries newest first as plain sentences ("Nirob changed Lunch ৳2,000 → ৳2,100", with time) and cannot edit or delete them; the backup screen has "Export backup" (share sheet with the JSON as text/file) and "Restore from backup" (paste or pick a file).

- [ ] **Step 1: Write the failing tests:** export then import into a fresh `testDb` reproduces identical balances and the same activity entries; importing malformed JSON or an unknown `version` throws and changes nothing; importing a record whose id already exists is skipped and reported, not overwritten; the activity screen shows an edit with old and new amount and offers no edit/delete controls.
- [ ] **Step 2:** Run `npx jest __tests__/backup __tests__/screens/activity.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement. Reach the backup screen from a small "Backup" row on the tours list.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: activity log screen and backup/restore"`.

### Task 15: Branding, build config, and device verification

**Files:**
- Create: `assets/icon.png`, `assets/adaptive-icon.png`, `assets/splash.png` (rendered from logo B), `eas.json`
- Modify: `app.json` (name "Ghoraghuri", slug, `android.package`, `ios.bundleIdentifier`, icon, adaptive icon with Sand/teal background, splash with "Trips. Shared. Settled.")
- Create: root `README.md`
- Test: none new; full suite plus manual device checklist

**Interfaces:**
- Produces: installable debug and preview builds for both platforms.

- [ ] **Step 1:** Render the logo B SVG to the icon, adaptive-icon foreground, and splash images at the sizes Expo requires (use the `ffmpeg` already on this machine or an SVG-to-PNG script); put the icon inside the Android safe zone.
- [ ] **Step 2:** Set the app identity in `app.json`, add `eas.json` profiles `development`, `preview` (internal distribution), and `production`.
- [ ] **Step 3:** Run `npx jest` and `npx tsc --noEmit`. Expected: all tests pass, no type errors.
- [ ] **Step 4:** Build for Android: `npx eas build --platform android --profile preview`; install on a real phone. Walk the checklist: create "Bandarban Tour", add 5 people with Sagar as pot holder, enter the 4 contributions and 22 expenses, confirm balances equal Nirob −৳1,056, Ayon −৳1,116, Arif −৳716, Sagar +৳4,504, Dip −৳1,616; copy the details and paste into WhatsApp (Bangla name and ৳ intact); mark the 4 payments; edit Lunch and see "reopened"; export a backup and restore it on a clean install; turn on airplane mode and repeat an expense.
- [ ] **Step 5:** Build for iPhone: `npx eas build --platform ios --profile preview` (needs the Apple developer account the owner must set up); install through TestFlight or internal distribution and repeat the same checklist.
- [ ] **Step 6:** Write a short root `README.md` (how to run, test, and build) and commit: `git add -A && git commit -m "feat: branding, build config, README"`.
