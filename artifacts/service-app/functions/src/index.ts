import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import {
  type DocumentSnapshot,
  type Firestore,
  type QueryDocumentSnapshot,
  FieldValue,
  getFirestore,
} from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";
import { runWith } from "firebase-functions/v1";
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { publicProfileFromUser } from "./publicProfile.js";
import { deleteAccountResources } from "./accountDeletion.js";
import { purgeMemberContent } from "./accountPurge.js";
import { hasObjectionableContent } from "./contentFilter.js";
import {
  buildRatingSummary,
  publicReviewFromData,
  type RatingReview,
} from "./ratingAggregate.js";
import { rankEmergencyCandidates, usableCoordinates, type BusyJob, type EmergencyCandidate } from "./emergencyMatching.js";
import { deriveJobPushes, formatUsd, isExpoPushToken, type JobPush } from "./pushNotifications.js";

initializeApp();

/**
 * Account profile documents are private to their owner while Firebase Auth
 * owns the actual sign-in identity. Delete both through Admin SDK credentials
 * so a removed account no longer reserves its email address.
 */
// Callable endpoints must allow the browser to reach the function so its
// Firebase Auth token can be verified below. The callable still rejects every
// unauthenticated request before touching account data.
export const deleteAccount = onCall({ cors: true, invoker: "public" }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError("unauthenticated", "Sign in before deleting your account.");
  }
  const authTime = request.auth?.token.auth_time;
  const nowInSeconds = Math.floor(Date.now() / 1000);
  if (typeof authTime !== "number" || nowInSeconds - authTime > 5 * 60) {
    throw new HttpsError(
      "failed-precondition",
      "Sign out and sign in again before deleting your account.",
    );
  }

  const db = getFirestore();
  try {
    await deleteAccountResources({
      markDeleting: async () => {
        await db.collection("accountTombstones").doc(uid).set({
          requestedAtMs: Date.now(),
        });
      },
      deleteIdentity: async () => {
        try {
          await getAuth().deleteUser(uid);
        } catch (error) {
          const code = (error as { code?: unknown })?.code;
          if (code !== "auth/user-not-found") throw error;
          logger.warn({ uid }, "Account identity was already deleted");
        }
      },
      deleteProfiles: async () => {
        const batch = db.batch();
        batch.delete(db.collection("users").doc(uid));
        batch.delete(db.collection("publicProfiles").doc(uid));
        batch.delete(db.collection("pushTokens").doc(uid));
        await batch.commit();
      },
    });
    logger.info({ uid }, "Deleted account identity and profile documents");
    return { ok: true };
  } catch (error) {
    logger.error({ uid, error }, "Account deletion failed");
    throw new HttpsError(
      "internal",
      "We could not delete your account. Please try again after signing in again.",
    );
  }
});

/**
 * Covers interrupted callable executions: once Firebase Auth confirms an
 * identity was deleted, retry profile cleanup independently of the client.
 * The tombstone deliberately remains so an old cached session cannot recreate
 * documents for the removed UID.
 */
export const cleanDeletedAccountProfiles = runWith({ timeoutSeconds: 300 }).auth.user().onDelete(async (user) => {
  const db = getFirestore();
  const batch = db.batch();
  batch.delete(db.collection("users").doc(user.uid));
  batch.delete(db.collection("publicProfiles").doc(user.uid));
  batch.delete(db.collection("pushTokens").doc(user.uid));
  await batch.commit();
  await purgeMemberContent(
    db,
    async (prefix) => {
      await getStorage().bucket().deleteFiles({ prefix, force: true });
    },
    user.uid,
  );
  logger.info({ uid: user.uid }, "Removed member content after Auth account deletion");
});

const EMERGENCY_REQUEST_TTL_MS = 15 * 60_000;
// Several tries are allowed because a customer must be able to move on at once
// when a provider declines. Each provider is still asked only once per job.
const EMERGENCY_RATE_WINDOW_MS = 10 * 60_000;
const EMERGENCY_RATE_LIMIT = 5;

function profileIsComplete(data: Record<string, unknown>, role: "employer" | "provider"): boolean {
  const shared = typeof data.name === "string" && data.name.trim().length >= 2
    && typeof data.workArea === "string" && data.workArea.trim().length >= 2;
  // Same gate as isComplete() in firestore.rules, including the Terms.
  if (!shared || typeof data.termsVersion !== "string" || data.termsVersion.length === 0) return false;
  if (role === "provider") {
    return typeof data.availability === "string" && data.availability.trim().length >= 2
      && Array.isArray(data.categories) && data.categories.length > 0
      && typeof data.priceRange === "string" && data.priceRange.trim().length >= 2
      && typeof data.licenseStatus === "string" && data.licenseStatus.length > 0;
  }
  return true;
}

