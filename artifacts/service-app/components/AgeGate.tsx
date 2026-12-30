import React, { useCallback, useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AgeRange from 'expo-age-range';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppLogo, GhostButton, PrimaryButton, Screen } from '@/components/AppPrimitives';
import { useServiceApp } from '@/context/ServiceAppContext';
import { useColors } from '@/hooks/useColors';
import { canReuseAgeSignal, requestAgeSignal, type AgeSignal } from '@/lib/ageSignal';
import { APP_NAME } from '@/lib/legal';

const STORAGE_KEY = '@service-app-age-signal';

/**
 * Asks Apple or Google for the user's age range when the app opens and keeps
 * the app closed to minors. The answer stays on this device.
 */
export function AgeGate({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, signOutUser } = useServiceApp();
  const [signal, setSignal] = useState<AgeSignal>('unknown');
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    const answer = await requestAgeSignal(Platform.OS, AgeRange);
    setSignal(answer);
    if (answer === 'adult' || answer === 'unknown') {
      await AsyncStorage.setItem(STORAGE_KEY, `${answer}:${Date.now()}`).catch(() => undefined);
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    AsyncStorage.getItem(STORAGE_KEY)
      .catch(() => null)
      .then((saved) => (canReuseAgeSignal(saved, Date.now()) ? undefined : check()));
  }, [check]);

  if (signal !== 'minor' && signal !== 'verify') return <>{children}</>;

  const account = Platform.OS === 'ios' ? 'Apple Account' : 'Google Play account';
  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 64, paddingBottom: insets.bottom + 30 }]}>
        <View style={{ alignItems: 'center', gap: 12 }}>
          <AppLogo size={54} />
          <Text accessibilityRole="header" style={[styles.title, { color: colors.foreground }]}>
            {signal === 'minor' ? `${APP_NAME} is for adults` : 'Confirm your age first'}
          </Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            {signal === 'minor'
              ? `Your ${account} says you are under 18, so you cannot use this app. If that is wrong, correct your age in your ${account} and check again.`
              : 'The law where you live requires Google Play to confirm your age before you can use this app. Open the Play Store, finish the age check, then come back.'}
          </Text>
        </View>
        <PrimaryButton
          label="Check again"
          testID="age-check-again"
          loading={checking}
          onPress={async () => {
            setChecking(true);
            await check();
            setChecking(false);
          }}
        />
        {user ? <GhostButton label="Sign out" onPress={signOutUser} testID="age-sign-out" /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 24, maxWidth: 520, width: '100%', alignSelf: 'center', gap: 20 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 22, textAlign: 'center' },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21, textAlign: 'center' },
});
