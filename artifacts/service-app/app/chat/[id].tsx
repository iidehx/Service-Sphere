import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, EmptyState, HeaderBar, Screen } from '@/components/AppPrimitives';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { QuoteSheet } from '@/components/QuoteSheet';
import {
  ChatMessage,
  formatClock,
  formatUsd,
  useChatMessages,
  useServiceApp,
} from '@/context/ServiceAppContext';
import { useColors } from '@/hooks/useColors';

function MessageBubble({ message, mine }: { message: ChatMessage; mine: boolean }) {
  const colors = useColors();
  if (message.kind === 'system') {
    return (
      <View style={styles.systemWrap}>
        <Text style={[styles.systemText, { color: colors.mutedForeground, backgroundColor: colors.secondary }]}>
          {message.text}
        </Text>
      </View>
    );
  }
  if (message.kind === 'quote') {
    return (
      <View style={[styles.bubbleRow, mine ? styles.rowMine : styles.rowTheirs]}>
        <View style={[styles.quoteBubble, { backgroundColor: colors.card, borderColor: colors.accent }]}>
          <View style={styles.quoteHeader}>
            <Ionicons name="pricetag" size={13} color={colors.accent} />
            <Text style={[styles.quoteLabel, { color: colors.warning }]}>Quote</Text>
          </View>
          <Text style={[styles.quoteText, { color: colors.foreground }]}>{message.text}</Text>
          <Text style={[styles.time, { color: colors.mutedForeground }]}>{formatClock(message.createdAtMs)}</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.bubbleRow, mine ? styles.rowMine : styles.rowTheirs]}>
      <View
        style={[
          styles.bubble,
          mine
            ? { backgroundColor: colors.primary, borderBottomRightRadius: 4 }
            : { backgroundColor: colors.card, borderBottomLeftRadius: 4 },
        ]}
      >
        <Text style={[styles.bubbleText, { color: mine ? '#fff' : colors.foreground }]}>{message.text}</Text>
        <Text style={[styles.time, { color: mine ? 'rgba(255,255,255,0.65)' : colors.mutedForeground }]}>
          {formatClock(message.createdAtMs)}
        </Text>
      </View>
    </View>
  );
}

