import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useColors } from '@/hooks/useColors';
import type { LegalDocumentId } from '@/lib/legal';

/**
 * Unticked by default and never pre-selected: acceptance has to be a clear
 * action by the member, with each document one tap away.
 */
export function ConsentCheckbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  const colors = useColors();
  const router = useRouter();
  const link = (doc: LegalDocumentId, label: string) => (
    <Text
      accessibilityRole="link"
      style={[styles.link, { color: colors.primary }]}
      onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc } })}
    >
      {label}
    </Text>
  );
  return (
    <View style={styles.row}>
      <Pressable
        testID="consent-checkbox"
        accessibilityRole="checkbox"
        accessibilityLabel="I am 18 or older and accept the Terms of Service, Privacy Policy and Community Guidelines"
        accessibilityState={{ checked }}
        aria-checked={checked}
        hitSlop={10}
        onPress={() => onChange(!checked)}
      >
        <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={24} color={checked ? colors.primary : colors.mutedForeground} />
      </Pressable>
      <Text style={[styles.text, { color: colors.foreground }]}>
        I am 18 or older and I accept the {link('terms', 'Terms of Service')}, {link('privacy', 'Privacy Policy')} and{' '}
        {link('guidelines', 'Community Guidelines')}.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  text: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 20, flex: 1 },
  link: { fontFamily: 'Inter_600SemiBold', textDecorationLine: 'underline' },
});
