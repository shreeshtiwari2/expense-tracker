import { open } from '@op-engineering/op-sqlite';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { DB_NAME, DatabaseUndecryptableError, openEncryptedDatabase } from '@/db/client';
import { getOrCreateDbKey, toSqlCipherRawKey, type KeyStore } from '@/security/dbKey';
import { authenticate } from '@/security/localAuth';
import { SECURE_STORE_KEYS, SECURE_STORE_OPTIONS } from '@/security/secureStoreKeys';
import { deleteAllData, type WipeReport } from '@/security/wipe';

import { useSession } from './sessionStore';

const keyStore: KeyStore = {
  get: (key) => SecureStore.getItemAsync(key, SECURE_STORE_OPTIONS),
  set: (key, value) => SecureStore.setItemAsync(key, value, SECURE_STORE_OPTIONS),
};

/** Ask for biometrics / device credential, then open the encrypted database. */
export async function unlock(): Promise<void> {
  const { status, set } = useSession.getState();
  if (status === 'unlocking' || status === 'ready') return;
  set({ status: 'unlocking', errorMessage: null });

  const auth = await authenticate();
  if (!auth.ok) {
    set({ status: auth.reason === 'no_device_security' ? 'needs_device_security' : 'locked' });
    return;
  }
  try {
    const { hexKey } = await getOrCreateDbKey(keyStore, getRandomBytes);
    const database = await openEncryptedDatabase(toSqlCipherRawKey(hexKey));
    set({ status: 'ready', database });
  } catch (error) {
    if (error instanceof DatabaseUndecryptableError) {
      set({ status: 'undecryptable' });
      return;
    }
    // Never surface the raw message: Drizzle includes bound parameters (amounts, merchants).
    const name = error instanceof Error ? error.name : 'UnknownError';
    set({ status: 'error', errorMessage: `The database could not be opened (${name}).` });
  }
}

/** Close the database and return to the lock screen. The key never stays in JS state. */
export function lock(): void {
  const { database, set } = useSession.getState();
  database?.close();
  set({ status: 'locked', database: null });
}

export async function wipeEverything(): Promise<WipeReport> {
  const { database, set } = useSession.getState();
  const report = await deleteAllData({
    secretKeys: Object.values(SECURE_STORE_KEYS),
    deleteSecret: (key) => SecureStore.deleteItemAsync(key, SECURE_STORE_OPTIONS),
    destroyDatabase: database ? () => database.destroy() : undefined,
    deleteDatabaseFile: async () => {
      // No live connection (locked or undecryptable): open the file without a key just to
      // delete it. Nothing is read from it.
      open({ name: DB_NAME }).delete();
    },
  });
  set({ status: 'locked', database: null, errorMessage: null, backgroundedAt: null });
  return report;
}
