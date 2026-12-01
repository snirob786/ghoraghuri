# Notes and photos on entries: design

**Status:** approved by the owner on 2026-12-01 (up to 10 photos per entry; people get photos too).

## Intent
Let the owner keep proof and context with each entry: a free-text note and photos (receipt, proof of payment, a face) on every add and edit screen for expenses, money in, settle payments and people.

## Goals
- A **Note** field (optional, plain text) and a **Photos** field (optional, up to 10) on: New/Edit expense, Money in (add/edit), a settle payment's details, People add and People edit.
- Photos come from the gallery or the camera. Each can be removed. Tapping a thumbnail opens it full screen.
- A person's first photo shows as their avatar on the People list.
- Existing trips keep working: the database change only adds.

## Non-goals
- No cloud, no sync, no sharing of photos in Share/Copy text.
- No photos inside the backup text (it is copied as text). No photo editing or cropping. No video.

## Anti-goals
- A photo failure (denied, cancelled, disk full) must never lose the entry being saved.
- No new permission prompt at install; no change to any money figure.

## Approaches considered
1. **Photo columns on each table** (JSON list of file names on expenses, transfers, members). Smallest change, but the same list logic three times and no way to cap or query it in one place.
2. **One `attachments` table** (owner type, owner id, file name) plus a `note` column on expenses and members. One code path for all four screens. **Chosen.**
3. **Photos as base64 in SQLite.** Bloats the database and every backup export. Rejected.

## Design
- **Data:** table `attachments(id, tourId, ownerType 'expense'|'transfer'|'member', ownerId, file, position, createdAt)`. `note TEXT NOT NULL DEFAULT ''` added to `expenses` and `members` (`transfers` already has `note`). Migration only adds, so old phones upgrade in place.
- **Files:** the picker returns a shrunk copy (max 1280 px, JPEG quality 0.8). The app copies it into its private folder `<DocumentDirectory>/photos/` and stores only the file name.
- **Cap:** 10 per entry, enforced in `tourService.setPhotos`, and the Add button hides at 10.
- **UI:** two shared components, `NoteField` and `PhotoField`, used by every form; `PhotoViewer` for full screen. The settle screen's paid rows open a new `TransferDetails` screen (note and photos) because paying there is one tap with undo and has no form.
- **Backup:** version 3 adds `note` on expenses and people; versions 1 and 2 still restore (note becomes empty). Photos are not included and the Backup screen says so.
- **Camera permission:** the camera opens through the system camera app (`launchCamera`), so no `CAMERA` permission is declared and nothing is asked at install.
- **Dependencies (new APK needed):** `react-native-image-picker`, `react-native-fs`.

## Left to the builder
Exact layout of the thumbnail strip, copy for empty/error text (use `impeccable clarify`), and where in each form the two fields sit (note after the main fields, photos after note, above Save).
