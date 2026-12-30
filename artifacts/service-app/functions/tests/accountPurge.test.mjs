// Runs against the Firestore emulator (`pnpm run emulators`); skipped without it.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { purgeMemberContent } from "../lib/accountPurge.js";

const skip = process.env.FIRESTORE_EMULATOR_HOST ? false : "needs FIRESTORE_EMULATOR_HOST";
let app;
let db;
const files = [];
const read = async (path) => (await db.doc(path).get()).data();

before(() => {
  if (skip) return;
  // A project of its own, so it never mixes with data in the running app.
  app = initializeApp({ projectId: "demo-account-purge" }, "purge");
  db = getFirestore(app);
});
after(async () => {
  if (app) await deleteApp(app);
});

const job = (extra) => ({
  title: "Fix door", employerId: "customer", employerName: "Cora Customer", status: "open", paymentStatus: "pending", ...extra,
});

test("deleting an account removes private data and leaves shared records without the name", { skip }, async () => {
  const seed = {
    // "gone" is the member being deleted, once as a customer and once as a provider.
    "jobs/open": job({ employerId: "gone", employerName: "Gina Gone" }),
    "jobs/open/private/location": { address: "1 Main St" },
    "jobs/open/private/photos": { beforePhotoUrls: ["x"] },
    "jobs/open/offers/pro": { providerId: "pro", price: 50 },
    "jobs/finished": job({ employerId: "gone", employerName: "Gina Gone", employeeId: "pro", employeeName: "Pat Pro", status: "completed" }),
    "jobs/finished/private/location": { address: "1 Main St" },
    "jobs/booked": job({ employerId: "gone", employerName: "Gina Gone", employeeId: "pro", status: "accepted" }),
    "jobs/working": job({ employeeId: "gone", employeeName: "Gina Gone", status: "accepted", agreedPrice: 90, proposedPrice: 90, quoteBy: "gone" }),
    "jobs/working/private/photos": { beforePhotoUrls: ["customer"], afterPhotoUrls: ["gone"] },
    "jobs/paid": job({ employeeId: "gone", employeeName: "Gina Gone", status: "completed", paymentStatus: "paid" }),
    "jobs/other": job({}),
    "jobs/other/offers/gone": { providerId: "gone", providerName: "Gina Gone", price: 70 },
    "jobs/other/offers/pro": { providerId: "pro", price: 80 },
    "jobs/paid/employerReview/gone": { reviewerId: "gone", reviewerName: "Gina Gone", targetUserId: "customer", rating: 5 },
    "publicProfiles/customer": { recentReviews: [{ reviewerId: "gone", reviewerName: "Gina Gone" }, { reviewerId: "pro", reviewerName: "Pat Pro" }] },
    "users/customer": { recentReviews: [{ reviewerId: "gone", reviewerName: "Gina Gone" }] },
    "chats/c": { participants: ["customer", "gone"], participantNames: { customer: "Cora Customer", gone: "Gina Gone" }, lastMessage: "Gina Gone accepted" },
    "chats/c/messages/1": { senderId: "gone", senderName: "Gina Gone", kind: "text", text: "Hello" },
    "chats/c/messages/2": { senderId: "customer", senderName: "Cora Customer", kind: "system", text: "Gina Gone accepted the quote" },
    "chats/c/messages/3": { senderId: "customer", senderName: "Cora Customer", kind: "text", text: "Thanks" },
    "notifications/mine": { userId: "gone" },
    "notifications/theirs": { userId: "customer" },
    "notifications/quote": { userId: "customer", jobId: "other", body: "Gina Gone quoted $70." },
    "notifications/hired": { userId: "customer", jobId: "paid", body: "Gina Gone finished." },
    "legalRecords/r": { uid: "gone", kind: "terms" },
  };
  await Promise.all(Object.entries(seed).map(([path, data]) => db.doc(path).set(data)));
  const purge = () => purgeMemberContent(db, async (prefix) => { files.push(prefix); }, "gone");
  await purge();

  for (const path of [
    "jobs/open", "jobs/open/private/location", "jobs/open/private/photos", "jobs/open/offers/pro",
    "jobs/finished/private/location", "jobs/other/offers/gone", "notifications/mine",
  ]) assert.equal(await read(path), undefined, `${path} should be deleted`);

  assert.equal((await read("jobs/finished")).status, "completed");
  assert.equal((await read("jobs/booked")).status, "cancelled");
  const reopened = await read("jobs/working");
  assert.equal(reopened.status, "open");
  assert.equal(reopened.employeeId, undefined);
  assert.equal(reopened.agreedPrice, undefined);
  assert.deepEqual(await read("jobs/working/private/photos"), { beforePhotoUrls: ["customer"], afterPhotoUrls: [] });
  assert.equal((await read("jobs/paid")).employeeName, "Former member");

  // Other people's records survive.
  assert.equal((await read("jobs/other/offers/pro")).price, 80);
  assert.ok(await read("notifications/theirs"));
  assert.equal((await read("notifications/quote")).body, "Former member quoted $70.");
  assert.equal((await read("chats/c/messages/3")).text, "Thanks");
  assert.equal((await read("publicProfiles/customer")).recentReviews[1].reviewerName, "Pat Pro");
  assert.ok((await read("legalRecords/r")).expireAt.toMillis() > Date.now());

  // The name must not survive anywhere.
  for (const path of Object.keys(seed)) {
    assert.doesNotMatch(JSON.stringify((await read(path)) ?? {}), /Gina/, `${path} still contains the name`);
  }
  assert.ok(files.includes("jobPhotos/open/") && files.includes("avatars/gone-"));

  // A retry after a partial run must not fail or undo anything.
  await assert.doesNotReject(purge());
});
