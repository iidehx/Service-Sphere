import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Field, PrimaryButton } from '@/components/AppPrimitives';
import { formatUsd, MAX_OFFER_NOTE_LENGTH, QuoteBreakdown, quoteTotal } from '@/context/ServiceAppContext';
import { useColors } from '@/hooks/useColors';
import { APP_NAME } from '@/lib/legal';

const asText = (value: number | undefined) => (value ? String(value) : '');

export function QuoteSheet({
  visible,
  onClose,
  onSubmit,
  initial,
  initialNote,
  withNote = false,
}: {
  visible: boolean;
  onClose: () => void;
  /** Resolves to an error message, or null when the quote was sent. */
  onSubmit: (breakdown: QuoteBreakdown, note: string) => Promise<string | null>;
  initial?: QuoteBreakdown;
  initialNote?: string;
  withNote?: boolean;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [labor, setLabor] = useState('');
  const [materials, setMaterials] = useState('');
  const [hours, setHours] = useState('');
  const [extra, setExtra] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLabor(asText(initial?.labor));
    setMaterials(asText(initial?.materials));
    setHours(asText(initial?.expectedHours));
    setExtra(asText(initial?.extraFees));
    setNote(initialNote ?? '');
    setError('');
    // Only reset when the sheet opens, not while the provider is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const breakdown: QuoteBreakdown = {
    labor: Number(labor || 0),
    materials: Number(materials || 0),
    expectedHours: Number(hours || 0),
    extraFees: Number(extra || 0),
  };
  const total = quoteTotal(breakdown);

  const submit = async () => {
    if (!labor || Number.isNaN(breakdown.labor) || breakdown.labor <= 0) return setError('Enter the labor cost.');
    if (Object.values(breakdown).some((n) => Number.isNaN(n) || n < 0)) return setError('Amounts must be zero or more.');
    setBusy(true);
    setError('');
    const problem = await onSubmit(breakdown, note);
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView
          style={[styles.sheet, { backgroundColor: colors.card }]}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 12 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.foreground }]}>
              {initial ? 'Update your quote' : 'Send a quote'}
            </Text>
            <Pressable onPress={onClose} hitSlop={10} testID="close-quote" accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <Field label="Labor (USD)" icon="hammer-outline" placeholder="e.g. 120" keyboardType="numeric" value={labor} onChangeText={setLabor} testID="quote-labor" />
          <Field label="Materials (USD)" icon="cube-outline" placeholder="e.g. 15" keyboardType="numeric" value={materials} onChangeText={setMaterials} testID="quote-materials" />
          <Field label="Expected hours" icon="time-outline" placeholder="e.g. 2" keyboardType="numeric" value={hours} onChangeText={setHours} testID="quote-hours" />
          <Field label="Extra fees (USD)" icon="add-circle-outline" placeholder="e.g. disposal, travel" keyboardType="numeric" value={extra} onChangeText={setExtra} testID="quote-extra" />
          {withNote ? (
            <Field
              label="Note to the customer (optional)"
              icon="document-text-outline"
              placeholder="What is included, when you can start, relevant experience…"
              value={note}
              onChangeText={setNote}
              maxLength={MAX_OFFER_NOTE_LENGTH}
              multiline
              testID="quote-note"
            />
          ) : null}
          <View style={[styles.total, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.totalLabel, { color: colors.primary }]}>Total quote</Text>
            <Text testID="quote-total" style={[styles.totalValue, { color: colors.primary }]}>{formatUsd(Number.isFinite(total) ? total : 0)}</Text>
          </View>
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            The customer pays you this amount directly. {APP_NAME} takes no cut. Include everything you expect to charge.
          </Text>
          {error ? <Text accessibilityLiveRegion="polite" style={[styles.error, { color: colors.destructive }]}>{error}</Text> : null}
          <PrimaryButton label={initial ? 'Update quote' : 'Send quote'} icon="paper-plane-outline" onPress={submit} loading={busy} testID="send-quote" />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheet: { flexGrow: 0, maxHeight: '92%', width: '100%', maxWidth: 640, alignSelf: 'center', borderTopLeftRadius: 18, borderTopRightRadius: 18 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: 'Inter_700Bold', fontSize: 17 },
  total: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10, padding: 13 },
  totalLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  totalValue: { fontFamily: 'Inter_700Bold', fontSize: 17 },
  note: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  error: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
});
