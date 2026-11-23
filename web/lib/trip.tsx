'use client';
import type { Tour } from '@core/money/types';
import type { TourSummary } from '@core/services/tourService';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { toTour } from './rows';
import { roleOf, type Role } from './rules';
import { phoneService, tripData, type TripData } from './summary';
import { db, newId, now } from './supabase';

export type Trip = { tour: Tour; data: TripData; summary: TourSummary; role: Role; userId: string; reload: () => Promise<void> };

const TripContext = createContext<Trip | null>(null);
export const useTrip = () => useContext(TripContext)!;

/** Loads one trip as the signed-in user sees it; row security decides which rows come back. */
export function useLoadTrip(id: string, userId: string) {
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    const q = (table: string) => db().from(table).select('*').eq('tour_id', id);
    const [t, m, f, e, x, a] = await Promise.all([
      db().from('tours').select('*').eq('id', id).is('deleted_at', null).maybeSingle(),
      q('members'), q('personal_funds'), q('expenses'), q('transfers'), q('activity').order('server_updated_at'),
    ]);
    const err = t.error ?? m.error ?? f.error ?? e.error ?? x.error ?? a.error;
    if (err) return setError(err.message);
    if (!t.data) return setError('This trip is not here, or you are not in it.');
    const data = tripData({ members: m.data!, funds: f.data!, expenses: e.data!, transfers: x.data!, activity: a.data! });
    const tour = toTour(t.data);
    setTrip({ tour, data, summary: phoneService(data, tour).tourSummary(id), role: roleOf(data.members, userId), userId, reload });
  }, [id, userId]);
  useEffect(() => { reload(); }, [reload]);
  return { trip, error };
}

export const TripProvider = ({ trip, children }: { trip: Trip; children: React.ReactNode }) => (
  <TripContext.Provider value={trip}>{children}</TripContext.Provider>
);

/** One activity line, in the phone's shape. Personal entries carry their person so the log stays private. */
export async function logActivity(
  tourId: string, action: 'create' | 'edit' | 'delete', entityType: 'expense' | 'transfer' | 'member', entityId: string,
  oldValue: string | null, newValue: string | null, personalOf: string | null = null,
) {
  const { error } = await db().from('activity').insert({
    id: newId(), tour_id: tourId, action, entity_type: entityType, entity_id: entityId, old_value: oldValue, new_value: newValue, at: now(), personal_of: personalOf,
  });
  if (error) throw error;
}

/** Supabase errors are plain objects; give the person a sentence either way. */
export const message = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message ?? 'Something went wrong.');
