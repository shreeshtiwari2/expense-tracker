import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/design/tokens';
import { lock, wipeEverything } from '@/session/session';

export function SettingsScreen() {
  const [busy, setBusy] = useState(false);

  const confirmWipe = () => {
    Alert.alert(
      'Delete all data?',
      'This permanently deletes every transaction, budget, rule, the encryption key and any connected email account from this phone. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            void wipeEverything().then((report) => {
              setBusy(false);
              if (!report.ok) {
                // Step names only: never user data.
                Alert.alert(
                  'Some data could not be deleted',
                  `Failed steps: ${report.failed.map((f) => f.step).join(', ')}. The encryption key was removed first, so remaining files are unreadable. Uninstalling the app removes them.`,
                );
              }
            });
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <Pressable accessibilityRole="button" style={styles.row} onPress={lock}>
        <Text style={styles.rowLabel}>Lock now</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        style={styles.row}
        onPress={confirmWipe}
      >
        <Text style={[styles.rowLabel, { color: colors.critical }]}>
          {busy ? 'Deleting…' : 'Delete all data'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: space.l, gap: space.s },
  row: {
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: space.m,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowLabel: { color: colors.text, fontSize: 15, fontWeight: '500' },
});