async function requireActiveProfile(db: Firestore, uid: string, role: "employer" | "provider") {
  const snapshot = await db.collection("users").doc(uid).get();
  const data = snapshot.data() as Record<string, unknown> | undefined;
  if (!data || data.role !== role || data.disabled === true || !profileIsComplete(data, role)) {
    throw new HttpsError("permission-denied", `An active, complete ${role === "employer" ? "customer" : role} profile is required.`);
  }
  return data;
}

export const requestEmergencyMatch = onCall({ cors: true, invoker: "public" }, async (request) => {
  const uid = request.auth?.uid;
  const jobId = request.data?.jobId;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in before requesting a match.");
  if (!isDocumentId(jobId)) throw new HttpsError("invalid-argument", "A valid job is required.");
  const db = getFirestore();
  const now = Date.now();
  await requireActiveProfile(db, uid, "employer");
  const jobRef = db.collection("jobs").doc(jobId);
  const jobSnap = await jobRef.get();
  const job = jobSnap.data() as Record<string, unknown> | undefined;
  if (!job || job.employerId !== uid) throw new HttpsError("permission-denied", "Only the customer can request matching.");
  if (job.emergency !== true || job.status !== "emergency_pending") throw new HttpsError("failed-precondition", "This job is not open for urgent matching.");
  const scheduledAtMs = new Date(typeof job.scheduledAt === "string" ? job.scheduledAt : "").getTime();
  if (!Number.isFinite(scheduledAtMs) || scheduledAtMs <= now || !usableCoordinates(job.areaCoordinates)) {
    throw new HttpsError("failed-precondition", "Urgent jobs need a future time and your rounded area.");
  }

  const requestRef = db.collection("emergencyRequests").doc(jobId);
  const existing = await requestRef.get();
  const existingData = existing.data();
  if (existingData?.status === "pending" && existingData.expiresAtMs > now) return { matched: true };
  // Ask each provider at most once per job, so "Find another provider" never
  // returns to someone who already declined, timed out, or left.
  const triedProviderIds = new Set<string>([
    ...(Array.isArray(existingData?.triedProviderIds) ? existingData.triedProviderIds : []),
    ...(typeof existingData?.providerId === "string" ? [existingData.providerId] : []),
  ]);
  const customer = (await db.collection("users").doc(uid).get()).data();
  const customerBlocked: unknown[] = Array.isArray(customer?.blockedUserIds) ? customer.blockedUserIds : [];
  const rateRef = db.collection("emergencyRateLimits").doc(uid);
  await db.runTransaction(async (transaction) => {
    const rate = await transaction.get(rateRef);
    const previous: unknown = rate.data()?.requestedAtMs;
    const recent = (Array.isArray(previous) ? previous : [])
      .filter((at) => typeof at === "number" && now - at < EMERGENCY_RATE_WINDOW_MS);
    if (recent.length >= EMERGENCY_RATE_LIMIT) {
      throw new HttpsError("resource-exhausted", "Please wait a few minutes before requesting another urgent match.");
    }
    transaction.set(rateRef, { requestedAtMs: [...recent, now] });
  });

  const [profilesSnap, activeJobsSnap, pendingRequestsSnap] = await Promise.all([
    db.collection("users").where("role", "==", "provider").where("availableForWork", "==", true).get(),
    db.collection("jobs").where("status", "in", ["negotiating", "accepted"]).get(),
    db.collection("emergencyRequests").where("status", "==", "pending").get(),
  ]);
  const pendingProviderIds = new Set(
    pendingRequestsSnap.docs
      .map((snapshot) => snapshot.data())
      .filter((data) => data.expiresAtMs > now && typeof data.providerId === "string")
      .map((data) => data.providerId as string),
  );
  const candidates: EmergencyCandidate[] = profilesSnap.docs.map((snapshot) => ({
    id: snapshot.id,
    name: typeof snapshot.data().name === "string" ? snapshot.data().name : "Provider",
    categories: Array.isArray(snapshot.data().categories) ? snapshot.data().categories : [],
    availableForWork: snapshot.data().availableForWork === true,
    emergencyOptIn: snapshot.data().emergencyOptIn === true,
    availability: typeof snapshot.data().availability === "string" ? snapshot.data().availability : "",
    availabilityUpdatedAtMs: typeof snapshot.data().availabilityUpdatedAtMs === "number" ? snapshot.data().availabilityUpdatedAtMs : 0,
    availabilityTimezoneOffsetMinutes: snapshot.data().availabilityTimezoneOffsetMinutes,
    areaCoordinates: snapshot.data().areaCoordinates,
    licensed: snapshot.data().licenseStatus === "licensed",
  })).filter((candidate) => {
    const data = profilesSnap.docs.find((snapshot) => snapshot.id === candidate.id)?.data() as Record<string, unknown> | undefined;
    return data?.disabled !== true
      && Boolean(data && profileIsComplete(data, "provider"))
      && !pendingProviderIds.has(candidate.id)
      && !triedProviderIds.has(candidate.id)
      && !customerBlocked.includes(candidate.id)
      && !(Array.isArray(data?.blockedUserIds) && data.blockedUserIds.includes(uid));
  });
  const jobs: BusyJob[] = activeJobsSnap.docs.map((snapshot) => snapshot.data());
  const selected = rankEmergencyCandidates({
    candidates,
    jobs,
    category: String(job.category ?? ""),
    location: job.areaCoordinates,
    requestedAtMs: scheduledAtMs,
    nowMs: now,
  })[0];

  if (!selected) {
    await Promise.all([
      requestRef.set({ jobId, employerId: uid, status: "no_match", triedProviderIds: [...triedProviderIds], createdAtMs: now, updatedAtMs: now }),
      jobRef.set({
        emergencyRequestStatus: "no_match",
        emergencyRequestedProviderId: FieldValue.delete(),
        emergencyRequestExpiresAtMs: FieldValue.delete(),
      }, { merge: true }),
      db.collection("notifications").doc(`emergency-no-match-${jobId}`).set({
        userId: uid,
        kind: "system",
        title: "No provider available right now",
        body: `We could not find a nearby provider for "${String(job.title ?? "your job")}". You can try again or post it as a regular job.`,
        jobId,
        read: false,
        createdAtMs: now,
      }),
    ]);
    return { matched: false };
  }

  const expiresAtMs = now + EMERGENCY_REQUEST_TTL_MS;
  const reservationRef = db.collection("emergencyProviderReservations").doc(selected.id);
  const notificationRef = db.collection("notifications").doc();
  await db.runTransaction(async (transaction) => {
    const [freshJob, freshRequest, reservation] = await Promise.all([
      transaction.get(jobRef),
      transaction.get(requestRef),
      transaction.get(reservationRef),
    ]);
    if (freshJob.data()?.status !== "emergency_pending" || freshJob.data()?.employerId !== uid) {
      throw new HttpsError("aborted", "The job changed before matching completed.");
    }
    if (freshRequest.data()?.status === "pending" && freshRequest.data()?.expiresAtMs > now) return;
    if (reservation.data()?.expiresAtMs > now) {
      throw new HttpsError("aborted", "The selected provider just received another request. Try again shortly.");
    }
    transaction.set(requestRef, {
      jobId,
      employerId: uid,
      providerId: selected.id,
      triedProviderIds: [...triedProviderIds, selected.id],
      status: "pending",
      createdAtMs: now,
      updatedAtMs: now,
      expiresAtMs,
    });
    transaction.set(reservationRef, { jobId, providerId: selected.id, expiresAtMs });
    transaction.set(jobRef, {
      emergencyRequestStatus: "pending",
      emergencyRequestedProviderId: selected.id,
      emergencyRequestExpiresAtMs: expiresAtMs,
    }, { merge: true });
    transaction.create(notificationRef, {
      userId: selected.id,
      kind: "job",
      title: "Urgent job request",
      body: `"${String(job.title ?? "A job")}" needs help nearby. Accept or decline within 15 minutes.`,
      jobId,
      read: false,
      createdAtMs: now,
    });
  });
  logger.info({ jobId, providerId: selected.id }, "Created direct urgent request");
  return { matched: true };
});

