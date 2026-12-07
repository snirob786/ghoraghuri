# Notes and Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an optional note and up to 10 photos (gallery or camera) to expenses, money in, settle payments and people, on every add and edit screen.

**Architecture:** One `attachments` table (owner type + owner id + file name) and a `note` column on `expenses` and `members`. Photos are shrunk by the picker, copied into the app's private folder, and only the file name is stored. Two shared controlled components (`NoteField`, `PhotoField`) are dropped into each form; the service replaces an entry's photo set in one call (`setPhotos`).

**Tech Stack:** React Native 0.7x bare (Android first), op-sqlite style `Db` wrapper in `src/db`, Jest + @testing-library/react-native, new deps `react-native-image-picker`, `react-native-fs`.

**Spec:** `docs/superpowers/specs/2026-12-01-notes-and-photos-design.md`

## Global Constraints

- Max **10** photos per entry; the Add control disappears at 10. `MAX_PHOTOS = 10` lives in `src/services/tourService.ts`.
- Picked photos: `maxWidth: 1280`, `maxHeight: 1280`, `quality: 0.8`, JPEG. Stored under `<RNFS.DocumentDirectoryPath>/photos/<uuid>.jpg`.
- Migration only **adds** (`note TEXT NOT NULL DEFAULT ''`, new table). Never drop or rewrite existing columns.
- No `CAMERA` permission in `AndroidManifest.xml`; the camera opens through the system camera app.
- Photos are never in the backup text, Share/Copy text, or activity log; notes are in backups from `BACKUP_VERSION = 3`. Versions 1 and 2 still restore.
- Reuse `src/ui/` components and tokens in `src/theme/tokens.ts`. Minimum tap target `minTap`. Every control has an `accessibilityLabel`.
- A photo failure (cancelled, denied, copy fails) never blocks saving the entry: show a short message, keep the form as is.
- Money figures must not change. `npx tsc --noEmit` and `npx jest` pass after every task.

## Review Focus

- Pick cancelled by the user: no change, no error shown.
- Copy to the app folder fails (disk full): message shown, entry still saves without that photo.
- An 11th photo (e.g. gallery returns 4 when 8 are present): only the room left is kept, message says so.
- Photo file missing on disk (restored phone, cleared storage): thumbnail shows a "Photo missing" placeholder, no crash, remove still works.
- Expense deleted then undone: its note and photos come back (attachments are kept when the parent is only marked deleted).
- Very long note (2,000+ characters) and large system font: field scrolls, Save stays reachable.
- Restoring a version 2 backup (no `note`): restores with empty notes.

---

### Task 1: Schema, types and repo

**Files:**
- Modify: `src/db/migrations.ts`, `src/db/columns.ts`, `src/money/types.ts`, `src/db/repo.ts`
- Test: `__tests__/db/attachments.test.ts`, extend `__tests__/db/upgrade.test.ts`

**Interfaces:**
- Produces (`src/money/types.ts`): `export type OwnerType = 'expense' | 'transfer' | 'member'; export interface Attachment { id: string; tourId: string; ownerType: OwnerType; ownerId: string; file: string; position: number }`; `Expense.note: string`; `Member.note: string`.
- Produces (repo): `listAttachments(ownerType: OwnerType, ownerId: string): Attachment[]` (ordered by position), `listTourAttachments(tourId: string): Attachment[]`, `addAttachment(a: { tourId: string; ownerType: OwnerType; ownerId: string; file: string }): Attachment` (position = current count), `removeAttachment(id: string): void` (hard delete the row), `saveExpense` and `updateMember`/`addMember` persist `note`; `updateTransferNote(id: string, note: string): Transfer`.

