import '../global.css';

import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { SQLiteProvider } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import 'react-native-reanimated';

import i18n from '@shared/i18n';
import { isAppLanguage } from '@shared/i18n/languages';
import { AppSplashScreen, ToastProvider } from '@shared/ui';
import { migrateDbIfNeeded } from '@core/db/migrations';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export default function RootLayout() {
  const [fontsLoaded, fontsError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  const [dbReady, setDbReady] = useState(false);

  // Must keep a stable identity: SQLiteProvider re-runs (and tears down) its
  // init effect whenever the onInit reference changes.
  const handleDatabaseInit = useCallback(async (db: SQLiteDatabase) => {
    await migrateDbIfNeeded(db);
    const settings = await db.getFirstAsync<{ appLanguage: string }>(
      'SELECT app_language AS appLanguage FROM global_settings WHERE id = 1',
    );
    if (isAppLanguage(settings?.appLanguage)) {
      await i18n.changeLanguage(settings.appLanguage);
    }
    setDbReady(true);
  }, []);

  // A font loading error must not strand the app behind the splash screen.
  const isReady = (fontsLoaded || fontsError != null) && dbReady;

  return (
    <View style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SQLiteProvider databaseName="platecost.db" onInit={handleDatabaseInit}>
          <ThemeProvider value={DefaultTheme}>
            <ToastProvider>
              <Stack screenOptions={{ headerShown: false }} />
            </ToastProvider>
          </ThemeProvider>
        </SQLiteProvider>
      </SafeAreaProvider>
      {/* Expo Go cannot render the native splash screen, so show a matching
          in-app one until fonts and the database are ready. */}
      <AppSplashScreen visible={!isReady} />
    </View>
  );
}
