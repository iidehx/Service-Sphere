import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Avatar, Card, GhostButton, PrimaryButton, Stars } from '@/components/AppPrimitives';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatUsd, Job, JobOffer, PublicProfile, timeAgo, useJobOffers, useServiceApp } from '@/context/ServiceAppContext';
import { useColors } from '@/hooks/useColors';
import { APP_NAME } from '@/lib/legal';
import { credentialsLabel, hireWarning } from '@/lib/trades';

function OfferCard({ job, offer, onChoose }: { job: Job; offer: JobOffer; onChoose: (profile: PublicProfile | null) => void }) {
  const colors = useColors();
  const router = useRouter();
  const { getUserProfile, startDirectChat } = useServiceApp();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getUserProfile(offer.providerId).then((result) => live && setProfile(result));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer.providerId]);

  const message = async () => {
    const result = await startDirectChat(offer.providerId);
    if (result.chatId) router.push({ pathname: '/chat/[id]', params: { id: result.chatId } });
    else setError(result.error ?? 'Could not open a conversation.');
  };
  const { labor, materials, expectedHours, extraFees } = offer.breakdown;
  const parts = [
    `${formatUsd(labor)} labor`,
    ...(materials ? [`${formatUsd(materials)} materials`] : []),
    ...(extraFees ? [`${formatUsd(extraFees)} extra fees`] : []),
    ...(expectedHours ? [`about ${expectedHours} h`] : []),
  ];

  return (
    <Card style={{ gap: 10, marginTop: 10 }}>
      <Pressable
        testID={`offer-profile-${offer.providerId}`}
        accessibilityRole="button"
        accessibilityLabel={`View ${offer.providerName}'s profile`}
        onPress={() => router.push({ pathname: '/user/[id]', params: { id: offer.providerId } })}
        style={styles.top}
      >
        <Avatar name={offer.providerName} uri={profile?.avatarUrl || undefined} size={42} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.name, { color: colors.foreground }]}>{offer.providerName}</Text>
          {profile && profile.ratingCount > 0 ? (
            <View style={styles.rating}>
              <Stars value={profile.ratingAvg} size={12} />
              <Text style={[styles.small, { color: colors.mutedForeground }]}>{profile.ratingAvg.toFixed(1)} · {profile.ratingCount} {profile.ratingCount === 1 ? 'review' : 'reviews'}</Text>
            </View>
          ) : (
            <Text style={[styles.small, { color: colors.mutedForeground }]}>New here, no reviews yet</Text>
          )}
        </View>
        <Text style={[styles.price, { color: colors.foreground }]}>{formatUsd(offer.price)}</Text>
      </Pressable>
      {profile ? (
        <Text style={[styles.small, { color: colors.mutedForeground }]}>
          {credentialsLabel(profile)}{profile.insured ? ' · Says they are insured' : ''}
        </Text>
      ) : null}
      <Text style={[styles.small, { color: colors.mutedForeground }]}>{parts.join(' + ').replace(' + about', ' · about')} · {timeAgo(offer.updatedAtMs)}</Text>
      {offer.note ? <Text style={[styles.note, { color: colors.foreground }]}>{offer.note}</Text> : null}
      {error ? <Text style={[styles.small, { color: colors.destructive }]}>{error}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <GhostButton label="Message" icon="chatbubble-ellipses-outline" onPress={message} testID={`offer-message-${offer.providerId}`} style={{ flex: 1 }} />
        <PrimaryButton label="Choose" icon="checkmark" onPress={() => onChoose(profile)} testID={`offer-choose-${offer.providerId}`} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

/** The customer's side of an open job: compare quotes and pick one. */
export function OfferList({ job }: { job: Job }) {
  const colors = useColors();
  const router = useRouter();
  const { hireProvider, user } = useServiceApp();
  const { offers, loading } = useJobOffers(job.id, job.employerId === user?.id && job.status === 'open');
  const [choice, setChoice] = useState<{ offer: JobOffer; profile: PublicProfile | null } | null>(null);
  const [error, setError] = useState('');
  const visible = offers.filter((offer) => !user?.blockedUserIds.includes(offer.providerId));
  const warning = choice ? hireWarning(job.category, choice.offer.price, choice.profile ?? {}) : null;

  const hire = async (offer: JobOffer) => {
    setChoice(null);
    setError('');
    const result = await hireProvider(job.id, offer);
    if (result.error) setError(result.error);
    else if (result.chatId) router.push({ pathname: '/chat/[id]', params: { id: result.chatId } });
  };

  return (
    <View style={{ marginTop: 16 }}>
      <Text accessibilityRole="header" testID="offers-heading" style={[styles.heading, { color: colors.foreground }]}>
        {visible.length > 0 ? `${visible.length} ${visible.length === 1 ? 'quote' : 'quotes'} to compare` : 'Quotes'}
      </Text>
      {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 14 }} /> : null}
      {!loading && visible.length === 0 ? (
        <Card style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="hourglass-outline" size={18} color={colors.warning} />
          <Text style={[styles.small, { color: colors.mutedForeground, flex: 1 }]}>
            Providers can see your job. Quotes will appear here, and you choose which one to accept.
          </Text>
        </Card>
      ) : null}
      {visible.map((offer) => (
        <OfferCard key={offer.id} job={job} offer={offer} onChoose={(profile) => setChoice({ offer, profile })} />
      ))}
      {error ? <Text accessibilityLiveRegion="polite" style={[styles.small, { color: colors.destructive, marginTop: 10 }]}>{error}</Text> : null}
      <ConfirmDialog
        visible={choice !== null}
        title={choice ? `Hire ${choice.offer.providerName} for ${formatUsd(choice.offer.price)}?` : ''}
        body={[
          warning,
          `You are hiring an independent business directly and will pay them yourself. ${APP_NAME} has not checked their license, insurance or background. Confirm anything that matters to you before work starts.`,
        ].filter(Boolean).join('\n\n')}
        confirmLabel="Hire"
        onConfirm={() => choice && hire(choice.offer)}
        onCancel={() => setChoice(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { fontFamily: 'Inter_700Bold', fontSize: 17 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  name: { fontFamily: 'Inter_700Bold', fontSize: 14.5 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  small: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  price: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  note: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 20 },
});
