# Chunk 1: Local schema for sync, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** prepare the phone database for sync without changing anything the user sees. Deletes become `deletedAt` marks, and the sync columns exist.

**Architecture:**
- The existing in-place migration in `src/db/migrations.ts` adds the columns. It uses the same "add the column if it's missing" pattern already used for personal money.
- `src/db/repo.ts` reads named columns instead of `SELECT *`, so the `Tour`, `Member`, `Expense` and `Transfer` objects keep their current shape. It also filters out deleted rows and marks deletes instead of removing rows.
- Backup export skips deleted trips, and restore can bring a deleted trip back.

**Tech Stack:** TypeScript, op-sqlite (sql.js in Jest through `__tests__/helpers/testDb`), Jest.

**Spec:** `docs/superpowers/specs/2026-11-23-shared-trips-design.md` §10 (Local changes), §14 (Migration test).

## Global Constraints

- Money stays as integer paisa. No balance may change because of the upgrade.
- Every change stays in the activity log, inside the same transaction.
- The new columns are written by later chunks. In this chunk they stay `NULL`, except `status`, which defaults to `'approved'`.
- No UI change.

## Review Focus

1. **Restore after delete:** a trip deleted on this phone, then restored from an older backup, must come back. It must not be skipped as "already on this phone", and it must not fail on duplicate ids. (Task 3)
2. **Backup export after delete:** a deleted trip must not appear in a new backup. (Task 3)
3. **Running the upgrade twice** must not fail, for example on the next app start. (Task 1)
4. **Deleting an already deleted expense or transfer** must still throw "not found", not silently log a second delete. (Task 2)
5. **Activity snapshots** must not gain the new columns, so old and new log entries look the same. (Task 2, shape assertion)

---

### Task 1: Migration adds the sync columns

**Files:**
- Modify: `src/db/migrations.ts`
- Test: `__tests__/db/upgrade.test.ts`

**Interfaces:**
- Produces these columns, all `TEXT` and nullable unless stated:

  | Table | New columns |
  |---|---|
  | `tours` | `deletedAt`, `createdBy`, `updatedBy` |
  | `members` | `deletedAt`, `userId`, `createdBy`, `updatedBy` |
  | `expenses` | `deletedAt`, `createdBy`, `updatedBy`, `status TEXT NOT NULL DEFAULT 'approved'` |
  | `transfers` | `deletedAt`, `createdBy`, `updatedBy`, `status TEXT NOT NULL DEFAULT 'approved'` |
  | `activity` | `actorUserId` |

- [ ] **Step 1: Write the failing test.** Add `it('adds the sync columns to an old database, existing rows approved and not deleted')` to `upgrade.test.ts`. Use the `V1` fixture and run `migrate` twice. Then assert:
  - `PRAGMA table_info` contains every column in the table above.
  - `SELECT status, deletedAt FROM expenses` returns `[{ status: 'approved', deletedAt: null }]`, and the same for `transfers`.
  - `tourSummary('t').balances` still equals `{ a: 20000, b: -20000 }`.
- [ ] **Step 2: Run** `npx jest __tests__/db/upgrade.test.ts`. Expected: FAIL, missing column.
- [ ] **Step 3: Implement.** In `migrate`, add the columns with the existing `has()` + `ALTER TABLE ... ADD COLUMN` pattern, driven by one list of `[table, column, type]` entries.
- [ ] **Step 4: Run** the same test. Expected: PASS, including the existing upgrade test.

### Task 2: Repo marks deletes and hides deleted rows

**Files:**
- Create: `src/db/columns.ts`
- Modify: `src/db/repo.ts`
- Test: `__tests__/db/repo.test.ts`

