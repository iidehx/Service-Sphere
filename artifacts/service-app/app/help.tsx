import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Card, GhostButton, HeaderBar, Screen } from '@/components/AppPrimitives';
import { useColors } from '@/hooks/useColors';
import { APP_NAME, type LegalDocumentId, OPERATOR } from '@/lib/legal';

const FAQS: { icon: keyof typeof Ionicons.glyphMap; q: string; a: string }[] = [
  {
    icon: 'people-outline',
    q: 'How does the app work?',
    a: 'Customers post a job for free. Local providers send private quotes. The customer compares prices, reviews and licenses, then chooses one. When the work is done, both sides can leave a review.',
  },
  {
    icon: 'clipboard-outline',
    q: 'Posting a job (customers)',
    a: 'Tap "Post a job", pick a category, describe the work, and add your budget, preferred time and photos. Providers can quote right away. You are never committed until you choose a quote.',
  },
  {
    icon: 'hammer-outline',
    q: 'Winning jobs (providers)',
    a: 'Browse open jobs and tap "Send a quote". It is free, with no lead fees and no commission. Only the customer sees your price. You can change or withdraw your quote until they choose it. Plumbing, electrical and pest control jobs need a license number on your profile.',
  },
  {
    icon: 'pricetag-outline',
    q: 'Changing or cancelling',
    a: 'Until a job is marked paid, either side can end the match from the job screen and the job opens up for new quotes. Customers can also cancel a job completely. We tell the other person right away.',
  },
  {
    icon: 'cash-outline',
    q: 'Payments and fees',
    a: `Customers pay providers directly. ${APP_NAME} does not handle the money and takes no cut. Use a payment method you can trace, avoid paying in full up front, and never pay with gift cards, wire transfers or cryptocurrency.`,
  },
  {
    icon: 'star-outline',
    q: 'Reviews',
    a: 'After a job is completed, both sides can rate each other and leave a comment. Only the two people on the job can review it. Honest negative reviews are welcome and are not removed for being negative.',
  },
  {
    icon: 'shield-checkmark-outline',
    q: 'Staying safe',
    a: `${APP_NAME} does not verify licenses, insurance, identity or criminal history. License details are what providers tell us, so check them with your state licensing board. Keep messages in the app. Use Report on any profile or chat if something is wrong, and Block to stop someone from messaging you. In danger? Call 911.`,
  },
  {
    icon: 'notifications-outline',
    q: 'Notifications',
    a: 'We notify you about new quotes, when a quote is chosen, when a job changes, and when you get a review. You can turn quote notifications off in your profile.',
  },
];

const DOCUMENTS: ReadonlyArray<readonly [LegalDocumentId, string]> = [
  ['safety', 'Hiring and working safely'],
  ['guidelines', 'Community Guidelines'],
  ['terms', 'Terms of Service'],
  ['privacy', 'Privacy Policy'],
];

function FaqItem({ icon, q, a }: { icon: keyof typeof Ionicons.glyphMap; q: string; a: string }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ marginBottom: 10, gap: 0 }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={styles.faqHeader}
        testID={`faq-${q.slice(0, 12)}`}
        accessibilityRole="button"
        accessibilityLabel={q}
        accessibilityState={{ expanded: open }}
      >
        <View style={[styles.faqIcon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name={icon} size={15} color={colors.primary} />
        </View>
        <Text style={[styles.faqQ, { color: colors.foreground }]}>{q}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.mutedForeground} />
      </Pressable>
      {open ? <Text style={[styles.faqA, { color: colors.mutedForeground }]}>{a}</Text> : null}
    </Card>
  );
}

export default function HelpScreen() {
  const colors = useColors();
  const router = useRouter();
  return (
    <Screen>
      <HeaderBar title="Help & safety" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, { backgroundColor: colors.primary }]}>
          <Ionicons name="help-buoy-outline" size={26} color="rgba(255,255,255,0.85)" />
          <Text style={styles.heroTitle}>How can we help?</Text>
          <Text style={styles.heroBody}>Answers to the most common questions about jobs, quotes, payments, and safety.</Text>
        </View>
        {FAQS.map((f) => (
          <FaqItem key={f.q} {...f} />
        ))}
        <View style={{ gap: 8, marginBottom: 14, marginTop: 6 }}>
          {DOCUMENTS.map(([doc, label]) => (
            <GhostButton
              key={doc}
              label={label}
              testID={`help-${doc}`}
              onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc } })}
            />
          ))}
        </View>
        <Card style={{ gap: 6, alignItems: 'center' }}>
          <Text style={[styles.contactTitle, { color: colors.foreground }]}>Contact us</Text>
          {OPERATOR.contactEmail ? (
            <Text
              accessibilityRole="link"
              onPress={() => void Linking.openURL(`mailto:${OPERATOR.contactEmail}`)}
              style={[styles.contactTitle, { color: colors.primary, textDecorationLine: 'underline' }]}
            >
              {OPERATOR.contactEmail}
            </Text>
          ) : (
            <Text style={[styles.contactBody, { color: colors.mutedForeground }]}>Contact email not set yet.</Text>
          )}
          <Text style={[styles.contactBody, { color: colors.mutedForeground }]}>
            To report a person or message, use Report on their profile or in the conversation.
          </Text>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 18, paddingBottom: 60, maxWidth: 640, width: '100%', alignSelf: 'center' },
  hero: { borderRadius: 14, padding: 20, gap: 6, marginBottom: 16 },
  heroTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: '#fff' },
  heroBody: { fontFamily: 'Inter_400Regular', fontSize: 12.5, color: 'rgba(255,255,255,0.75)', lineHeight: 18 },
  faqHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  faqIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  faqQ: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, flex: 1 },
  faqA: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 20, marginTop: 10 },
  contactTitle: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  contactBody: { fontFamily: 'Inter_400Regular', fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
});
