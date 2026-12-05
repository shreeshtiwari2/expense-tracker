import { SECURE_STORE_KEYS } from './secureStoreKeys';

export interface KeyStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export const DB_KEY_BYTES = 32;
const HEX_KEY = /^[0-9a-f]{64}$/;

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

/**
 * SQLCipher raw-key syntax. The key is already 256 random bits, so SQLCipher's PBKDF2
 * passphrase stretching would only slow every app open without adding security.
 */
export function toSqlCipherRawKey(hexKey: string): string {
  if (!HEX_KEY.test(hexKey)) throw new Error('Database key has an invalid format.');
  return `x'${hexKey}'`;
}

/**
 * Returns the database key, generating and storing one on first run.
 *
 * `isFirstRun` lets the caller refuse to open an existing database file with a freshly made
 * key: if the key vanished (OS restore, Keystore reset) the old file is unreadable and must
 * not be silently overwritten.
 */
export async function getOrCreateDbKey(
  store: KeyStore,
  randomBytes: (count: number) => Uint8Array,
): Promise<{ hexKey: string; created: boolean }> {
  const existing = await store.get(SECURE_STORE_KEYS.dbKey);
  if (existing !== null) {
    if (!HEX_KEY.test(existing)) throw new Error('Stored database key is corrupt.');
    return { hexKey: existing, created: false };
  }
  const bytes = randomBytes(DB_KEY_BYTES);
  if (bytes.length !== DB_KEY_BYTES) throw new Error('Random generator returned too few bytes.');
  const hexKey = bytesToHex(bytes);
  await store.set(SECURE_STORE_KEYS.dbKey, hexKey);
  // Read back: a store that silently drops writes would otherwise strand the database.
  const confirmed = await store.get(SECURE_STORE_KEYS.dbKey);
  if (confirmed !== hexKey) throw new Error('Could not persist the database key.');
  return { hexKey, created: true };
}
