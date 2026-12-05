/** FR-1.3: lock on open and after 1 minute in the background. */
export const RELOCK_AFTER_MS = 60_000;

export function shouldRelock(
  backgroundedAt: number | null,
  now: number,
  graceMs = RELOCK_AFTER_MS,
): boolean {
  if (backgroundedAt === null) return false;
  // A clock moved backwards is treated as "long enough": fail closed.
  if (now < backgroundedAt) return true;
  return now - backgroundedAt >= graceMs;
}

export type DeviceSecurity = 'biometric' | 'passcode' | 'none';

export type UnlockResult =
  { ok: true } | { ok: false; reason: 'cancelled' | 'no_device_security' | 'lockout' | 'failed' };
