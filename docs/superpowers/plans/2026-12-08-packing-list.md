# Packing list Implementation Plan

**Goal:** A private packing list for each tour, for the person holding the phone.

**Spec (approved in chat 2026-12-08):** never shown to others, never in Share or Copy text, never in balances or the
activity log. Opens as its own screen from a row on Overview. Tap a row to tick it; ticked items move to the bottom.
Delete has Undo. An empty list offers starter items; any list can copy from another tour (skips duplicates, copies
unticked). Rejected: a JSON column on `tours` (private data in a row that will be shared).

**Left out:** quantities, categories, reminders, sharing.

## Tasks

1. **Storage and rules:** table `packing_items (id, tourId, name, packed, updatedAt, deletedAt)`;
   service `packingList`, `addPackingItem`, `setPacked`, `removePackingItem`, `restorePackingItem`,
   `packingSources`, `copyPacking`. Deleting a tour marks its items deleted.
   Tests: `__tests__/services/packing.test.ts` (includes the upgrade from an older database).
2. **Backup version 4:** `packing` list; versions 1 to 3 restore with none. Tests: `__tests__/backup/packing.test.ts`.
3. **UI:** `src/screens/Packing.tsx`, route `packing`, Overview row, delete-tour and backup wording.
   Tests: `__tests__/screens/packing.test.tsx`, `__tests__/navigation/packingRoute.test.tsx`.
