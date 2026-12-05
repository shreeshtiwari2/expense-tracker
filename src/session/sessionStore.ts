import { create } from 'zustand';

import type { OpenDatabase } from '@/db/client';

export type SessionStatus =
  'locked' | 'unlocking' | 'needs_device_security' | 'undecryptable' | 'ready' | 'error';

interface SessionState {
  status: SessionStatus;
  database: OpenDatabase | null;
  errorMessage: string | null;
  backgroundedAt: number | null;
  set(partial: Partial<Omit<SessionState, 'set'>>): void;
}

/** UI/session state only. Financial data lives in the database, never in this store. */
export const useSession = create<SessionState>((set) => ({
  status: 'locked',
  database: null,
  errorMessage: null,
  backgroundedAt: null,
  set: (partial) => set(partial),
}));
