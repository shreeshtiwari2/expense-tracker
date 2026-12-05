import { bytesToHex, getOrCreateDbKey, toSqlCipherRawKey, type KeyStore } from './dbKey';
import { SECURE_STORE_KEYS } from './secureStoreKeys';

function memoryStore(
  initial: Record<string, string> = {},
): KeyStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    get: async (k) => data[k] ?? null,
    set: async (k, v) => {
      data[k] = v;
    },
  };
}

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i);

describe('getOrCreateDbKey', () => {
  it('creates a 256-bit key on first run and stores it', async () => {
    const store = memoryStore();
    const { hexKey, created } = await getOrCreateDbKey(store, bytes);
    expect(created).toBe(true);
    expect(hexKey).toMatch(/^[0-9a-f]{64}$/);
    expect(store.data[SECURE_STORE_KEYS.dbKey]).toBe(hexKey);
  });

  it('returns the existing key without generating a new one', async () => {
    const existing = 'ab'.repeat(32);
    const random = jest.fn(bytes);
    const result = await getOrCreateDbKey(
      memoryStore({ [SECURE_STORE_KEYS.dbKey]: existing }),
      random,
    );
    expect(result).toEqual({ hexKey: existing, created: false });
    expect(random).not.toHaveBeenCalled();
  });

  it('fails closed on a corrupt stored key', async () => {
    await expect(
      getOrCreateDbKey(memoryStore({ [SECURE_STORE_KEYS.dbKey]: 'nope' }), bytes),
    ).rejects.toThrow('corrupt');
  });

  it('fails if the random source is short', async () => {
    await expect(getOrCreateDbKey(memoryStore(), () => new Uint8Array(4))).rejects.toThrow();
  });

  it('fails if the store drops the write', async () => {
    const store: KeyStore = { get: async () => null, set: async () => undefined };
    await expect(getOrCreateDbKey(store, bytes)).rejects.toThrow('persist');
  });
});

describe('key formatting', () => {
  it('hex-encodes bytes', () => {
    expect(bytesToHex(Uint8Array.from([0, 15, 255]))).toBe('000fff');
  });

  it('uses SQLCipher raw key syntax and rejects anything else', () => {
    expect(toSqlCipherRawKey('0'.repeat(64))).toBe(`x'${'0'.repeat(64)}'`);
    expect(() => toSqlCipherRawKey("'; DROP TABLE x; --")).toThrow();
  });
});
