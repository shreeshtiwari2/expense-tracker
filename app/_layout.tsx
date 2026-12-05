import { Stack } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { colors } from '@/design/tokens';
import { installNetworkGuard } from '@/security/networkGuard';
import { useSession } from '@/session/sessionStore';
import { useAutoLock } from '@/session/useAutoLock';

// Before any other module gets a chance to make a request.
installNetworkGuard({ dev: __DEV__ });

export default function RootLayout() {
  // NFR-2: block screenshots and screen recording app-wide (also blanks the Android
  // recents thumbnail). See DECISIONS.md D-007.
  usePreventScreenCapture();
  const foreground = useAutoLock();
  const unlocked = useSession((s) => s.status === 'ready');

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Protected guard={unlocked}>
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!unlocked}>
          <Stack.Screen name="lock" options={{ headerShown: false, animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
      {/* iOS takes the app-switcher snapshot while inactive; cover the content. */}
      {!foreground && <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} />}
    </SafeAreaProvider>
  );
}
