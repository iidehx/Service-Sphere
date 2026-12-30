import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBadge } from '@/components/AppPrimitives';
import { CATEGORY_ICONS, categoryLabel, formatScheduledAt, formatUsd, Job, timeAgo, useServiceApp } from '@/context/ServiceAppContext';
import { useColors } from '@/hooks/useColors';

export function JobCard({ job, showSave = true }: { job: Job; showSave?: boolean }) {
  const colors = useColors();
  const router = useRouter();
  const { user, toggleSaved, myOffers } = useServiceApp();
  const isMine = job.employerId === user?.id;
  const myOffer = job.status === 'open' ? myOffers[job.id] : undefined;
  const offerCount = isMine && job.status === 'open' ? job.offerCount ?? 0 : 0;
  const saved = user?.savedJobIds.includes(job.id) ?? false;
  const canSave = showSave && user?.role === 'provider' && job.employerId !== user?.id;
  const price = job.agreedPrice ?? job.proposedPrice ?? job.priceOffer;
  const priceLabel = job.agreedPrice ? 'agreed' : job.proposedPrice ? 'quoted' : 'budget';

  return (
    <Pressable
      testID={`job-card-${job.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${job.title}, ${formatUsd(price)}`}
      onPress={() => router.push({ pathname: '/job/[id]', params: { id: job.id } })}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.categoryIcon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name={CATEGORY_ICONS[job.category] ?? 'ellipsis-horizontal-circle'} size={17} color={colors.primary} />
        </View>
        <View style={styles.titleWrap}>
          <Text numberOfLines={1} style={[styles.title, { color: colors.foreground }]}>
            {job.title}
          </Text>
          <Text numberOfLines={1} style={[styles.meta, { color: colors.mutedForeground }]}>
            {categoryLabel(job.category)} · {job.employerName} · {timeAgo(job.createdAtMs)}
          </Text>
        </View>
        <StatusBadge status={job.status} />
      </View>

      {job.details ? (
        <Text numberOfLines={2} style={[styles.details, { color: colors.mutedForeground }]}>
          {job.details}
        </Text>
      ) : null}

      {user?.role === 'provider' ? (
        <View style={styles.requirementsRow}>
          <Ionicons name="shield-checkmark-outline" size={13} color={colors.mutedForeground} />
          <Text numberOfLines={2} style={[styles.requirementsText, { color: colors.mutedForeground }]}>
            Requirements: {job.specialRequirements || 'None specified'}
          </Text>
        </View>
      ) : null}

      {job.location ? (
        <View style={styles.locationRow}>
          <Ionicons name="location-outline" size={13} color={colors.mutedForeground} />
          <Text numberOfLines={1} style={[styles.locationText, { color: colors.mutedForeground }]}>
            {job.location}
          </Text>
        </View>
      ) : null}

      {offerCount > 0 || myOffer ? (
        <View style={[styles.offerChip, { backgroundColor: colors.successSoft }]}>
          <Ionicons name="pricetag-outline" size={13} color={colors.success} />
          <Text style={[styles.offerText, { color: colors.success }]}>
            {myOffer ? `You quoted ${formatUsd(myOffer.price)}` : `${offerCount} ${offerCount === 1 ? 'quote' : 'quotes'} to compare`}
          </Text>
        </View>
      ) : null}

      <View style={styles.bottomRow}>
        <View style={styles.priceWrap}>
          <Text style={[styles.price, { color: colors.foreground }]}>{formatUsd(price)}</Text>
          <Text style={[styles.priceLabel, { color: colors.mutedForeground }]}>{priceLabel}</Text>
        </View>
        {job.scheduledAt ? (
          <View style={[styles.scheduleChip, { backgroundColor: colors.background }]}>
            <Ionicons name="calendar-outline" size={13} color={colors.mutedForeground} />
            <Text numberOfLines={1} style={[styles.scheduleText, { color: colors.mutedForeground }]}>
              {job.leaveTimeToEmployee ? 'Provider picks time' : formatScheduledAt(job.scheduledAt)}
            </Text>
          </View>
        ) : null}
        {canSave ? (
          <Pressable
            hitSlop={10}
            testID={`save-${job.id}`}
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Remove from saved jobs' : 'Save job'}
            onPress={() => toggleSaved(job.id)}
          >
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={20} color={saved ? colors.accent : colors.mutedForeground} />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 10, marginBottom: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  categoryIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  titleWrap: { flex: 1, gap: 2 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 14.5 },
  meta: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  details: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locationText: { fontFamily: 'Inter_400Regular', fontSize: 12, flex: 1 },
  requirementsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  requirementsText: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 16, flex: 1 },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  priceWrap: { flexDirection: 'row', alignItems: 'baseline', gap: 4, flex: 1 },
  price: { fontFamily: 'Inter_700Bold', fontSize: 16 },
  priceLabel: { fontFamily: 'Inter_400Regular', fontSize: 11.5 },
  scheduleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: 180,
  },
  scheduleText: { fontFamily: 'Inter_500Medium', fontSize: 11.5 },
  offerChip: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  offerText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
});