- [ ] **Step 1: Write failing tests** in `__tests__/db/attachments.test.ts` using the in-memory db from `__tests__/helpers/testDb.ts`: `it('stores and lists attachments in order')` (add 3, expect `file` order and `position` 0,1,2); `it('removeAttachment deletes only that row')`; `it('expense note round-trips through saveExpense')` (note `'bought at Sajek market'`); `it('member note round-trips')`; `it('updateTransferNote changes only the note and logs an edit')`. In `upgrade.test.ts` add: a database built with the previous schema (no `note`, no `attachments`) migrates with existing rows intact and `note === ''`.
- [ ] **Step 2: Run** `npx jest __tests__/db` → FAIL (no table/column).
- [ ] **Step 3: Implement** the `attachments` table (`id TEXT PRIMARY KEY, tourId TEXT NOT NULL, ownerType TEXT NOT NULL, ownerId TEXT NOT NULL, file TEXT NOT NULL, position INTEGER NOT NULL, createdAt TEXT NOT NULL`, index on `(ownerType, ownerId)`) in `migrate`, and `['expenses','note',"TEXT NOT NULL DEFAULT ''"]`, `['members','note',"TEXT NOT NULL DEFAULT ''"]` in the added-columns list. Add `note` to `EXPENSE_COLS` and `MEMBER_COLS`; carry it through `toExpense`, `toMember`, the INSERT/UPDATE statements in `repo.ts`, and `NewMember`/`ExpenseInput` (default `''`). Attachments are not touched by `deleteExpense`/`deleteTour`.
- [ ] **Step 4: Run** `npx jest __tests__/db && npx tsc --noEmit` → PASS. Fix compile errors in tests that build `Expense`/`Member` literals by adding `note: ''` (use a search for `personalFund:` and `payerId:` literals).
- [ ] **Step 5: Commit** `feat: attachments table and notes on expenses and people`.

### Task 2: Service

**Files:** Modify `src/services/tourService.ts`; Test `__tests__/services/notesPhotos.test.ts`

**Interfaces:**
- Consumes: Task 1 repo methods.
- Produces: `export const MAX_PHOTOS = 10`; `ExpenseInput.note?: string`; `photos(ownerType: OwnerType, ownerId: string): Attachment[]`; `setPhotos(tourId: string, ownerType: OwnerType, ownerId: string, files: string[]): void` (adds files not yet stored, removes stored ones not in `files`, keeps order; throws `ValidationError('A entry can have up to 10 photos.')` if `files.length > MAX_PHOTOS`); `setMemberNote(tourId: string, memberId: string, note: string): Member`; `setTransferNote(id: string, note: string): Transfer`; `addMember(tourId, name, isPotHolder, userId?, note = '')`.

- [ ] **Step 1: Failing tests:** 11 files throws `ValidationError` and stores nothing; `setPhotos` with `['a','b']` then `['b','c']` leaves `b,c` in that order; note is trimmed and capped at 2000 characters (longer throws `ValidationError`); `updateExpense(id, {..., note:'x'})` keeps photos; deleting then re-saving an expense (undo) keeps its photos; `setMemberNote` on a removed member still works.
- [ ] **Step 2: Run** `npx jest __tests__/services/notesPhotos.test.ts` → FAIL.
- [ ] **Step 3: Implement** the functions above on the service; validate note length (`MAX_NOTE = 2000`) in one helper used by all.
- [ ] **Step 4: Run** `npx jest __tests__/services && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat: service for notes and photos`.

### Task 3: Backup version 3

**Files:** Modify `src/backup/backup.ts`; Test extend `__tests__/backup/roundtrip.test.ts`, `__tests__/backup/damaged.test.ts`

- [ ] **Step 1: Failing tests:** export then restore keeps expense and member notes; a version 2 backup (fixture without `note`) restores with `note === ''`; a non-string `note` is refused with a `BackupError` naming `"note"`; `BACKUP_VERSION` is 3 and a version 4 backup is refused with the "reads versions 1 to 3" message.
- [ ] **Step 2: Run** `npx jest __tests__/backup` → FAIL.
- [ ] **Step 3: Implement:** `BACKUP_VERSION = 3` (update the doc comment: "3 added notes"); `exportAll` already uses `*_COLS`; parse `note` with a helper `noteOf(r, what, i)` returning `''` when the key is absent and failing when present but not a string; write it in the restore INSERTs.
- [ ] **Step 4: Run** `npx jest __tests__/backup` → PASS.
- [ ] **Step 5: Commit** `feat: backup carries notes (version 3)`.

### Task 4: Native deps and photo storage module