export const respondToEmergencyRequest = onCall({ cors: true, invoker: "public" }, async (request) => {
  const uid = request.auth?.uid;
  const jobId = request.data?.jobId;
  const response = request.data?.response;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in before responding.");
  if (!isDocumentId(jobId) || !["accept", "decline"].includes(response)) {
    throw new HttpsError("invalid-argument", "A valid response is required.");
  }
  const db = getFirestore();
  await requireActiveProfile(db, uid, "provider");
  const requestRef = db.collection("emergencyRequests").doc(jobId);
  const jobRef = db.collection("jobs").doc(jobId);
  const now = Date.now();
  let chatId: string | undefined;
  let expired = false;
  const matchChatId = `chat-${jobId}-${uid}`;
  const responseNotificationRef = db.collection("notifications").doc();
  const messageRef = db.collection("chats").doc(matchChatId).collection("messages").doc();
  await db.runTransaction(async (transaction) => {
    const reservationRef = db.collection("emergencyProviderReservations").doc(uid);
    const [requestSnap, jobSnap, reservationSnap] = await Promise.all([
      transaction.get(requestRef),
      transaction.get(jobRef),
      transaction.get(reservationRef),
    ]);
    const requestData = requestSnap.data();
    const job = jobSnap.data();
    if (!requestData || requestData.providerId !== uid) throw new HttpsError("permission-denied", "This request was not sent to you.");
    if (requestData.status === "accepted" && response === "accept") {
      chatId = matchChatId;
      return;
    }
    if (requestData.status === "declined" && response === "decline") return;
    if (requestData.status !== "pending") throw new HttpsError("already-exists", "This request already has a different response.");
    if (requestData.expiresAtMs <= now) {
      transaction.update(requestRef, { status: "expired", updatedAtMs: now });
      transaction.set(jobRef, {
        emergencyRequestStatus: "expired",
        emergencyRequestedProviderId: FieldValue.delete(),
        emergencyRequestExpiresAtMs: FieldValue.delete(),
      }, { merge: true });
      if (reservationSnap.data()?.jobId === jobId) transaction.delete(reservationRef);
      expired = true;
      return;
    }
    if (response === "decline") {
      transaction.update(requestRef, { status: "declined", updatedAtMs: now });
      transaction.set(jobRef, {
        emergencyRequestStatus: "declined",
        emergencyRequestedProviderId: FieldValue.delete(),
        emergencyRequestExpiresAtMs: FieldValue.delete(),
      }, { merge: true });
      if (reservationSnap.data()?.jobId === jobId) transaction.delete(reservationRef);
      transaction.create(responseNotificationRef, {
        userId: requestData.employerId,
        kind: "job",
        title: "Urgent request declined",
        body: "The requested provider declined. You can request another match from the job.",
        jobId,
        read: false,
        createdAtMs: now,
      });
      return;
    }
    if (!job || job.status !== "emergency_pending" || job.emergencyRequestedProviderId !== uid) {
      throw new HttpsError("failed-precondition", "This job is no longer available.");
    }
    chatId = matchChatId;
    const providerSnap = await transaction.get(db.collection("users").doc(uid));
    const providerName = providerSnap.data()?.name ?? "Provider";
    transaction.update(requestRef, { status: "accepted", updatedAtMs: now });
    if (reservationSnap.data()?.jobId === jobId) transaction.delete(reservationRef);
    transaction.set(jobRef, {
      employeeId: uid,
      employeeName: providerName,
      status: "negotiating",
      emergencyRequestStatus: "accepted",
    }, { merge: true });
    transaction.set(db.collection("chats").doc(chatId), {
      jobId,
      jobTitle: job.title,
      participants: [job.employerId, uid],
      participantNames: { [job.employerId]: job.employerName, [uid]: providerName },
      lastMessage: `${providerName} accepted the urgent request. Discuss details and agree on a quote.`,
      lastMessageAtMs: now,
      lastSenderId: uid,
      lastReadAt: { [uid]: now },
      createdAtMs: now,
    });
    transaction.set(messageRef, {
      senderId: uid,
      senderName: providerName,
      text: `${providerName} accepted the urgent request. Discuss details and agree on a quote.`,
      kind: "system",
      createdAtMs: now,
    });
    transaction.create(responseNotificationRef, {
      userId: job.employerId,
      kind: "job",
      title: "Urgent request accepted",
      body: `${providerName} accepted "${job.title}". Open the chat to discuss details.`,
      jobId,
      chatId,
      read: false,
      createdAtMs: now,
    });
  });
  if (expired) throw new HttpsError("deadline-exceeded", "This urgent request has expired.");
  return { chatId };
});

