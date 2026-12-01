import { randomUUID } from '../db/uuid';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Db } from '../db/db';
import { openSqliteDb } from '../db/sqliteDb';
import { migrate } from '../db/migrations';
import { createRepo } from '../db/repo';
import { createTourService, type TourService } from '../services/tourService';

export type Services = { db: Db; service: TourService };

const ServicesContext = createContext<Services | null>(null);

// Module-level so the production database is opened and migrated exactly once.
let services: Services | null = null;
function getServices(): Services {
  if (!services) {
    const db = openSqliteDb();
    migrate(db);
    const repo = createRepo(db, randomUUID, () => new Date().toISOString());
    services = { db, service: createTourService(repo) };
  }
  return services;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const value = useMemo(getServices, []);
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

// test seam: only tests use this (with an in-memory db); the app always goes through AppProviders.
/** Supplies a ready-made db and service, e.g. an in-memory one in tests. */
export function ServiceProvider({ value, children }: { value: Services; children: ReactNode }) {
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

function useServices(): Services {
  const ctx = useContext(ServicesContext);
  if (!ctx) throw new Error('AppProviders is missing from the component tree');
  return ctx;
}

export const useDb = (): Db => useServices().db;
export const useTourService = (): TourService => useServices().service;
