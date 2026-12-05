import { deleteAllData, type WipeDeps } from './wipe';

function deps(overrides: Partial<WipeDeps> = {}) {
  const calls: string[] = [];
  const base: WipeDeps = {
    secretKeys: ['db.key.v1', 'gmail.token'],
    deleteSecret: async (key) => {
      calls.push(`secret:${key}`);
    },
    destroyDatabase: () => {
      calls.push('database');
    },
    deleteDatabaseFile: async () => {
      calls.push('database-file');
    },
    extraSteps: [{ name: 'google-signout', run: async () => void calls.push('google-signout') }],
  };
  return { calls, deps: { ...base, ...overrides } };
}

describe('deleteAllData', () => {
  it('deletes secrets before the database, then runs extra steps', async () => {
    const { calls, deps: d } = deps();
    await expect(deleteAllData(d)).resolves.toEqual({ ok: true, failed: [] });
    expect(calls).toEqual(['secret:db.key.v1', 'secret:gmail.token', 'database', 'google-signout']);
  });

  it('deletes the file directly when no connection is open', async () => {
    const { calls, deps: d } = deps({ destroyDatabase: undefined });
    await deleteAllData(d);
    expect(calls).toContain('database-file');
    expect(calls).not.toContain('database');
  });

  it('keeps going after a failure and reports every failed step', async () => {
    const { calls, deps: d } = deps({
      deleteSecret: async (key) => {
        if (key === 'db.key.v1') throw new Error('keystore busy');
        calls.push(`secret:${key}`);
      },
      destroyDatabase: () => {
        throw new Error('locked');
      },
    });
    const report = await deleteAllData(d);
    expect(report.ok).toBe(false);
    expect(report.failed.map((f) => f.step)).toEqual(['secret:db.key.v1', 'database']);
    expect(calls).toEqual(['secret:gmail.token', 'google-signout']);
  });
});