export default function ChatScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, chats, jobs, sendMessage, markChatRead, proposeQuote, acceptQuote } = useServiceApp();
  const { messages, loading } = useChatMessages(id);

  const chat = useMemo(() => chats.find((c) => c.id === id), [chats, id]);
  const job = useMemo(() => (chat ? jobs.find((j) => j.id === chat.jobId) : undefined), [jobs, chat]);

  const [draft, setDraft] = useState('');
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [confirmAccept, setConfirmAccept] = useState(false);
  const [error, setError] = useState('');

  const lastMessageAt = messages.length ? messages[messages.length - 1].createdAtMs : 0;
  useEffect(() => {
    if (chat && user) markChatRead(chat.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat?.id, lastMessageAt]);

  if (!user) return null;
  if (!chat) {
    return (
      <Screen>
        <HeaderBar title="Conversation" onBack={() => router.back()} />
        <EmptyState icon="chatbubbles-outline" title="Conversation not found" body="It may not have synced yet." />
      </Screen>
    );
  }

  const otherId = chat.participants.find((p) => p !== user.id) ?? '';
  const otherName = chat.participantNames[otherId] ?? 'User';
  const isParticipant = chat.participants.includes(user.id);
  const blockedByMe = user.blockedUserIds.includes(otherId);
  const canQuote = Boolean(job && isParticipant && job.status === 'negotiating');
  const myAccepted = job ? (job.employerId === user.id ? job.employerQuoteAccepted : job.employeeQuoteAccepted) : false;

  const send = async () => {
    const text = draft;
    if (!text.trim()) return;
    setDraft('');
    setError('');
    const problem = await sendMessage(chat.id, text);
    if (problem) {
      // Give the text back so nothing the member wrote is lost.
      setDraft(text);
      setError(problem);
    }
  };

  const reversed = [...messages].reverse();

  return (
    <Screen>
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.headerBack} testID="chat-back" accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={24} color={colors.primary} />
        </Pressable>
        <Pressable
          style={styles.headerUser}
          testID="chat-user"
          accessibilityRole="button"
          accessibilityLabel={`View ${otherName}'s profile`}
          onPress={() => otherId && router.push({ pathname: '/user/[id]', params: { id: otherId } })}
        >
          <Avatar name={otherName} size={38} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text numberOfLines={1} style={[styles.headerName, { color: colors.foreground }]}>
              {otherName}
            </Text>
            <Text numberOfLines={1} style={[styles.headerJob, { color: colors.mutedForeground }]}>
              {chat.jobId ? chat.jobTitle : 'Direct message'}
            </Text>
          </View>
        </Pressable>
        {chat.jobId && job ? (
          <Pressable
            hitSlop={10}
            testID="chat-job"
            accessibilityRole="button"
            accessibilityLabel="Open the job"
            onPress={() => router.push({ pathname: '/job/[id]', params: { id: job.id } })}
            style={[styles.jobButton, { backgroundColor: colors.primarySoft }]}
          >
            <Ionicons name="briefcase-outline" size={17} color={colors.primary} />
          </Pressable>
        ) : null}
        <Pressable
          hitSlop={10}
          testID="chat-report"
          accessibilityRole="button"
          accessibilityLabel={`Report ${otherName}`}
          onPress={() => router.push({ pathname: '/report-user', params: { userId: otherId, jobId: job?.id ?? '' } })}
          style={[styles.jobButton, { backgroundColor: colors.background }]}
        >
          <Ionicons name="flag-outline" size={16} color={colors.mutedForeground} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <FlatList
          inverted
          data={reversed}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <MessageBubble message={item} mine={item.senderId === user.id} />}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 14 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? undefined : (
              <View style={{ transform: [{ scaleY: -1 }] }}>
                <EmptyState icon="chatbubble-ellipses-outline" title="Say hello" body="Introduce yourself and clarify the job details." />
              </View>
            )
          }
        />

        {job && job.proposedPrice && job.status === 'negotiating' && isParticipant ? (
          <View style={[styles.quoteBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.quoteBannerTitle, { color: colors.foreground }]}>Quote on the table: {formatUsd(job.proposedPrice)}</Text>
              <Text style={[styles.quoteBannerBody, { color: colors.mutedForeground }]} numberOfLines={1}>
                {myAccepted ? `Waiting for ${otherName} to confirm` : 'Review the breakdown and confirm to book'}
              </Text>
            </View>
            {!myAccepted ? (
              <Pressable
                testID="banner-accept"
                onPress={() => setConfirmAccept(true)}
                style={({ pressed }) => [styles.bannerButton, { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}
              >
                <Text style={styles.bannerButtonText}>Accept</Text>
              </Pressable>
            ) : (
              <Ionicons name="hourglass-outline" size={18} color={colors.warning} />
            )}
          </View>
        ) : null}

        {error ? <Text style={[styles.errorText, { color: colors.destructive }]}>{error}</Text> : null}

        {blockedByMe ? (
          <View style={[styles.disabledBar, { backgroundColor: colors.secondary, paddingBottom: insets.bottom + 12 }]}>
            <Ionicons name="remove-circle-outline" size={16} color={colors.mutedForeground} />
            <Text style={[styles.disabledText, { color: colors.mutedForeground }]}>
              You blocked this person. Unblock them from your profile to message.
            </Text>
          </View>
        ) : (
          <View style={[styles.inputBar, { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: insets.bottom + 10 }]}>
            {canQuote ? (
              <Pressable
                testID="open-quote-composer"
                accessibilityRole="button"
                accessibilityLabel="Send a quote"
                onPress={() => setQuoteOpen(true)}
                hitSlop={6}
                style={[styles.quoteButton, { backgroundColor: colors.accentSoft }]}
              >
                <Ionicons name="pricetag-outline" size={19} color={colors.accent} />
              </Pressable>
            ) : null}
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Write a message…"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.background, color: colors.foreground }]}
              multiline
              testID="chat-input"
              accessibilityLabel="Message"
              maxLength={2000}
            />
            <Pressable
              testID="chat-send"
              accessibilityRole="button"
              accessibilityLabel="Send message"
              onPress={send}
              disabled={!draft.trim()}
              style={({ pressed }) => [
                styles.sendButton,
                { backgroundColor: draft.trim() ? colors.primary : colors.muted, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <Ionicons name="arrow-up" size={19} color="#fff" />
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>

      <QuoteSheet
        visible={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        onSubmit={(breakdown) => (job ? proposeQuote(job.id, breakdown) : Promise.resolve('This job is no longer available.'))}
      />

      <ConfirmDialog
        visible={confirmAccept}
        title="Accept this quote?"
        body={
          job && job.proposedPrice
            ? `You're agreeing to "${job.title}" for ${formatUsd(job.proposedPrice)}, paid directly between you. When both sides accept, the job is confirmed.`
            : ''
        }
        confirmLabel="Accept quote"
        onConfirm={async () => {
          setConfirmAccept(false);
          if (job) {
            const err = await acceptQuote(job.id);
            if (err) setError(err);
          }
        }}
        onCancel={() => setConfirmAccept(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 12, borderBottomWidth: 1, gap: 8 },
  headerBack: { width: 32, alignItems: 'flex-start' },
  headerUser: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerName: { fontFamily: 'Inter_700Bold', fontSize: 14.5 },
  headerJob: { fontFamily: 'Inter_400Regular', fontSize: 11.5 },
  jobButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  bubbleRow: { marginVertical: 4, flexDirection: 'row' },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9, gap: 3 },
  bubbleText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
  time: { fontFamily: 'Inter_400Regular', fontSize: 10, alignSelf: 'flex-end' },
  systemWrap: { alignItems: 'center', marginVertical: 8 },
  systemText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    textAlign: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    overflow: 'hidden',
    maxWidth: '88%',
  },
  quoteBubble: { maxWidth: '80%', borderRadius: 12, borderWidth: 1.2, padding: 12, gap: 4 },
  quoteHeader: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  quoteLabel: { fontFamily: 'Inter_700Bold', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 },
  quoteText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  quoteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  quoteBannerTitle: { fontFamily: 'Inter_700Bold', fontSize: 13.5 },
  quoteBannerBody: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  bannerButton: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 9 },
  bannerButtonText: { color: '#fff', fontFamily: 'Inter_700Bold', fontSize: 13 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 9, paddingHorizontal: 12, paddingTop: 10, borderTopWidth: 1 },
  quoteButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 10,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    maxHeight: 110,
  },
  sendButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  disabledBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingTop: 13, paddingHorizontal: 16 },
  disabledText: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  errorText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, paddingHorizontal: 16, paddingBottom: 6 },
});