export const expireEmergencyRequests = onSchedule("every 1 minutes", async () => {
  const db = getFirestore();
  const now = Date.now();
  const expired = await db.collection("emergencyRequests")
    .where("status", "==", "pending")
    .where("expiresAtMs", "<=", now)
    .limit(200)
    .get();
  if (expired.empty) return;
  await Promise.all(expired.docs.map((candidate) => db.runTransaction(async (transaction) => {
    const initial = candidate.data();
    if (typeof initial.jobId !== "string" || typeof initial.providerId !== "string") return;
    const jobRef = db.collection("jobs").doc(initial.jobId);
    const reservationRef = db.collection("emergencyProviderReservations").doc(initial.providerId);
    const [requestSnap, jobSnap, reservationSnap] = await Promise.all([
      transaction.get(candidate.ref),
      transaction.get(jobRef),
      transaction.get(reservationRef),
    ]);
    const requestData = requestSnap.data();
    if (requestData?.status !== "pending" || requestData.expiresAtMs > now) return;
    transaction.update(candidate.ref, { status: "expired", updatedAtMs: now });
    const job = jobSnap.data();
    if (
      job?.emergencyRequestStatus === "pending"
      && job?.emergencyRequestedProviderId === requestData.providerId
    ) {
      transaction.set(jobRef, {
        emergencyRequestStatus: "expired",
        emergencyRequestedProviderId: FieldValue.delete(),
        emergencyRequestExpiresAtMs: FieldValue.delete(),
      }, { merge: true });
    }
    if (reservationSnap.data()?.jobId === requestData.jobId) transaction.delete(reservationRef);
  })));
  logger.info({ count: expired.size }, "Expired stale urgent requests");
});

