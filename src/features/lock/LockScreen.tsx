import { useEffect } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, space } from '@/design/tokens';
import { unlock, wipeEverything } from '@/session/session';
import { useSession } from '@/session/sessionStore';

function Button({
  label,
  onPress,
  tone = 'accent',
}: {
  label: string;
  onPress: () => void;
  tone?: 'accent' | 'critical';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: tone === 'accent' ? colors.accent : colors.surface,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text
        style={[styles.buttonLabel, { color: tone === 'accent' ? colors.bg : colors.critical }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function LockScreen() {
  const status = useSession((s) => s.status);
  const errorMessage = useSession((s) => s.errorMessage);

  // Prompt straight away on open; the button is there for retry after cancel.
  useEffect(() => {
    if (useSession.getState().status === 'locked') void unlock();
  }, []);

  let title = 'Expense Tracker is locked';
  let body = 'Your data is encrypted on this phone. Unlock with biometrics or your device PIN.';
  let actions = <Button label="Unlock" onPress={() => void unlock()} />;

  if (status === 'unlocking') {
    actions = <ActivityIndicator color={colors.accent} accessibilityLabel="Unlocking" />;
  } else if (status === 'needs_device_security') {
    title = 'Set a screen lock first';
    body =
      'Expense Tracker protects your financial data with your phone’s screen lock. Add a PIN, pattern, password or biometric in Settings, then come back.';
    actions = (
      <>
        <Button label="Open Settings" onPress={() => void Linking.openSettings()} />
        <Button label="I’ve set it, try again" onPress={() => void unlock()} />
      </>
    );
  } else if (status === 'undecryptable') {
    title = 'Your data can’t be unlocked';
    body =
      'The encryption key for this phone’s data is missing, usually after a device restore or security reset. The old data cannot be recovered. You can delete it and start fresh.';
    actions = (
      <Button
        label="Delete and start fresh"
        tone="critical"
        onPress={() => void wipeEverything()}
      />
    );
  } else if (status === 'error') {
    title = 'Something went wrong';
    body = errorMessage ?? 'The database could not be opened.';
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      <View style={styles.actions}>{actions}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.l },
  content: { flex: 1, justifyContent: 'center', gap: space.m },
  title: { color: colors.text, fontSize: 22, fontWeight: '600' },
  body: { color: colors.textSecondary, fontSize: 15, lineHeight: 22 },
  actions: { gap: space.s, paddingBottom: space.xl },
  button: {
    minHeight: 52,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.m,
  },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
});
