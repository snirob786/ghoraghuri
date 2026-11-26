// A trip's figures and checks, done by the phone's own tour service so the web can never drift from it (design §11).
import type { Repo } from '@core/db/repo';
import { createTourService, type TourSummary } from '@core/services/tourService';
import type { Tour } from '@core/money/types';
import { live, toActivity, toExpense, toMember, toTransfer } from './rows';

type Row = Record<string, unknown>;
export type TripRows = { members: Row[]; expenses: Row[]; transfers: Row[]; activity?: Row[]; funds?: Row[] };
export type TripData = ReturnType<typeof tripData>;

export function tripData(rows: TripRows) {
  const funds = Object.fromEntries((rows.funds ?? []).map((f) => [String(f.member_id), Number(f.amount)]));
  return {
    members: live(rows.members).map((m) => toMember(m, funds)),
    expenses: live(rows.expenses).map(toExpense),
    transfers: live(rows.transfers).map(toTransfer),
    activity: (rows.activity ?? []).map(toActivity),
  };
}

/**
 * The phone's tour service over rows already loaded. Its save calls hand back what would be saved, so the web
 * gets the phone's checks and splits, then writes the result to Supabase itself.
 */
export function phoneService(d: TripData, tour?: Tour) {
  const repo = {
    getTour: () => tour ?? null,
    listMembers: () => d.members,
    listExpenses: () => d.expenses,
    listTransfers: () => d.transfers,
    listActivity: () => d.activity,
    getExpense: (id: string) => d.expenses.find((e) => e.id === id) ?? null,
    saveExpense: <T,>(x: T) => x,
    saveTransfer: <T,>(x: T) => x,
    addMember: <T,>(x: T) => x,
    // The web sets waiting or approved itself (rules.ts statusFor), so the phone's own role check stays out of it.
    myRole: () => 'none' as const,
  };
  return createTourService(repo as unknown as Repo);
}

export const tripSummary = (rows: TripRows): TourSummary => phoneService(tripData(rows)).tourSummary('');
