import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppLogo, GhostButton, PrimaryButton, Screen } from '@/components/AppPrimitives';
import { ConsentCheckbox } from '@/components/ConsentCheckbox';
import { useServiceApp } from '@/context/ServiceAppContext';
import { useColors } from '@/hooks/useColors';

/** Shown to members who have not accepted the current Terms version. */
export default function AcceptTermsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { acceptTerms, signOutUser } = useServiceApp();
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 30 }]}>
        <View style={{ alignItems: 'center', gap: 12 }}>
          <AppLogo size={54} />
          <Text accessibilityRole="header" style={[styles.title, { color: colors.foreground }]}>Please review our terms</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            They explain how the marketplace works, what we do and do not check, and how your information is used.
          </Text>
        </View>
        <ConsentCheckbox checked={accepted} onChange={setAccepted} />
        {error ? <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}
        <PrimaryButton
          label="Agree and continue"
          testID="accept-terms"
          disabled={!accepted}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            const problem = await acceptTerms();
            setBusy(false);
            if (problem) setError(problem);
          }}
        />
        <GhostButton label="Not now, sign out" onPress={signOutUser} testID="decline-terms" />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 24, maxWidth: 520, width: '100%', alignSelf: 'center', gap: 20 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 22, textAlign: 'center' },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  error: { fontFamily: 'Inter_500Medium', fontSize: 13 },
});