const REVIEW_COLLECTIONS = ["review", "employerReview"] as const;
type ReviewCollection = (typeof REVIEW_COLLECTIONS)[number];

type JobRecord = {
  status?: unknown;
  employerId?: unknown;
  employeeId?: unknown;
};

function isDocumentId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && !value.includes("/");
}

function expectedTarget(
  collection: ReviewCollection,
  reviewerId: string,
  job: JobRecord,
): string | null {
  if (job.status !== "completed") return null;
  const employerId = typeof job.employerId === "string" ? job.employerId : "";
  const employeeId = typeof job.employeeId === "string" ? job.employeeId : "";
  if (collection === "review") {
    return reviewerId === employerId && isDocumentId(employeeId) ? employeeId : null;
  }
  return reviewerId === employeeId && isDocumentId(employerId) ? employerId : null;
}

function reviewFromSnapshot(
  snapshot: QueryDocumentSnapshot,
  collection: ReviewCollection,
  jobs: Map<string, JobRecord>,
): RatingReview | null {
  const data = snapshot.data() as Record<string, unknown>;
  const jobId = data.jobId;
  const reviewerId = data.reviewerId;
  const targetUserId = data.targetUserId;
  const rating = data.rating;
  const createdAtMs = data.createdAtMs;
  if (
    !isDocumentId(jobId) ||
    snapshot.id !== reviewerId ||
    !isDocumentId(reviewerId) ||
    !isDocumentId(targetUserId) ||
    !Number.isInteger(rating) ||
    (rating as number) < 1 ||
    (rating as number) > 5 ||
    typeof createdAtMs !== "number" ||
    !Number.isFinite(createdAtMs)
  ) {
    return null;
  }
  const target = expectedTarget(collection, reviewerId, jobs.get(jobId) ?? {});
  if (target !== targetUserId) return null;

  return publicReviewFromData(snapshot.id, data);
}

