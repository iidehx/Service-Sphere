import {
  type DocumentReference,
  FieldValue,
  type Firestore,
  type Query,
  type UpdateData,
} from "firebase-admin/firestore";

const FORMER_MEMBER = "Former member";
const LEGAL_RECORD_RETENTION_MS = 3 * 365 * 24 * 60 * 60 * 1000;

/** Fields that tie a job to its provider, cleared when that match ends. */
export const CLEARED_MATCH_FIELDS = [
  "employeeId", "employeeName", "proposedPrice", "agreedPrice", "quoteBreakdown", "quoteBy", "platformFee",
  "emergencyRequestedProviderId", "emergencyRequestExpiresAtMs",
] as const;

/**
 * Removes everything a deleted member left behind, as described under "How long
 * we keep it" in the Privacy Policy (lib/legal.ts). Records that also belong to
 * someone else, such as finished jobs, messages and reviews, stay with the
 * member's name removed.
 *
 * Every step is safe to repeat, so a retry after a partial run finishes the job.
 */
export async function purgeMemberContent(
  db: Firestore,
  deleteFiles: (prefix: string) => Promise<void>,
  uid: string,
): Promise<void> {
  const writer = db.bulkWriter();
  const failures: unknown[] = [];
  const remove = (ref: DocumentReference) => {
    writer.delete(ref).catch((error) => failures.push(error));
  };
  const update = (ref: DocumentReference, data: Record<string, unknown>) => {
    writer.update(ref, data as UpdateData<Record<string, unknown>>).catch((error) => failures.push(error));
  };
  const deleteAll = async (query: Query) => {
    (await query.get()).docs.forEach((snapshot) => remove(snapshot.ref));
  };

  // Other people's notifications can repeat the member's name, as in
  // "Pat quoted $80". Keep the notification, without the name.
  const anonymizeNotifications = async (jobId: string, name: unknown) => {
    if (typeof name !== "string" || name.length < 2) return;
    const notifications = await db.collection("notifications").where("jobId", "==", jobId).get();
    for (const { ref, data } of notifications.docs.map((snapshot) => ({ ref: snapshot.ref, data: snapshot.data() }))) {
      if (data.userId !== uid && typeof data.body === "string" && data.body.includes(name)) {
        update(ref, { body: data.body.split(name).join(FORMER_MEMBER) });
      }
    }
  };

  const [owned, worked, chats] = await Promise.all([
    db.collection("jobs").where("employerId", "==", uid).get(),
    db.collection("jobs").where("employeeId", "==", uid).get(),
    db.collection("chats").where("participants", "array-contains", uid).get(),
  ]);

  // Jobs this member posted.
  for (const job of owned.docs) {
    const status = job.data().status;
    await deleteAll(db.collection("notifications").where("jobId", "==", job.id));
    await deleteAll(job.ref.collection("offers"));
    remove(job.ref.collection("private").doc("location"));
    remove(job.ref.collection("private").doc("photos"));
    await deleteFiles(`jobPhotos/${job.id}/`);
    if (status === "accepted" || status === "completed") {
      update(job.ref, {
        employerName: FORMER_MEMBER,
        ...(status === "accepted" ? { status: "cancelled", cancelledAtMs: Date.now() } : {}),
      });
    } else {
      remove(job.ref);
    }
  }

  // Jobs this member was hired for.
  for (const job of worked.docs) {
    const data = job.data();
    await anonymizeNotifications(job.id, data.employeeName);
    await deleteFiles(`jobPhotos/${job.id}/after/${uid}-`);
    const photos = job.ref.collection("private").doc("photos");
    if ((await photos.get()).exists) update(photos, { afterPhotoUrls: [] });
    const unfinished = data.status === "negotiating" || data.status === "accepted";
    if (unfinished && data.paymentStatus !== "paid") {
      const urgent = data.emergency === true;
      update(job.ref, {
        ...Object.fromEntries(CLEARED_MATCH_FIELDS.map((field) => [field, FieldValue.delete()])),
        status: urgent ? "emergency_pending" : "open",
        releasedBy: uid,
        paymentStatus: "pending",
        employerQuoteAccepted: false,
        employeeQuoteAccepted: false,
        ...(urgent ? { emergencyRequestStatus: "declined" } : {}),
      });
    } else {
      update(job.ref, { employeeName: FORMER_MEMBER });
    }
  }

  const offers = await db.collectionGroup("offers").where("providerId", "==", uid).get();
  for (const offer of offers.docs) {
    const jobId = offer.ref.parent.parent?.id;
    if (jobId) await anonymizeNotifications(jobId, offer.data().providerName);
    remove(offer.ref);
  }
  await deleteAll(db.collection("notifications").where("userId", "==", uid));
  await deleteAll(db.collection("emergencyRequests").where("employerId", "==", uid));
  await deleteAll(db.collection("emergencyRequests").where("providerId", "==", uid));
  remove(db.collection("emergencyRateLimits").doc(uid));
  remove(db.collection("emergencyProviderReservations").doc(uid));

  // Conversations stay with the other person, without this member's name.
  for (const chat of chats.docs) {
    const data = chat.data();
    const name = data.participantNames?.[uid];
    const anonymize = (text: unknown) =>
      typeof text === "string" && typeof name === "string" && name.length > 1 ? text.split(name).join(FORMER_MEMBER) : text;
    update(chat.ref, {
      [`participantNames.${uid}`]: FORMER_MEMBER,
      ...(data.lastMessage ? { lastMessage: anonymize(data.lastMessage) } : {}),
    });
    const messages = await chat.ref.collection("messages").get();
    for (const message of messages.docs) {
      const { senderId, kind, text } = message.data();
      // System lines such as "Pat accepted the quote" repeat the name.
      if (senderId === uid || kind === "system") {
        update(message.ref, {
          ...(senderId === uid ? { senderName: FORMER_MEMBER } : {}),
          ...(kind === "system" ? { text: anonymize(text) } : {}),
        });
      }
    }
  }

  // Reviews this member wrote, including the copies shown on profiles.
  for (const collection of ["review", "employerReview"]) {
    const reviews = await db.collectionGroup(collection).where("reviewerId", "==", uid).get();
    for (const review of reviews.docs) {
      update(review.ref, { reviewerName: FORMER_MEMBER });
      const targetUserId = review.data().targetUserId;
      if (typeof targetUserId !== "string") continue;
      for (const profiles of ["users", "publicProfiles"]) {
        const profile = await db.collection(profiles).doc(targetUserId).get();
        const recent = profile.data()?.recentReviews;
        if (!Array.isArray(recent)) continue;
        update(profile.ref, {
          recentReviews: recent.map((item) => (item?.reviewerId === uid ? { ...item, reviewerName: FORMER_MEMBER } : item)),
        });
      }
    }
  }

  // Proof of consent and certifications is kept for a fixed period, then a
  // Firestore TTL policy on `expireAt` removes it.
  const legalRecords = await db.collection("legalRecords").where("uid", "==", uid).get();
  legalRecords.docs.forEach((record) =>
    update(record.ref, { expireAt: new Date(Date.now() + LEGAL_RECORD_RETENTION_MS) }));

  await deleteFiles(`avatars/${uid}-`);
  await writer.close();
  if (failures.length > 0) throw new AggregateError(failures, `Could not finish removing ${failures.length} records`);
}
