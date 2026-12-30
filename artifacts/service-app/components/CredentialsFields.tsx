import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, Field } from '@/components/AppPrimitives';
import { useColors } from '@/hooks/useColors';
import type { Credentials, LicenseStatus } from '@/lib/trades';

const OPTIONS: ReadonlyArray<{ status: LicenseStatus; title: string; body: string }> = [
  { status: 'licensed', title: 'I hold a license', body: 'Contractor, trade or pesticide applicator' },
  { status: 'unlicensed', title: 'Not a licensed contractor', body: 'I only take work that does not need one' },
];

/** What a provider tells customers about licensing. Self-reported, never "verified". */
export function CredentialsFields({ value, onChange }: { value: Credentials; onChange: (value: Credentials) => void }) {
  const colors = useColors();
  return (
    <Card style={{ gap: 12 }}>
      <Text style={[styles.title, { color: colors.foreground }]}>License and insurance</Text>
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {OPTIONS.map((option) => {
          const active = value.licenseStatus === option.status;
          return (
            <Pressable
              key={option.status}
              testID={`license-${option.status}`}
              accessibilityRole="radio"
              accessibilityLabel={option.title}
              accessibilityState={{ checked: active }}
              aria-checked={active}
              onPress={() => onChange({ ...value, licenseStatus: option.status })}
              style={[
                styles.option,
                { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.background },
              ]}
            >
              <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={19} color={active ? colors.primary : colors.mutedForeground} />
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={[styles.optionTitle, { color: colors.foreground }]}>{option.title}</Text>
                <Text style={[styles.body, { color: colors.mutedForeground }]}>{option.body}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {value.licenseStatus === 'licensed' ? (
        <View style={styles.row}>
          <View style={{ flex: 2 }}>
            <Field
              label="License number"
              icon="ribbon-outline"
              placeholder="e.g. M-12345"
              value={value.licenseNumber ?? ''}
              onChangeText={(licenseNumber) => onChange({ ...value, licenseNumber })}
              maxLength={40}
              autoCapitalize="characters"
              testID="license-number"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="State"
              placeholder="TX"
              value={value.licenseState ?? ''}
              onChangeText={(licenseState) => onChange({ ...value, licenseState: licenseState.toUpperCase() })}
              maxLength={2}
              autoCapitalize="characters"
              testID="license-state"
            />
          </View>
        </View>
      ) : null}
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={[styles.optionTitle, { color: colors.foreground }]}>I carry liability insurance</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>Customers may ask to see your certificate.</Text>
        </View>
        <Switch
          testID="switch-insured"
          accessibilityLabel="I carry liability insurance"
          value={Boolean(value.insured)}
          onValueChange={(insured) => onChange({ ...value, insured })}
          trackColor={{ true: colors.primary, false: colors.muted }}
          thumbColor="#fff"
        />
      </View>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        By saving, you certify this is true and current, and that you hold every license, registration and permit your work
        requires where you do it. Customers see it marked as self-reported.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: 'Inter_700Bold', fontSize: 14.5 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, padding: 12 },
  optionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
