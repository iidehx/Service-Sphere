import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { HeaderBar, Screen } from '@/components/AppPrimitives';
import { useColors } from '@/hooks/useColors';
import { EFFECTIVE_DATE, legalDocuments, type LegalDocumentId } from '@/lib/legal';

const DOCUMENTS = legalDocuments();

export default function LegalScreen() {
  const colors = useColors();
  const router = useRouter();
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const document = DOCUMENTS[(doc as LegalDocumentId) in DOCUMENTS ? (doc as LegalDocumentId) : 'terms'];
  return (
    <Screen>
      <HeaderBar
        title={document.title}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.date, { color: colors.mutedForeground }]}>Effective {EFFECTIVE_DATE}</Text>
        <Text style={[styles.body, { color: colors.foreground }]}>{document.intro}</Text>
        {document.sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.foreground }]}>{section.heading}</Text>
            {section.paragraphs?.map((paragraph) => (
              <Text key={paragraph} style={[styles.body, { color: colors.foreground }]}>{paragraph}</Text>
            ))}
            {section.bullets?.map((bullet) => (
              <View key={bullet} style={styles.bullet}>
                <Text style={[styles.body, { color: colors.mutedForeground }]}>•</Text>
                <Text style={[styles.body, { color: colors.foreground, flex: 1 }]}>{bullet}</Text>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 60, maxWidth: 680, width: '100%', alignSelf: 'center', gap: 12 },
  date: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  section: { gap: 8, marginTop: 8 },
  heading: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 22 },
  bullet: { flexDirection: 'row', gap: 9 },
});
