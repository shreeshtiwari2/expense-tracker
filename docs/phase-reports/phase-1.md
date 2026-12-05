# Phase 1 report: Foundation

## Built

| Area                                                           | Where                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Expo SDK 58 dev-client project, Expo Router, TypeScript strict | `app/`, `tsconfig.json`, `app.json`                                       |
| ESLint (no `any`), Prettier, Jest                              | `eslint.config.js`, `.prettierrc.json`, `package.json`                    |
| Schema for the 7 PRD tables + merchant aliases                 | `src/db/schema.ts`                                                        |
| Migrations (drizzle-kit generated, bundled, transactional)     | `src/db/migrations/`, `src/db/migrate.ts`                                 |
| SQLCipher database via op-sqlite, fails closed                 | `src/db/client.ts`, `package.json` → `"op-sqlite": { "sqlcipher": true }` |
| Database key generation and storage                            | `src/security/dbKey.ts`, `src/security/secureStoreKeys.ts`                |
| App lock: on open, after 1 min in background                   | `src/security/appLock.ts`, `src/security/localAuth.ts`, `src/session/`    |
| Delete all data                                                | `src/security/wipe.ts`, `src/features/settings/SettingsScreen.tsx`        |
| Network allowlist guard (fetch + XHR, every build)             | `src/security/networkPolicy.ts`, `src/security/networkGuard.ts`           |
| Screenshot blocking, iOS app-switcher cover                    | `app/_layout.tsx`                                                         |

Screens are deliberately plain. The design system arrives in Phase 2.

## Verified here

- `npm run verify`: typecheck 0 errors, lint 0 warnings, Prettier clean, Jest 43/43.
- The real migration runs on SQLite (Node's built-in) and every constraint in DECISIONS.md D-012
  is exercised by a test.
- `expo prebuild` succeeds for Android and iOS. Android manifest has `allowBackup="false"`, only
  INTERNET, USE_BIOMETRIC, USE_FINGERPRINT and VIBRATE permissions. iOS Info.plist has the Face ID
  usage string.

## Not verified here (needs a real device)

No Android SDK, emulator or Xcode in this environment, so nothing native was compiled or run.
SQLCipher itself is not exercised by the tests: Node's SQLite is plain SQLite.

## What you must run

Setup, once:

```bash
npm ci
```

```bash
npx expo run:android
```

In the Gradle output, confirm the line `[OP-SQLITE] using sqlcipher.` appears.

1. **Opens behind biometrics.** Launch the app. The system biometric prompt appears at once.
   Cancel it: you stay on the lock screen. Tap Unlock and authenticate: Home shows
   "Encrypted database is open", a SQLCipher version, and "10 tables".
2. **Relock timing.** Unlock, press Home, return within 30 s: still unlocked. Leave it in the
   background for more than 60 s: you return to the lock screen.
3. **Screenshots.** Try a screenshot on any screen: Android blocks it. The recents thumbnail is blank.
4. **DB file is unreadable without the key.** With the debug build installed and unlocked once:

   ```bash
   adb exec-out run-as in.expensetracker.app cat databases/expense-tracker.db > et.db
   ```

   ```bash
   head -c 16 et.db | xxd
   ```

   ```bash
   sqlite3 et.db ".tables"
   ```

   Pass: the first 16 bytes are NOT `SQLite format 3`, and sqlite3 reports
   `file is not a database`.

5. **Wipe works.** Settings → Delete all data → confirm. You land on the lock screen. Then:

   ```bash
   adb shell run-as in.expensetracker.app ls databases
   ```

   Pass: `expense-tracker.db` is gone (it reappears, new and empty, only after the next unlock;
   repeat step 4 on the new file to confirm it is also encrypted).

6. **No screen lock.** On an emulator with no screen lock set, the app shows
   "Set a screen lock first" and does not open.
7. **Network guard.** In the dev build, run this in the JS debugger console:
   `fetch('https://example.com')`. It rejects with "Blocked network request", and Metro logs
   `[network-guard]`.
8. **iOS.** `npx expo run:ios` on a simulator with Face ID enrolled (Features → Face ID →
   Enrolled), repeat steps 1, 2 and 5. In the app switcher the app shows a blank screen.

## Definition-of-done items not yet applicable

- 320 dp width and 200 % font scale checks, WCAG AA contrast, chart alternatives: start in
  Phase 2 with the real components. The Phase 1 screens are placeholders.

## Open decisions for you

- D-009 rule-pack host
- D-016 bundle id
- D-018 iOS export compliance declaration
