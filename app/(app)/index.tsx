import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, space } from '@/design/tokens';
import { useSession } from '@/session/sessionStore';

/** Phase 1 placeholder. Replaced by the approved Home screen in Phase 3. */
export default function Home() {
  const database = useSession((s) => s.database);
  const [tables, setTables] = useState<number | null>(null);

  useEffect(() => {
    if (!database) return;
    void database.executor
      .query("SELECT count(*) FROM sqlite_master WHERE type = 'table'", [])
      .then((rows) => setTables(Number(rows[0]?.[0] ?? 0)));
  }, [database]);

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Encrypted database is open</Text>
      <Text style={styles.meta}>SQLCipher {database?.cipherVersion ?? '…'}</Text>
      <Text style={styles.meta}>{tables === null ? '…' : `${tables} tables`}</Text>
      <Link href="/settings" style={styles.link}>
        Settings
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: space.l, gap: space.s },
  title: { color: colors.text, fontSize: 20, fontWeight: '600' },
  meta: { color: colors.textSecondary, fontSize: 13 },
  link: { color: colors.accent, fontSize: 15, paddingVertical: space.m },
});
