// Columns of today's object shapes. Reading by name keeps the sync columns (deletedAt, createdBy, status...) out of
// app objects, activity snapshots and backups until a feature needs them.
export const TOUR_COLS = 'id, name, startDate, endDate, ownerMemberId, updatedAt, startTime, startedAt, stoppedAt';
export const MEMBER_COLS = 'id, tourId, name, isPotHolder, isOwner, removed, personalFund, note, updatedAt';
export const EXPENSE_COLS = 'id, tourId, title, category, amount, payerId, shares, personalOf, payments, note, date, status, updatedAt, departsAt';
export const TRANSFER_COLS = 'id, tourId, fromId, toId, amount, kind, date, note, status, updatedAt';
export const ACTIVITY_COLS = 'id, tourId, action, entityType, entityId, oldValue, newValue, at';
export const PACKING_COLS = 'id, tourId, name, packed, updatedAt';
export const ATTACHMENT_COLS = 'id, tourId, ownerType, ownerId, file, position';