**Files:** Modify `package.json`, `__tests__/helpers/jestSetup.ts`; Create `src/platform/photos.ts`; Test `__tests__/platform/photos.test.ts`

**Interfaces:**
- Produces: `export type PhotoSource = 'camera' | 'gallery'`; `export type PickResult = { files: string[]; error?: string }`; `pickPhotos(source: PhotoSource, room: number): Promise<PickResult>` (never throws; cancel returns `{ files: [] }` with no `error`; at most `room` files kept, `error` says how many were left out); `photoUri(file: string): string` (`file://` + folder + file); `photoExists(file: string): Promise<boolean>`.

- [ ] **Step 1:** `npm install react-native-image-picker react-native-fs`. Add jest mocks in `jestSetup.ts` for both (picker: `launchCamera`, `launchImageLibrary` as `jest.fn()`; fs: `DocumentDirectoryPath: '/docs'`, `mkdir`, `copyFile`, `exists`, `unlink` as `jest.fn()` resolving).
- [ ] **Step 2: Failing tests:** gallery call passes `selectionLimit: room, mediaType: 'photo', maxWidth: 1280, maxHeight: 1280, quality: 0.8`; cancel → `{ files: [] }`; 4 returned with `room` 2 → 2 files and `error` mentions 2 left out; `copyFile` rejecting → that file skipped, `error` set, others kept; `didCancel`/`errorCode: 'permission'` → `error: 'Photos are not allowed for Ghoraghuri. Turn them on in Settings.'`.
- [ ] **Step 3: Implement** `src/platform/photos.ts`; file names from `randomUUID()` in `src/db/uuid.ts`, `mkdir` the photos folder before copying.
- [ ] **Step 4: Run** `npx jest __tests__/platform && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat: pick and store photos` (include `package.json`, `package-lock.json`).

### Task 5: Shared UI components

**Files:** Create `src/ui/NoteField.tsx`, `src/ui/PhotoField.tsx`, `src/ui/PhotoViewer.tsx`; Test `__tests__/ui/photoField.test.tsx`

**Interfaces:**
- Consumes: `pickPhotos`, `photoUri`, `photoExists`, `MAX_PHOTOS`.
- Produces: `NoteField({ value: string; onChange(v: string): void; label?: string })` (multiline, label "Note (optional)", `maxLength` 2000, `accessibilityLabel="Note"`); `PhotoField({ files: string[]; onChange(files: string[]): void })` (thumbnail strip, "Add photo" opens a two-choice sheet "Take photo" / "From gallery", × per thumbnail with label `Remove photo 3`, count text `3 of 10`, Add hidden at 10, message line for `PickResult.error`); `PhotoViewer({ uri: string | null; onClose(): void })` (full-screen modal, close button label "Close photo").

- [ ] **Step 1: Failing tests:** adding via gallery appends and calls `onChange`; Add control absent at 10; remove calls `onChange` without that file; cancelled pick calls nothing and shows no message; error from `pickPhotos` shows its text; missing file (`photoExists` false) shows "Photo missing".
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Run `impeccable:impeccable` `clarify` on the copy and read `docs/superpowers/specs/assets/mockup-v2-screens.html` and `src/theme/tokens.ts` first. Thumbnails 72 px, `radius` token, strip scrolls horizontally.
- [ ] **Step 4: Run** `npx jest __tests__/ui && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat: note and photo fields`.

### Task 6: Expense form

**Files:** Modify `src/screens/ExpenseForm.tsx`, `src/screens/Expenses.tsx` (show a small photo/note marker on rows that have either); Test extend `__tests__/screens/expenses.test.tsx`

- [ ] **Step 1: Failing tests:** new expense with note + 2 photos saves them (`service.photos('expense', id)` has 2, `listExpenses()[0].note` set); edit shows the saved note and photos, removing one saves the rest; changing only the note counts as a change for the leave-guard (`snapshot` includes note and photo list); a photo error leaves the expense saved.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement:** state `note`, `photos` (init from `existing` and `service.photos`); add both to `snapshot`, to the error-clearing effect, and to `input.note`; call `service.setPhotos(tourId, 'expense', saved.id, photos)` after `addExpense`/`updateExpense`. Place `NoteField` then `PhotoField` after the payment/split sections, above Save.
- [ ] **Step 4: Run** `npx jest __tests__/screens/expenses.test.tsx && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat: note and photos on expenses`.

