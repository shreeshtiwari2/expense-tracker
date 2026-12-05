import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { shouldRelock } from '@/security/appLock';

import { lock } from './session';
import { useSession } from './sessionStore';

/**
 * Relocks after 1 minute in the background (FR-1.3). Returns whether the app is in the
 * foreground, so the caller can cover content in the iOS app switcher snapshot.
 */
export function useAutoLock(): boolean {
  const [foreground, setForeground] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const onChange = (next: AppStateStatus) => {
      const { backgroundedAt, set, status } = useSession.getState();
      if (next === 'active') {
        setForeground(true);
        if (status === 'ready' && shouldRelock(backgroundedAt, Date.now())) lock();
        set({ backgroundedAt: null });
      } else {
        setForeground(false);
        if (next === 'background' && backgroundedAt === null) set({ backgroundedAt: Date.now() });
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, []);

  return foreground;
}
