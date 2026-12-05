import * as SecureStore from 'expo-secure-store';

/**
 * Every value the app keeps in Keychain / Keystore. "Delete all data" iterates this list, so
 * any new secret (for example the Gmail OAuth token in Phase 6) MUST be added here.
 */
export const SECURE_STORE_KEYS = {
  dbKey: 'db.key.v1',
} as const;

export type SecureStoreKey = (typeof SECURE_STORE_KEYS)[keyof typeof SECURE_STORE_KEYS];

/**
 * Readable only while the device is unlocked and never migrated to another device or backup.
 * A restored backup therefore cannot decrypt the database: by design (PRD R4 handles backup
 * separately with a user passphrase).
 */
export const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
