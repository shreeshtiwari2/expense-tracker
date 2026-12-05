# Decisions

Assumptions and choices made where the build prompt, PRD or mockups were silent or ambiguous.
Rule applied throughout: when unsure, pick the option that protects user privacy.

Status: **Open** means it needs your confirmation.

## Phase 1: Foundation

### D-001 Versions: Expo SDK 58 set, not "latest of everything"

Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6.0, ESLint 9. npm has TypeScript 7 and
ESLint 10, but Expo 58 pins TypeScript ~6.0 and `eslint-config-expo` targets ESLint 9. "Latest
stable" is read as "latest that the current Expo SDK supports". Native modules are installed at
the versions Expo 58 bundles.

### D-002 Routes live in root `app/`

The template uses `src/app/`; the build prompt's architecture puts routes in `app/` and all
other code in `src/`. The prompt wins.

### D-003 Integer row ids

PRD section 6 lists `id` without a type. Integer autoincrement keys: smaller indexes and faster
joins for the 20,000-transaction drill-down target (NFR-4).

### D-004 Drizzle talks to op-sqlite through `sqlite-proxy`, with our own migrator

Drizzle 0.45 and the 1.0 RC ship an op-sqlite driver that calls `executeAsync` and
`executeRawAsync`, which op-sqlite 19 removed. Using it would fail at runtime on device. The app
uses Drizzle's generic `sqlite-proxy` driver over op-sqlite's `executeRaw` (`src/db/client.ts`),
and a small migrator (`src/db/migrate.ts`) that applies drizzle-kit's bundled migrations, each
in one transaction with its bookkeeping row. Benefit: the same executor interface runs the real
migrations on Node's built-in SQLite in Jest. Revisit when Drizzle fixes its driver.

### D-005 Database key: 256-bit raw key in Keychain/Keystore, not behind biometrics

- 32 random bytes from `expo-crypto`, stored with `expo-secure-store` at
  `WHEN_UNLOCKED_THIS_DEVICE_ONLY`: never synced or restored to another device.
- Passed to SQLCipher as a raw key (`x'…'`), skipping PBKDF2. The key already has full entropy,
  so stretching it would only slow every open.
- Not stored with `requireAuthentication`. On Android that key is invalidated when the user
  enrols a new fingerprint, which would make all data permanently unreadable. The app lock is a
  separate gate instead, and the database connection is closed whenever the app locks, so the
  key is not held in memory while locked.

### D-006 Fail closed on encryption

- If the native build is not SQLCipher (`isSQLCipher()` false), or SQLCipher reports no
  `cipher_version`, the app refuses to open a database rather than write plaintext.
- If a database exists but the stored key cannot decrypt it (key lost after a restore), the app
  never overwrites it silently. It shows an explanation and offers "Delete and start fresh".

### D-007 Screenshots blocked on every screen

NFR-2 says "sensitive screens". Every screen in this app shows amounts or merchants, so capture
is blocked app-wide (`usePreventScreenCapture` in the root layout). On Android this also blanks
the recents thumbnail. On iOS, where screenshots cannot be blocked, the app covers its content
while inactive so the app-switcher snapshot shows nothing.

### D-008 Network guard is enforced in release builds too

The prompt asks for a dev-only interceptor that logs and fails. The guard runs in every build:
in dev it logs and fails; in release it fails silently. It wraps both `fetch` and
`XMLHttpRequest`. Error messages carry the origin only, never the path or query. Dev builds
additionally allow Metro on localhost and private LAN addresses.
Limit: native SDKs that do their own networking (Google Sign-In in Phase 6) bypass JS and are
audited per library instead.

### D-009 Rule packs are served from GitHub Pages under a dedicated org

PRD section 7 says "static CDN or GitHub Releases, signed files". Chosen: GitHub Pages on the free
GitHub organisation `rulepack-cdn`, created only for this app, so the allowlist gets one host,
`rulepack-cdn.github.io`.