**Interfaces:**
- Produces `src/db/columns.ts`, which exports the comma-separated column lists of today's object shapes:
  - `TOUR_COLS = 'id, name, startDate, endDate, ownerMemberId, updatedAt'`
  - `MEMBER_COLS = 'id, tourId, name, isPotHolder, isOwner, removed, personalFund, updatedAt'`
  - `EXPENSE_COLS = 'id, tourId, title, category, amount, payerId, shares, personalOf, date, updatedAt'`
  - `TRANSFER_COLS = 'id, tourId, fromId, toId, amount, kind, date, note, updatedAt'`
  - `ACTIVITY_COLS = 'id, tourId, action, entityType, entityId, oldValue, newValue, at'`
- `createRepo` keeps every existing signature.

- [ ] **Step 1: Write the failing tests** in `repo.test.ts`:
  - `deleteExpense keeps the row marked deleted and hides it`:
    - After the delete, `getExpense(id)` is `null` and `listExpenses(tourId)` is `[]`.
    - The raw `SELECT deletedAt FROM expenses WHERE id = ?` is non-null.
    - The last activity entry is `action: 'delete'`.
    - A second `deleteExpense(id)` throws `Expense not found`.
  - `deleteTransfer keeps the row marked deleted and hides it`: the same checks for transfers.
  - `deleteTour marks the tour and its members, expenses and transfers deleted`:
    - `listTours()` excludes it and `getTour(id)` is `null`.
    - The raw rows in all four tables have a non-null `deletedAt`.
  - `returned objects keep their shape`:
    - `Object.keys(getTour(id)!)` equals the `TOUR_COLS` names, and likewise for a member, an expense and a transfer.
    - An activity `newValue` parsed from JSON has no `deletedAt` key.
- [ ] **Step 2: Run** `npx jest __tests__/db/repo.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Every `SELECT *` becomes `SELECT <COLS>`.
  - Every get and list of tours, members, expenses and transfers adds `deletedAt IS NULL`.
  - `deleteExpense` and `deleteTransfer` run `UPDATE ... SET deletedAt = ?, updatedAt = ?` with `now()`.
  - `deleteTour` runs the same update on `tours` and on `members`, `expenses` and `transfers` with that `tourId`. It keeps the activity rows, which are unreachable once the tour is hidden.
  - Update the `deleteTour` doc comment to say this.
- [ ] **Step 4: Run** `npx jest __tests__/db __tests__/services`. Expected: PASS. Fix any existing test that asserted rows were physically gone, so it asserts they're hidden instead, and say so in the commit message.

### Task 3: Backup ignores deleted trips and can restore them

**Files:**
- Modify: `src/backup/backup.ts` (the `all()` helper at line 38, `exportAll`, and the import at lines 249-278)
- Test: `__tests__/backup/roundtrip.test.ts`

**Interfaces:**
- Consumes the column lists from Task 2.

- [ ] **Step 1: Write the failing tests:**
  - `export leaves out a deleted trip`: create two trips, delete one, then `exportAll`. The parsed `tours` contain only the other one, and no member, expense, transfer or activity row has the deleted trip's `tourId`.
  - `a deleted trip comes back from an older backup`: export, delete the trip, import that backup into the same database. `listTours()` contains it again, and `tourSummary` balances equal the ones before the delete.
- [ ] **Step 2: Run** `npx jest __tests__/backup`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - **Export:** select `<COLS>` from rows with `deletedAt IS NULL`. Select activity only for tours that aren't deleted.
  - **Import:** the "already on this phone" set reads only tours that aren't deleted. The five inserts become `INSERT OR REPLACE`, which overwrites a deleted copy with the same id and resets its new columns to their defaults.
- [ ] **Step 4: Run** `npx jest __tests__/backup`. Expected: PASS.

### Task 4: Finish gate and ship

- [ ] Run `npx tsc --noEmit` and `npx jest`: all pass.
- [ ] Run `npx eslint src/db src/backup __tests__/db __tests__/backup`: clean.
- [ ] Update `docs/PROGRESS.md`: chunk 1 ✅.
- [ ] Commit only the files changed by this chunk, then push `feat/local-sync-schema` and merge it into `develop` with `--no-ff`.
- [ ] **Not seen on the phone:** there's no visible change. The upgrade test stands in for a phone with real trips. Installing the APK is optional; ask first.