async function updateRatingSummary(
  db: Firestore,
  jobId: string,
  collection: ReviewCollection,
  reviewerId: string,
  createdReview: DocumentSnapshot,
): Promise<void> {
  await db.runTransaction(async (transaction) => {
    const jobRef = db.collection("jobs").doc(jobId);
    const jobSnapshot = await transaction.get(jobRef);
    if (!jobSnapshot.exists) {
      logger.warn({ jobId }, "Skipping rating aggregation: job does not exist");
      return;
    }

    const targetUserId = expectedTarget(
      collection,
      reviewerId,
      jobSnapshot.data() as JobRecord,
    );
    const createdData = createdReview.data() as Record<string, unknown> | undefined;
    if (
      !targetUserId ||
      !createdData ||
      createdData.jobId !== jobId ||
      createdData.reviewerId !== reviewerId ||
      createdData.targetUserId !== targetUserId
    ) {
      logger.warn({ jobId, collection, reviewerId }, "Skipping malformed review");
      return;
    }

    const reviewSnapshots = await Promise.all(
      REVIEW_COLLECTIONS.map((name) =>
        transaction.get(
          db.collectionGroup(name).where("targetUserId", "==", targetUserId),
        ),
      ),
    );
    const candidateSnapshots = reviewSnapshots.flatMap((snapshot) =>
      snapshot.docs.map((review) => ({
        review,
        collection: review.ref.parent.id as ReviewCollection,
      })),
    );

    const jobIds = new Set<string>();
    for (const { review } of candidateSnapshots) {
      const candidateJobId = review.data().jobId;
      if (isDocumentId(candidateJobId)) jobIds.add(candidateJobId);
    }
    jobIds.delete(jobId);

    const candidateJobIds = [...jobIds];
    const jobRefs = candidateJobIds.map((candidateJobId) =>
      db.collection("jobs").doc(candidateJobId),
    );
    const jobSnapshots = jobRefs.length > 0 ? await transaction.getAll(...jobRefs) : [];
    const jobs = new Map<string, JobRecord>([[jobId, jobSnapshot.data() as JobRecord]]);
    for (let i = 0; i < jobSnapshots.length; i += 1) {
      if (jobSnapshots[i].exists) jobs.set(candidateJobIds[i], jobSnapshots[i].data() as JobRecord);
    }

    const userRef = db.collection("users").doc(targetUserId);
    const publicProfileRef = db.collection("publicProfiles").doc(targetUserId);
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) {
      throw new Error(`Cannot aggregate ratings: target user ${targetUserId} does not exist`);
    }

    const validReviews = candidateSnapshots
      .filter(({ collection: candidateCollection }) =>
        REVIEW_COLLECTIONS.includes(candidateCollection),
      )
      .map(({ review, collection: candidateCollection }) =>
        reviewFromSnapshot(review, candidateCollection, jobs),
      )
      .filter((review): review is RatingReview => review !== null);
    const summary = buildRatingSummary(validReviews);
    transaction.set(userRef, summary, { merge: true });
    transaction.set(
      publicProfileRef,
      { ...publicProfileFromUser(userSnapshot.data() as Record<string, unknown>), ...summary },
      { merge: true },
    );

    logger.info(
      {
        jobId,
        targetUserId,
        ratingCount: summary.ratingCount,
      },
      "Updated rating summary",
    );
  });
}

export const aggregateProviderRating = onDocumentCreated(
  "jobs/{jobId}/review/{reviewerId}",
  async (event) => {
    if (!event.data) return;
    await moderateReview(getFirestore(), event.data, event.params.reviewerId, event.params.jobId);
    await updateRatingSummary(
      getFirestore(),
      event.params.jobId,
      "review",
      event.params.reviewerId,
      event.data,
    );
  },
);

export const aggregateEmployerRating = onDocumentCreated(
  "jobs/{jobId}/employerReview/{reviewerId}",
  async (event) => {
    if (!event.data) return;
    await moderateReview(getFirestore(), event.data, event.params.reviewerId, event.params.jobId);
    await updateRatingSummary(
      getFirestore(),
      event.params.jobId,
      "employerReview",
      event.params.reviewerId,
      event.data,
    );
  },
);

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const PUSH_DELIVERY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Sends Expo push notifications for job lifecycle changes. Recipients and text
 * come from the job's trusted before/after state (see pushNotifications.ts).
 */
export const sendJobPushNotifications = onDocumentUpdated("jobs/{jobId}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;

  const pushes = deriveJobPushes(before, after);
  const title = String(after.title ?? "a job");
  const cancelled = before.status !== "cancelled" && after.status === "cancelled";
  if (pushes.length === 0 && !cancelled) return;

  const db = getFirestore();
  if (!(await claimEvent(db, event.id, event.params.jobId, pushes.map((push) => push.event)))) return;
  await Promise.all(
    pushes
      .filter((push) => push.inApp)
      .map((push) => createNotification(db, push.recipientId, "job", push.title, push.body, event.params.jobId)),
  );
  if (pushes.some((push) => push.event === "hired")) {
    await notifyOtherQuoters(db, event.params.jobId, "Job filled", `The customer chose another provider for "${title}".`, String(after.employeeId));
  } else if (cancelled) {
    await notifyOtherQuoters(db, event.params.jobId, "Job cancelled", `The customer cancelled "${title}".`, String(after.employeeId ?? ""));
  }
  await deliverPushes(db, event.params.jobId, pushes);
});

/**
 * Firestore triggers are delivered at least once. Claims the event ID so a
 * redelivery cannot notify the same people twice.
 */