- Not GitHub Releases: downloads redirect to a second GitHub-owned host that GitHub has renamed
  before. Installed apps would stop getting updates without any visible error.
- Not a personal account: the hostname is fixed in every shipped build, so it should not depend
  on a personal username that could be renamed. An org can also add maintainers later.
- Not a custom domain: none is available. If one is bought later, it becomes a new host in a new
  release, and the Pages host stays allowed until old builds age out.
- The host does not need to be trusted. Packs are signed and the app holds only the public key,
  so the host can at worst withhold updates, never forge rules. It does see users' IPs, which is
  one reason update checks should be infrequent (decided in Phase 4).

- The name is deliberately neutral. HTTPS hides paths but not the hostname (DNS and TLS SNI), so
  a name like `expense-tracker-rules` would tell any network operator the user has a finance app.

The org was registered on 2026-12-05 and the host is in `src/security/networkPolicy.ts`. The
Pages repo, signing key and pack format are Phase 4.

### D-010 A device screen lock is required

FR-1.3 requires biometrics or PIN on open. The app uses the device's own credential as the PIN
fallback rather than inventing an app PIN. If the phone has no screen lock at all, the app shows
"Set a screen lock first" and does not open. Leaving financial data unprotected on an unlocked
phone was the less private option.

### D-011 Merchant aliases are rows, not a JSON array

PRD lists `aliases[]` on Merchant. A `merchant_aliases` table with a unique `alias` makes
ingestion lookup an indexed equality match.

### D-012 The schema enforces privacy rules, not only the code

- `source_ref_hash` must be exactly 64 lowercase hex characters, so raw SMS or email text cannot
  be written to it even by mistake.
- SMS and email transactions must carry a hash; manual ones must not.
- Enum columns have CHECK constraints (SQLite does not enforce text enums).
- Partial unique indexes: one overall budget, one budget per category, unique top-level category
  names (SQLite treats NULLs as distinct in plain unique indexes).
- Alert log unique on (budget, period, threshold), as the prompt specifies.

### D-013 Android backups off, unused permissions removed

`android:allowBackup="false"`; the encrypted database and Keystore entries are not sent to Google
backup. Removed `READ/WRITE_EXTERNAL_STORAGE` and `SYSTEM_ALERT_WINDOW`, which Expo adds by
default. A minimal permission list matters for the Play SMS-permission review (PRD R2).

### D-014 Delete all data: secrets first

Order: Keychain/Keystore entries, then the database file, then extra steps (Gmail token
revocation joins in Phase 6). Once the key is gone the file is unreadable even if deleting it
fails. Every step runs even if an earlier one failed, and failures are reported by step name.
Any new secret must be registered in `src/security/secureStoreKeys.ts` so the wipe covers it.

### D-015 Raw database errors are never shown or logged

Drizzle's error message includes the SQL's bound parameters (amounts, merchant names). The app
shows only the error type. Keep it that way when a crash reporter is ever considered.

### D-016 Bundle id `in.expensetracker.app` is a placeholder (Open)

Needed for prebuild. **Your call** before registering in Play Console or App Store Connect,
because it cannot be changed after publishing.

### D-017 After "Delete all data" the app returns to the lock screen

A fresh key and empty database are created on the next unlock. Onboarding (Phase 7) will take
over this path.

### D-018 iOS export compliance flag not set (Open)

The app uses SQLCipher (AES-256) to protect the user's own data. I did not set
`ITSAppUsesNonExemptEncryption`, because that is a legal declaration for you to make.

### Known limits carried forward

- One database connection. Drizzle transactions through `sqlite-proxy` issue `BEGIN` on that
  shared connection, so two concurrent transactions could interleave. Phase 4's ingestion
  pipeline must serialise writes through one queue.
- A purchase can arrive by SMS and by email. The unique key is (source, hash), one row per
  source. Phase 4 decides whether a merged transaction keeps both hashes (likely a link table)
  so a re-synced email is recognised as already merged.
