import * as LocalAuthentication from 'expo-local-authentication';

import type { DeviceSecurity, UnlockResult } from './appLock';

export async function getDeviceSecurity(): Promise<DeviceSecurity> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (
    level === LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG ||
    level === LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK
  ) {
    return 'biometric';
  }
  if (level === LocalAuthentication.SecurityLevel.SECRET) return 'passcode';
  return 'none';
}

/** Biometrics first, device PIN / pattern / passcode as fallback (never an app-own PIN). */
export async function authenticate(): Promise<UnlockResult> {
  if ((await getDeviceSecurity()) === 'none') {
    return { ok: false, reason: 'no_device_security' };
  }
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Unlock Expense Tracker',
    cancelLabel: 'Cancel',
    disableDeviceFallback: false,
  });
  if (result.success) return { ok: true };
  switch (result.error) {
    case 'user_cancel':
    case 'system_cancel':
    case 'app_cancel':
      return { ok: false, reason: 'cancelled' };
    case 'lockout':
      return { ok: false, reason: 'lockout' };
    case 'not_enrolled':
    case 'passcode_not_set':
      return { ok: false, reason: 'no_device_security' };
    default:
      return { ok: false, reason: 'failed' };
  }
}