async function claimEvent(db: Firestore, eventId: string, jobId: string, events: string[]): Promise<boolean> {
  try {
    await db.collection("pushDeliveries").doc(eventId).create({
      jobId,
      events,
      expireAt: new Date(Date.now() + PUSH_DELIVERY_RETENTION_MS),
    });
    return true;
  } catch (error) {
    if ((error as { code?: unknown })?.code === 6) return false; // ALREADY_EXISTS
    throw error;
  }
}

async function createNotification(
  db: Firestore, userId: string, kind: "job" | "quote" | "system", title: string, body: string, jobId?: string,
): Promise<void> {
  await db.collection("notifications").add({
    userId, kind, title, body, ...(jobId ? { jobId } : {}), read: false, createdAtMs: Date.now(),
  });
}

/** Providers who quoted should not be left waiting for an answer. */
/** Tells everyone who quoted, except the hired provider, who is told separately. */
async function notifyOtherQuoters(
  db: Firestore, jobId: string, title: string, body: string, hiredId: string,
): Promise<void> {
  const offers = await db.collection("jobs").doc(jobId).collection("offers").get();
  await Promise.all(
    offers.docs
      .filter((offer) => offer.id !== hiredId)
      .map((offer) => createNotification(db, offer.id, "quote", title, body, jobId)),
  );
}

async function deliverPushes(db: Firestore, jobId: string, pushes: JobPush[]): Promise<void> {
  const messages: Array<{ recipientId: string; message: Record<string, unknown> }> = [];
  for (const push of pushes) {
    const [userSnapshot, tokenSnapshot] = await Promise.all([
      db.collection("users").doc(push.recipientId).get(),
      db.collection("pushTokens").doc(push.recipientId).get(),
    ]);
    const user = userSnapshot.data();
    const token = tokenSnapshot.data()?.token;
    if (!user || user.disabled === true || !isExpoPushToken(token)) continue;
    if (push.isQuoteUpdate && user.notifyQuotes === false) continue;
    messages.push({
      recipientId: push.recipientId,
      message: {
        to: token,
        title: push.title,
        body: push.body,
        sound: "default",
        channelId: "default",
        data: { jobId, event: push.event },
      },
    });
  }
  if (messages.length === 0) return;

  const response = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(messages.map(({ message }) => message)),
  });
  if (!response.ok) {
    logger.error("Expo push request failed", { status: response.status, jobId });
    return;
  }

  // Drop tokens for devices that uninstalled the app or revoked permission.
  const result = (await response.json()) as {
    data?: Array<{ status?: string; details?: { error?: string } }>;
  };
  logger.info("Sent job push notifications", {
    jobId,
    events: pushes.map((push) => push.event),
    tickets: (result.data ?? []).map((ticket) => ticket.details?.error ?? ticket.status),
  });
  await Promise.all(
    (result.data ?? []).map(async (ticket, index) => {
      if (ticket.status === "error" && ticket.details?.error === "DeviceNotRegistered") {
        await db.collection("pushTokens").doc(messages[index].recipientId).delete();
      }
    }),
  );
}

/** Keeps the job's quote count current and tells the customer about new quotes. */
export const onJobOfferWritten = onDocumentWritten("jobs/{jobId}/offers/{providerId}", async (event) => {
  const { jobId, providerId } = event.params;
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  const db = getFirestore();
  const jobRef = db.collection("jobs").doc(jobId);
  const job = (await jobRef.get()).data();
  if (!job) return;

  // Recounted rather than incremented so retries cannot skew it.
  const offerCount = (await jobRef.collection("offers").count().get()).data().count;
  if (job.offerCount !== offerCount) await jobRef.update({ offerCount });

  if (after && hasObjectionableContent(after.note)) {
    await event.data?.after.ref.update({ note: "" });
    await fileAutomaticReport(db, providerId, "The content filter removed a quote note.", jobId);
  }
  if (!after || job.status !== "open" || (before && before.price === after.price)) return;
  if (!(await claimEvent(db, event.id, jobId, ["quote_proposed"]))) return;
  const title = before ? "Quote updated" : "New quote received";
  const body = `${after.providerName} quoted ${formatUsd(after.price)} for "${job.title}".`;
  await createNotification(db, job.employerId, "quote", title, body, jobId);
  await deliverPushes(db, jobId, [{ event: "quote_proposed", recipientId: job.employerId, title, body, isQuoteUpdate: true }]);
});

const REMOVED_TEXT = "Removed: this broke the Community Guidelines.";
const REPORT_RETENTION_MS = 2 * 365 * 24 * 60 * 60 * 1000;