### Task 7: Money in and settle payments

**Files:** Modify `src/screens/MoneyIn.tsx`, `src/screens/Settle.tsx`, `src/navigation/AppNavigator.tsx`; Create `src/screens/TransferDetails.tsx`; Test `__tests__/screens/transferDetails.test.tsx`

**Interfaces:** route `TransferDetails` with param `{ id: string; transferId: string }` (`id` = tour id, same as other tour routes; push with `router.push(`/tour/${id}/transfer?transferId=${t.id}`)` following the existing route-string style in `src/navigation/router`).

- [ ] **Step 1: Failing tests:** Money in: add contribution with note and 1 photo → saved; its row in "received" shows the note and opens details. `TransferDetails`: shows who paid whom and amount, edits note and photos, Save keeps amount and parties unchanged (`service.setTransferNote`, `setPhotos(..., 'transfer', ...)`); Settle's paid row opens it.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Money in form: reuse its existing `note` state with `NoteField`, add `PhotoField`, save photos after `recordContribution` (it returns the `Transfer`). `TransferDetails`: ListRow summary at the top, then `NoteField`, `PhotoField`, Save; leave-guard via `useLeaveGuard`. Settle: each paid row gets `onPress` to the details screen and a marker when note/photos exist; the one-tap "Mark paid" flow and its undo are unchanged.
- [ ] **Step 4: Run** `npx jest __tests__/screens && npx tsc --noEmit` → PASS (existing settle tests must still pass).
- [ ] **Step 5: Commit** `feat: note and photos on money in and settle payments`.

### Task 8: People

**Files:** Modify `src/screens/People.tsx`, `src/screens/Person.tsx`, `src/ui/Avatar.tsx`; Test extend `__tests__/screens/people.test.tsx`

- [ ] **Step 1: Failing tests:** adding a person with note + photo stores both; inline edit shows and saves note and photos (`setMemberNote`, `setPhotos(..., 'member', ...)`); the list shows the first photo as the avatar when one exists and initials otherwise; Person page shows the note and a photo strip (tap opens viewer); renaming does not drop photos.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement:** `Avatar` gets optional `photoFile?: string` and falls back to the current look when the file is missing. Add `NoteField`/`PhotoField` to the add card and to the inline edit panel (inside `saveEdit` call `setMemberNote` and `setPhotos`). Load first photos for all members in one `listTourAttachments` pass, not one query per row.
- [ ] **Step 4: Run** `npx jest && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat: note and photos on people`.

### Task 9: Backup screen wording

**Files:** Modify `src/screens/Backup.tsx`; Test extend `__tests__/screens/backup.test.tsx`

- [ ] **Step 1: Failing test:** the Backup screen shows "Notes are saved in the backup. Photos are not: they stay on this phone only." 
- [ ] **Step 2–4:** run → FAIL, add the line near the export action (clarify the copy), run → PASS.
- [ ] **Step 5: Commit** `docs: backup screen says photos stay on the phone`.

### Task 10: Build, device check, ship

- [ ] **Step 1:** `npx tsc --noEmit`, `npx jest`, `npx eslint` on changed files: all pass (0 errors).
- [ ] **Step 2:** Build with `chrisbanes-skills:gradle-run`: `./android/gradlew -p android assembleRelease -PreactNativeArchitectures=arm64-v8a`. Then `adb install -r android/app/build/outputs/apk/release/app-release.apk` (never uninstall or clear data).
- [ ] **Step 3: On the phone**, with mobile-mcp: add an expense with a note and a gallery photo; take a camera photo on an edit; open the photo full screen; add 10 photos and see Add disappear; settle details; person photo as avatar; large system font and a 100-character name; force-stop and reopen (photos persist). Do not change the user's real trips: use a throwaway trip and delete it after. Restore font size.
- [ ] **Step 4:** `superpowers:verification-before-completion`, then ship per the project Shipping rule (commit named paths, push `feat/notes-photos`, merge into `develop --no-ff`, push).
