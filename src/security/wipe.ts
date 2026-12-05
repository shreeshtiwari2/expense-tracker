export interface WipeDeps {
  /** Removes one Keychain / Keystore entry. */
  deleteSecret(key: string): Promise<void>;
  secretKeys: readonly string[];
  /** Closes the DB connection and deletes the file. Undefined when no DB is open. */
  destroyDatabase?: (() => void | Promise<void>) | undefined;
  /** Deletes the DB file without a live connection (e.g. it could not be decrypted). */
  deleteDatabaseFile(): Promise<void>;
  /** Extra steps from later phases, e.g. revoking the Gmail token. */
  extraSteps?: readonly { name: string; run: () => Promise<void> }[];
}

export interface WipeReport {
  ok: boolean;
  failed: { step: string; message: string }[];
}

/**
 * FR-1.4 "Delete all data". Order matters:
 * 1. Secrets first. Once the key is gone the database file is unreadable even if a later
 *    step fails (crypto-shredding).
 * 2. Database file.
 * 3. Everything else.
 * Every step runs even if an earlier one failed; failures are reported, never swallowed.
 */
export async function deleteAllData(deps: WipeDeps): Promise<WipeReport> {
  const failed: WipeReport['failed'] = [];
  const attempt = async (step: string, run: () => void | Promise<void>) => {
    try {
      await run();
    } catch (error) {
      failed.push({ step, message: error instanceof Error ? error.message : String(error) });
    }
  };

  for (const key of deps.secretKeys) {
    await attempt(`secret:${key}`, () => deps.deleteSecret(key));
  }
  if (deps.destroyDatabase) {
    await attempt('database', deps.destroyDatabase);
  } else {
    await attempt('database-file', deps.deleteDatabaseFile);
  }
  for (const step of deps.extraSteps ?? []) {
    await attempt(step.name, step.run);
  }
  return { ok: failed.length === 0, failed };
}