/**
 * The app blocks objectionable text before sending. These triggers repeat the
 * check on the server for anyone who bypasses the app, remove the text, and put
 * the account in front of a human reviewer.
 */
async function fileAutomaticReport(db: Firestore, reportedUserId: string, message: string, jobId?: string): Promise<void> {
  await db.collection("reports").add({
    reporterId: "automatic-filter",
    reportedUserId,
    ...(jobId ? { jobId } : {}),
    reason: "Objectionable content",
    message,
    createdAtMs: Date.now(),
  });
}

export const moderateMessage = onDocumentCreated("chats/{chatId}/messages/{messageId}", async (event) => {
  const message = event.data?.data();
  if (!event.data || !message || !hasObjectionableContent(message.text)) return;
  const db = getFirestore();
  await event.data.ref.update({ text: REMOVED_TEXT });
  const chatRef = db.collection("chats").doc(event.params.chatId);
  if ((await chatRef.get()).data()?.lastMessage === message.text) await chatRef.update({ lastMessage: REMOVED_TEXT });
  await fileAutomaticReport(db, String(message.senderId), "The content filter removed a chat message.");
});

// Covers edits too, so a clean post cannot be changed into an abusive one.
export const moderateJob = onDocumentWritten("jobs/{jobId}", async (event) => {
  const before = event.data?.before.data();
  const job = event.data?.after.data();
  if (!event.data || !job || (job.status !== "open" && job.status !== "emergency_pending")) return;
  const text = [job.title, job.details, job.specialRequirements];
  if (before && [before.title, before.details, before.specialRequirements].every((value, index) => value === text[index])) return;
  if (!hasObjectionableContent(...text)) return;
  await event.data.after.ref.update({
    title: "Removed job", details: REMOVED_TEXT, specialRequirements: "", status: "cancelled", cancelledAtMs: Date.now(),
  });
  await fileAutomaticReport(getFirestore(), String(job.employerId), "The content filter removed a job post.", event.params.jobId);
});

/** Runs before the review is copied onto the public profile. The rating stays. */
async function moderateReview(db: Firestore, review: DocumentSnapshot, reviewerId: string, jobId: string): Promise<void> {
  const data = review.data();
  if (!hasObjectionableContent(data?.comment, data?.jobTitle)) return;
  await review.ref.update({ comment: REMOVED_TEXT, jobTitle: "Removed job" });
  await fileAutomaticReport(db, reviewerId, "The content filter removed a review comment.", jobId);
}

const PROFILE_TEXT_FIELDS = ["workArea", "bio", "companyInfo", "priceRange", "availability"] as const;

export const moderateProfile = onDocumentWritten("publicProfiles/{uid}", async (event) => {
  const profile = event.data?.after.data();
  if (!profile) return;
  const db = getFirestore();
  // Real surnames can trip a word filter, so a person decides about names.
  if (event.data?.before.data()?.name !== profile.name && hasObjectionableContent(profile.name)) {
    await fileAutomaticReport(db, event.params.uid, "Please check this member's name. Nothing was removed.");
  }
  const flagged = PROFILE_TEXT_FIELDS.filter((field) => hasObjectionableContent(profile[field]));
  if (flagged.length === 0) return;
  const cleared = Object.fromEntries(flagged.map((field) => [field, ""]));
  const batch = db.batch();
  batch.update(db.collection("users").doc(event.params.uid), cleared);
  batch.update(db.collection("publicProfiles").doc(event.params.uid), cleared);
  await batch.commit();
  await fileAutomaticReport(db, event.params.uid, "The content filter removed profile text.");
});

/** Apple and Google expect timely action on reports, so alert admins at once. */
export const alertAdminsOfReport = onDocumentCreated("reports/{reportId}", async (event) => {
  const report = event.data?.data();
  if (!event.data || !report) return;
  const db = getFirestore();
  await event.data.ref.update({ expireAt: new Date(Date.now() + REPORT_RETENTION_MS) });
  if (!(await claimEvent(db, event.id, String(report.jobId ?? ""), ["report"]))) return;
  const admins = await db.collection("admins").get();
  const title = "New report to review";
  const body = `${String(report.reason)}. Review it within 24 hours.`;
  await Promise.all(admins.docs.map((admin) => createNotification(db, admin.id, "system", title, body)));
  await deliverPushes(db, String(report.jobId ?? ""), admins.docs.map((admin) => ({
    event: "report" as const, recipientId: admin.id, title, body, isQuoteUpdate: false,
  })));
  logger.warn("New member report", { reportId: event.params.reportId, reason: report.reason });
});