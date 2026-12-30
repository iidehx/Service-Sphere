import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendPasswordResetEmail,
  sendEmailVerification,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  updateProfile as updateAuthProfile,
} from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { EMAIL_VERIFICATION_REQUIRED, getFirebase, isFirebaseConfigured } from '@/lib/firebase';
import { createDemoPasswordCredential, verifyDemoPassword } from '@/lib/demoPassword';
import { hasObjectionableContent, OBJECTIONABLE_CONTENT_MESSAGE } from '@/lib/contentFilter';
import { TERMS_VERSION } from '@/lib/legal';
import { mapPasswordAuthError, validatePassword } from '@/lib/passwordPolicy';
import { clearPushToken } from '@/lib/pushTokens';
import { credentialsError, requiresLicense } from '@/lib/trades';
import {
  AppNotification,
  Chat,
  ChatMessage,
  DemoDb,
  DEMO_STORAGE_KEY,
  EMPTY_JOB_PHOTOS,
  EMPTY_JOB_FIT_FILTERS,
  formatUsd,
  isValidCoarseLocation,
  Job,
  JobFitFilters,
  JobOffer,
  JobPhotos,
  makeSeedDb,
  MAX_JOB_PHOTOS,
  MAX_OFFER_NOTE_LENGTH,
  MAX_SPECIAL_REQUIREMENTS_LENGTH,
  NotificationKind,
  PLATFORM_FEE_RATE,
  PublicProfile,
  QuoteBreakdown,
  quoteTotal,
  Review,
  Role,
  round2,
  SessionUser,
  chatIdForJob,
  toPublicProfile,
  isProfileComplete,
} from './types';

export * from './types';

export type AppMode = 'firebase' | 'demo';
export type GoogleIntent = 'login' | 'register';

export type ProfilePatch = Partial<
  Pick<
    SessionUser,
    'name' | 'workArea' | 'bio' | 'categories' | 'priceRange' | 'companyInfo' | 'avatarUrl' | 'notifyQuotes' | 'availableForWork' | 'emergencyOptIn' | 'availability'
    | 'licenseStatus' | 'licenseNumber' | 'licenseState' | 'insured'
  >
> & { areaCoordinates?: SessionUser['areaCoordinates'] | null };

export type NewJobInput = Pick<
  Job,
  'title' | 'category' | 'details' | 'specialRequirements' | 'priceOffer' | 'scheduledAt' | 'location' | 'areaCoordinates' | 'leaveTimeToEmployee' | 'emergency' | 'sharePhotos'
>;

export type ReviewInput = {
  rating: number;
  communication?: number;
  quality?: number;
  punctuality?: number;
  tags: string[];
  comment?: string;
};

type ServiceAppContextValue = {
  mode: AppMode;
  ready: boolean;
  authBusy: boolean;
  user: SessionUser | null;
  emailVerified: boolean;
  hasPasswordAuth: boolean;
  needsRole: boolean;
  /** Signed in, but has not accepted the current Terms yet. */
  needsTerms: boolean;
  jobs: Job[];
  /** This provider's live quotes, keyed by job id. */
  myOffers: Record<string, JobOffer>;
  jobFitFilters: JobFitFilters;
  setJobFitFilters: (filters: JobFitFilters) => void;
  clearJobFitFilters: () => void;
  chats: Chat[];
  notifications: AppNotification[];
  /** Demo mode only; use useJobOffers. */
  demoOffers: Record<string, JobOffer[]>;
  unreadNotificationCount: number;
  unreadMessageCount: number;
  // Auth
  registerWithEmail: (name: string, email: string, password: string, role: Role, acceptedTerms: boolean) => Promise<string | null>;
  loginWithEmail: (email: string, password: string) => Promise<string | null>;
  loginWithGoogleIdToken: (idToken: string, intent: GoogleIntent) => Promise<string | null>;
  loginWithGooglePopup: (intent: GoogleIntent) => Promise<string | null>;
  completeRoleSelection: (role: Role, acceptedTerms: boolean) => Promise<string | null>;
  acceptTerms: () => Promise<string | null>;
  resetPassword: (email: string) => Promise<string | null>;
  sendVerificationEmail: () => Promise<string | null>;
  refreshEmailVerification: () => Promise<boolean | string>;
  deleteAccount: (password?: string) => Promise<string | null>;
  signOutUser: () => Promise<void>;
  demoSignIn: (role: Role) => Promise<void>;
  // Jobs
  addJob: (input: NewJobInput) => Promise<{ error?: string; jobId?: string }>;
  updateJobSpecialRequirements: (jobId: string, value: string) => Promise<string | null>;
  /** Stores the optional precise address in the job's participant-restricted subdocument. */
  setJobExactAddress: (jobId: string, address: string) => Promise<string | null>;
  /** Returns null if unset, or if the caller isn't an authorized participant. */
  getJobExactAddress: (jobId: string) => Promise<string | null>;
  /** Returns empty photo lists if none are set, or if the caller isn't an authorized participant. */
  getJobPhotos: (jobId: string) => Promise<JobPhotos>;
  /** Employer-only: uploads and appends "before" photos, capped at MAX_JOB_PHOTOS. */
  addBeforePhotos: (jobId: string, localUris: string[]) => Promise<string | null>;
  /** Assigned-provider-only, once accepted: uploads and appends "after" photos, capped at MAX_JOB_PHOTOS. */
  addAfterPhotos: (jobId: string, localUris: string[]) => Promise<string | null>;
  /** Provider: sends or updates their private quote on an open job. */
  submitOffer: (jobId: string, breakdown: QuoteBreakdown, note: string) => Promise<string | null>;
  withdrawOffer: (jobId: string) => Promise<string | null>;
  /** Customer: accepts one provider's quote, which confirms the job. */
  hireProvider: (jobId: string, offer: JobOffer) => Promise<{ chatId?: string; error?: string }>;
  /** Either side: ends an unpaid match and puts the job back on the open list. */
  releaseJob: (jobId: string) => Promise<string | null>;
  cancelJob: (jobId: string) => Promise<string | null>;
  requestEmergencyMatch: (jobId: string) => Promise<string | null>;
  respondToEmergencyRequest: (jobId: string, response: 'accept' | 'decline') => Promise<{ chatId?: string; error?: string }>;
  toggleSaved: (jobId: string) => Promise<void>;
  toggleSavedProvider: (providerId: string) => Promise<void>;
  proposeQuote: (jobId: string, breakdown: QuoteBreakdown) => Promise<string | null>;
  acceptQuote: (jobId: string) => Promise<string | null>;
  declineQuote: (jobId: string) => Promise<string | null>;
  updatePayment: (jobId: string, status: 'paid' | 'refunded') => Promise<string | null>;
  completeJob: (jobId: string) => Promise<string | null>;
  submitReview: (jobId: string, input: ReviewInput) => Promise<string | null>;
  // Chat
  sendMessage: (chatId: string, text: string) => Promise<string | null>;
  markChatRead: (chatId: string) => void;
  // People
  getUserProfile: (userId: string) => Promise<PublicProfile | null>;
  searchProviders: (params: { name?: string; category?: string; workArea?: string }) => Promise<PublicProfile[]>;
  startDirectChat: (providerId: string) => Promise<{ chatId?: string; error?: string }>;
  reportUser: (input: { userId: string; jobId?: string; reason: string; message: string }) => Promise<string | null>;
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  // Notifications & profile
  markNotificationsRead: () => Promise<void>;
  updateProfile: (patch: ProfilePatch) => Promise<string | null>;
  saveAvatar: (localUri: string) => Promise<string | null>;
};

export const ServiceAppContext = createContext<ServiceAppContextValue | null>(null);

// ---------------------------------------------------------------------------
// Firestore document mappers (defensive defaults so partial docs never crash)
// ---------------------------------------------------------------------------

function mapUser(id: string, d: any): SessionUser {
  return {
    id,
    name: d?.name ?? 'User',
    email: d?.email ?? '',
    role: d?.role === 'provider' ? 'provider' : 'employer',
    workArea: d?.workArea ?? '',
    areaCoordinates: d?.areaCoordinates ?? undefined,
    categories: Array.isArray(d?.categories) ? d.categories : [],
    priceRange: d?.priceRange ?? '',
    companyInfo: d?.companyInfo ?? '',
    bio: d?.bio ?? '',
    avatarUrl: d?.avatarUrl ?? '',
    ratingAvg: typeof d?.ratingAvg === 'number' ? d.ratingAvg : 0,
    ratingCount: typeof d?.ratingCount === 'number' ? d.ratingCount : 0,
    recentReviews: Array.isArray(d?.recentReviews) ? d.recentReviews : [],
    savedJobIds: Array.isArray(d?.savedJobIds) ? d.savedJobIds : [],
    savedProviderIds: Array.isArray(d?.savedProviderIds) ? d.savedProviderIds : [],
    blockedUserIds: Array.isArray(d?.blockedUserIds) ? d.blockedUserIds : [],
    notifyQuotes: d?.notifyQuotes !== false,
    verified: Boolean(d?.verified),
    availableForWork: d?.availableForWork !== false,
    emergencyOptIn: Boolean(d?.emergencyOptIn),
    availabilityUpdatedAtMs: typeof d?.availabilityUpdatedAtMs === 'number' ? d.availabilityUpdatedAtMs : undefined,
    availabilityTimezoneOffsetMinutes: typeof d?.availabilityTimezoneOffsetMinutes === 'number' ? d.availabilityTimezoneOffsetMinutes : undefined,
    availability: d?.availability ?? '',
    licenseStatus: d?.licenseStatus === 'licensed' || d?.licenseStatus === 'unlicensed' ? d.licenseStatus : undefined,
    licenseNumber: typeof d?.licenseNumber === 'string' ? d.licenseNumber : undefined,
    licenseState: typeof d?.licenseState === 'string' ? d.licenseState : undefined,
    insured: typeof d?.insured === 'boolean' ? d.insured : undefined,
    credentialsCertifiedAtMs: typeof d?.credentialsCertifiedAtMs === 'number' ? d.credentialsCertifiedAtMs : undefined,
    termsVersion: typeof d?.termsVersion === 'string' ? d.termsVersion : undefined,
    termsAcceptedAtMs: typeof d?.termsAcceptedAtMs === 'number' ? d.termsAcceptedAtMs : undefined,
    createdAtMs: typeof d?.createdAtMs === 'number' ? d.createdAtMs : Date.now(),
  };
}

function mapOffer(id: string, d: any): JobOffer {
  const amount = (value: unknown) => (typeof value === 'number' ? value : 0);
  return {
    id,
    jobId: d?.jobId ?? '',
    providerId: d?.providerId ?? id,
    providerName: d?.providerName ?? 'Provider',
    price: amount(d?.price),
    breakdown: {
      labor: amount(d?.breakdown?.labor),
      materials: amount(d?.breakdown?.materials),
      expectedHours: amount(d?.breakdown?.expectedHours),
      extraFees: amount(d?.breakdown?.extraFees),
    },
    note: typeof d?.note === 'string' ? d.note : '',
    createdAtMs: amount(d?.createdAtMs),
    updatedAtMs: amount(d?.updatedAtMs),
  };
}

function mapJob(id: string, d: any): Job {
  return {
    id,
    title: d?.title ?? 'Untitled job',
    category: d?.category ?? 'Other',
    details: d?.details ?? '',
    specialRequirements: typeof d?.specialRequirements === 'string' ? d.specialRequirements : '',
    priceOffer: typeof d?.priceOffer === 'number' ? d.priceOffer : 0,
    employerId: d?.employerId ?? '',
    employerName: d?.employerName ?? 'Customer',
    employeeId: d?.employeeId ?? undefined,
    employeeName: d?.employeeName ?? undefined,
    status: ['open', 'emergency_pending', 'negotiating', 'accepted', 'completed', 'cancelled'].includes(d?.status) ? d.status : 'open',
    scheduledAt: d?.scheduledAt ?? '',
    // Legacy jobs created before this field existed have no location at all —
    // default to '' so every surface can safely treat it as "not provided".
    location: typeof d?.location === 'string' ? d.location : '',
    areaCoordinates: d?.areaCoordinates ?? undefined,
    leaveTimeToEmployee: Boolean(d?.leaveTimeToEmployee),
    emergency: Boolean(d?.emergency),
    emergencyRequestStatus: ['pending', 'accepted', 'declined', 'expired', 'no_match'].includes(d?.emergencyRequestStatus) ? d.emergencyRequestStatus : undefined,
    emergencyRequestedProviderId: typeof d?.emergencyRequestedProviderId === 'string' ? d.emergencyRequestedProviderId : undefined,
    emergencyRequestExpiresAtMs: typeof d?.emergencyRequestExpiresAtMs === 'number' ? d.emergencyRequestExpiresAtMs : undefined,
    proposedPrice: typeof d?.proposedPrice === 'number' ? d.proposedPrice : undefined,
    quoteBreakdown: d?.quoteBreakdown ?? undefined,
    quoteBy: d?.quoteBy ?? undefined,
    employerQuoteAccepted: Boolean(d?.employerQuoteAccepted),
    employeeQuoteAccepted: Boolean(d?.employeeQuoteAccepted),
    agreedPrice: typeof d?.agreedPrice === 'number' ? d.agreedPrice : undefined,
    platformFee: typeof d?.platformFee === 'number' ? d.platformFee : undefined,
    paymentStatus: ['pending', 'paid', 'refunded'].includes(d?.paymentStatus) ? d.paymentStatus : 'pending',
    reviewedBy: Array.isArray(d?.reviewedBy) ? d.reviewedBy : [],
    createdAtMs: typeof d?.createdAtMs === 'number' ? d.createdAtMs : Date.now(),
    offerCount: typeof d?.offerCount === 'number' ? d.offerCount : 0,
    sharePhotos: Boolean(d?.sharePhotos),
    releasedBy: typeof d?.releasedBy === 'string' ? d.releasedBy : undefined,
    cancelledAtMs: typeof d?.cancelledAtMs === 'number' ? d.cancelledAtMs : undefined,
  };
}

function mapChat(id: string, d: any): Chat {
  return {
    id,
    jobId: d?.jobId ?? '',
    jobTitle: d?.jobTitle ?? 'Job',
    participants: Array.isArray(d?.participants) ? d.participants : [],
    participantNames: d?.participantNames ?? {},
    lastMessage: d?.lastMessage ?? '',
    lastMessageAtMs: typeof d?.lastMessageAtMs === 'number' ? d.lastMessageAtMs : 0,
    lastSenderId: d?.lastSenderId ?? undefined,
    lastReadAt: d?.lastReadAt ?? {},
    createdAtMs: typeof d?.createdAtMs === 'number' ? d.createdAtMs : Date.now(),
  };
}

function mapNotif(id: string, d: any): AppNotification {
  return {
    id,
    userId: d?.userId ?? '',
    kind: d?.kind ?? 'system',
    title: d?.title ?? '',
    body: d?.body ?? '',
    jobId: d?.jobId ?? undefined,
    chatId: d?.chatId ?? undefined,
    read: Boolean(d?.read),
    createdAtMs: typeof d?.createdAtMs === 'number' ? d.createdAtMs : Date.now(),
  };
}

function hasUsableAreaCoordinates(value: SessionUser['areaCoordinates']): boolean {
  return Boolean(
    value
      && Number.isInteger(value.latE2)
      && Number.isInteger(value.lngE2)
      && value.latE2 >= -9000
      && value.latE2 <= 9000
      && value.lngE2 >= -18000
      && value.lngE2 <= 18000,
  );
}

function mapMessage(id: string, d: any): ChatMessage {
  return {
    id,
    senderId: d?.senderId ?? '',
    senderName: d?.senderName ?? '',
    text: d?.text ?? '',
    kind: ['text', 'system', 'quote'].includes(d?.kind) ? d.kind : 'text',
    createdAtMs: typeof d?.createdAtMs === 'number' ? d.createdAtMs : Date.now(),
  };
}

function friendlyError(e: any): string {
  const code: string = e?.code ?? '';
  if (code.includes('email-already-in-use')) return 'An account with this email already exists.';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found'))
    return 'Incorrect email or password.';
  if (code.includes('invalid-email')) return 'That email address looks invalid.';
  const passwordError = mapPasswordAuthError(e);
  if (passwordError) return passwordError;
  if (code.includes('operation-not-allowed')) return 'Email sign-up is not available right now. Please try again later.';
  if (code.includes('quota-exceeded')) return 'Email delivery is temporarily unavailable. Please try again later.';
  if (code.includes('too-many-requests')) return 'Too many attempts. Please wait a few minutes and try again.';
  if (code.includes('network-request-failed')) return 'Network error. Check your connection and try again.';
  if (code.includes('permission-denied')) return 'That could not be saved. It may have just changed, or it is not available to your account. Refresh and try again.';
  if (code.includes('unavailable')) return 'The service is temporarily unreachable. Try again shortly.';
  const message = typeof e?.message === 'string' ? e.message.replace(/^Firebase:\s*/, '') : '';
  return message || 'Something went wrong. Please try again.';
}

function newUserDoc(name: string, email: string, role: Role, acceptedTerms: boolean) {
  return {
    ...(acceptedTerms ? { termsVersion: TERMS_VERSION, termsAcceptedAtMs: Date.now() } : {}),
    name: name.trim() || 'New user',
    email: email.trim().toLowerCase(),
    role,
    workArea: '',
    categories: [],
    priceRange: '',
    companyInfo: '',
    bio: '',
    avatarUrl: '',
    ratingAvg: 0,
    ratingCount: 0,
    recentReviews: [],
    savedJobIds: [],
    savedProviderIds: [],
    blockedUserIds: [],
    notifyQuotes: true,
    verified: false,
    availableForWork: true,
    emergencyOptIn: false,
    availabilityUpdatedAtMs: Date.now(),
    availabilityTimezoneOffsetMinutes: new Date().getTimezoneOffset(),
    availability: '',
    createdAtMs: Date.now(),
  };
}

function publicProfileDoc(user: Omit<SessionUser, 'id'> | SessionUser) {
  return {
    name: user.name,
    role: user.role,
    workArea: user.workArea,
    ...(user.areaCoordinates ? { areaCoordinates: user.areaCoordinates } : {}),
    categories: user.categories,
    priceRange: user.priceRange ?? '',
    companyInfo: user.companyInfo ?? '',
    bio: user.bio ?? '',
    avatarUrl: user.avatarUrl ?? '',
    ratingAvg: user.ratingAvg,
    ratingCount: user.ratingCount,
    recentReviews: user.recentReviews,
    verified: Boolean(user.verified),
    availableForWork: user.availableForWork !== false,
    emergencyOptIn: Boolean(user.emergencyOptIn),
    ...(user.availabilityUpdatedAtMs !== undefined ? { availabilityUpdatedAtMs: user.availabilityUpdatedAtMs } : {}),
    ...(user.availabilityTimezoneOffsetMinutes !== undefined
      ? { availabilityTimezoneOffsetMinutes: user.availabilityTimezoneOffsetMinutes }
      : {}),
    availability: user.availability ?? '',
    ...(user.licenseStatus ? { licenseStatus: user.licenseStatus } : {}),
    ...(user.licenseNumber !== undefined ? { licenseNumber: user.licenseNumber } : {}),
    ...(user.licenseState !== undefined ? { licenseState: user.licenseState } : {}),
    ...(user.insured !== undefined ? { insured: user.insured } : {}),
    ...(user.credentialsCertifiedAtMs !== undefined ? { credentialsCertifiedAtMs: user.credentialsCertifiedAtMs } : {}),
    createdAtMs: user.createdAtMs,
  };
}

const rid = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10_000)}`;

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function ServiceAppProvider({ children }: { children: ReactNode }) {
  const mode: AppMode = isFirebaseConfigured ? 'firebase' : 'demo';

  // Demo-mode local database
  const [demoDb, setDemoDb] = useState<DemoDb | null>(null);

  // Firebase-mode state
  const [authUid, setAuthUid] = useState<string | null>(null);
  const [fbUser, setFbUser] = useState<SessionUser | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean>(
    mode === 'demo' || !EMAIL_VERIFICATION_REQUIRED,
  );
  const [hasPasswordAuth, setHasPasswordAuth] = useState(false);
  const [fbJobs, setFbJobs] = useState<Job[]>([]);
  const [fbMyOffers, setFbMyOffers] = useState<Record<string, JobOffer>>({});
  const [fbChats, setFbChats] = useState<Chat[]>([]);
  const [fbNotifs, setFbNotifs] = useState<AppNotification[]>([]);

  const [needsRole, setNeedsRole] = useState(false);
  const [ready, setReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [jobFitFilters, setJobFitFilters] = useState<JobFitFilters>(EMPTY_JOB_FIT_FILTERS);
  const [jobFitFiltersOwnerId, setJobFitFiltersOwnerId] = useState<string | null>(null);

  const googleIntent = useRef<GoogleIntent | null>(null);
  const docWriteInFlight = useRef(false);
  const accountDeletionInFlight = useRef(false);

  // Durable, server-timestamped evidence of what the member agreed to.
  const legalRecord = (uid: string, kind: 'terms' | 'credentials', details: Record<string, unknown>) => ({
    uid,
    kind,
    version: TERMS_VERSION,
    details,
    createdAt: serverTimestamp(),
  });

  const writeNewUserDocs = async (
    db: ReturnType<typeof getFirebase>['db'],
    userId: string,
    profile: ReturnType<typeof newUserDoc>,
  ) => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', userId), profile);
    batch.set(doc(db, 'publicProfiles', userId), publicProfileDoc(profile));
    if (profile.termsVersion) batch.set(doc(collection(db, 'legalRecords')), legalRecord(userId, 'terms', {}));
    await batch.commit();
  };

  const syncPublicProfile = async (userId: string, profile: SessionUser) => {
    const { db } = getFirebase();
    await setDoc(doc(db, 'publicProfiles', userId), publicProfileDoc(profile), { merge: true });
  };

  // ---- Demo boot & persistence -------------------------------------------
  useEffect(() => {
    if (mode !== 'demo') return;
    AsyncStorage.getItem(DEMO_STORAGE_KEY)
      .then((saved) => {
        if (saved) {
          try {
            const parsed = JSON.parse(saved) as DemoDb;
            if (parsed && parsed.users && Array.isArray(parsed.jobs)) {
              setDemoDb({ ...parsed, jobPrivateLocations: parsed.jobPrivateLocations ?? {}, offers: parsed.offers ?? {} });
              return;
            }
          } catch {
            // fall through to fresh seed
          }
        }
        setDemoDb(makeSeedDb());
      })
      .finally(() => setReady(true));
  }, [mode]);

  useEffect(() => {
    if (mode === 'demo' && ready && demoDb) {
      AsyncStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoDb)).catch(() => undefined);
    }
  }, [mode, ready, demoDb]);

  // ---- Firebase auth listener ---------------------------------------------
  useEffect(() => {
    if (mode !== 'firebase') return;
    const { auth } = getFirebase();
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u) {
        setAuthUid(u.uid);
        setEmailVerified(!EMAIL_VERIFICATION_REQUIRED || Boolean(u.emailVerified));
        setHasPasswordAuth(u.providerData.some((provider) => provider.providerId === 'password'));
      } else {
        accountDeletionInFlight.current = false;
        setAuthUid(null);
        setEmailVerified(!EMAIL_VERIFICATION_REQUIRED);
        setHasPasswordAuth(false);
        setFbUser(null);
        setFbJobs([]);
        setFbMyOffers({});
        setFbChats([]);
        setFbNotifs([]);
        setNeedsRole(false);
        googleIntent.current = null;
        setReady(true);
      }
    });
    return unsub;
  }, [mode]);

  // ---- Firebase user document subscription --------------------------------
  useEffect(() => {
    if (mode !== 'firebase' || !authUid) return;
    const { db, auth } = getFirebase();
    const unsub = onSnapshot(
      doc(db, 'users', authUid),
      async (snap) => {
        if (snap.exists()) {
          const profile = mapUser(snap.id, snap.data());
          setFbUser(profile);
          // Legacy accounts receive a safe public profile on their next login.
          // It contains no email, saved items, blocks, or notification settings.
          syncPublicProfile(authUid, profile).catch(() => undefined);
          setNeedsRole(false);
          googleIntent.current = null;
          setReady(true);
        } else if (!docWriteInFlight.current && !accountDeletionInFlight.current) {
          if (googleIntent.current === 'register') {
            // First Google sign-up: ask which role they want before creating the doc.
            setNeedsRole(true);
            setReady(true);
          } else {
            // Google login (or restored session) without a profile: default
            // customer account. The Terms gate runs before anything else.
            docWriteInFlight.current = true;
            try {
              const u = auth.currentUser;
              await writeNewUserDocs(db, authUid, newUserDoc(u?.displayName ?? 'New user', u?.email ?? '', 'employer', false));
            } catch {
              setReady(true);
            } finally {
              docWriteInFlight.current = false;
            }
          }
        }
      },
      () => setReady(true),
    );
    return unsub;
  }, [mode, authUid]);

  // ---- Firebase job subscriptions ------------------------------------------
  // Employer privacy: which jobs are ever loaded onto the device is scoped by
  // role, not just filtered in the UI, so the query itself mirrors
  // firestore.rules `jobs/{jobId}` read access:
  //   - Employers only ever fetch jobs they own (any status) — never another
  //     employer's job, including for the job-detail route, since a job not
  //     in this list simply never reaches local state.
  //   - Providers fetch the open marketplace plus jobs they are a
  //     participant in (claimed/negotiating, accepted, or completed),
  //     merged into one list.
  // Mirrors isComplete() in firestore.rules: no marketplace data until the
  // member has accepted the Terms and finished their profile.
  const fbProfileComplete = Boolean(fbUser && fbUser.termsVersion && isProfileComplete(fbUser));

  useEffect(() => {
    if (mode !== 'firebase' || !authUid || !fbUser) return;
    if (!fbProfileComplete) {
      setFbJobs([]);
      return;
    }
    const { db } = getFirebase();
    const unsubs: Array<() => void> = [];

    if (fbUser.role === 'employer') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'jobs'), where('employerId', '==', authUid)),
          (snap) => setFbJobs(snap.docs.map((d) => mapJob(d.id, d.data()))),
          () => undefined,
        ),
      );
    } else {
      const openJobs = new Map<string, Job>();
      const myJobs = new Map<string, Job>();
      const requestedJobs = new Map<string, Job>();
      const publish = () => setFbJobs([...openJobs.values(), ...myJobs.values(), ...requestedJobs.values()].filter(
        (j, i, arr) => arr.findIndex((other) => other.id === j.id) === i,
      ));
      unsubs.push(
        onSnapshot(
          query(collection(db, 'jobs'), where('status', '==', 'open'), limit(200)),
          (snap) => {
            openJobs.clear();
            snap.docs.forEach((d) => openJobs.set(d.id, mapJob(d.id, d.data())));
            publish();
          },
          () => undefined,
        ),
        onSnapshot(
          query(collection(db, 'jobs'), where('employeeId', '==', authUid)),
          (snap) => {
            myJobs.clear();
            snap.docs.forEach((d) => myJobs.set(d.id, mapJob(d.id, d.data())));
            publish();
          },
          () => undefined,
        ),
        onSnapshot(
          query(
            collection(db, 'jobs'),
            where('emergencyRequestedProviderId', '==', authUid),
            where('emergencyRequestStatus', '==', 'pending'),
          ),
          (snap) => {
            requestedJobs.clear();
            snap.docs.forEach((d) => requestedJobs.set(d.id, mapJob(d.id, d.data())));
            publish();
          },
          () => undefined,
        ),
        onSnapshot(
          query(collectionGroup(db, 'offers'), where('providerId', '==', authUid)),
          (snap) => setFbMyOffers(Object.fromEntries(
            snap.docs.map((d) => mapOffer(d.id, d.data())).map((offer) => [offer.jobId, offer]),
          )),
          () => undefined,
        ),
      );
    }

    return () => unsubs.forEach((unsub) => unsub());
  }, [mode, authUid, fbProfileComplete, fbUser?.role]);

  // ---- Firebase chat & notification subscriptions --------------------------
  useEffect(() => {
    if (mode !== 'firebase' || !authUid) return;
    const { db } = getFirebase();
    let unsubChats: () => void = () => {};
    if (fbProfileComplete) {
      unsubChats = onSnapshot(
        query(collection(db, 'chats'), where('participants', 'array-contains', authUid)),
        (snap) => setFbChats(snap.docs.map((d) => mapChat(d.id, d.data()))),
        () => undefined,
      );
    } else {
      setFbChats([]);
    }
    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', authUid), limit(100)),
      (snap) => setFbNotifs(snap.docs.map((d) => mapNotif(d.id, d.data()))),
      () => undefined,
    );
    return () => {
      unsubChats();
      unsubNotifs();
    };
  }, [mode, authUid, fbProfileComplete]);

  // ---- Derived state -------------------------------------------------------
  const user: SessionUser | null = useMemo(() => {
    if (mode === 'firebase') return fbUser;
    if (!demoDb?.sessionUserId) return null;
    const record = demoDb.users[demoDb.sessionUserId];
    if (!record) return null;
    const { password: _pw, ...rest } = record;
    return rest;
  }, [mode, fbUser, demoDb]);

  useEffect(() => {
    if (!user || user.role !== 'provider') {
      setJobFitFilters(EMPTY_JOB_FIT_FILTERS);
      setJobFitFiltersOwnerId(null);
      return;
    }
    setJobFitFilters(EMPTY_JOB_FIT_FILTERS);
    setJobFitFiltersOwnerId(null);
    let cancelled = false;
    AsyncStorage.getItem(`@service-app-job-fit:${user.id}`)
      .then((saved) => {
        if (cancelled) return;
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<JobFitFilters>;
          setJobFitFilters({
            category: typeof parsed.category === 'string' ? parsed.category : null,
            maxDistanceMiles:
              hasUsableAreaCoordinates(user.areaCoordinates) && typeof parsed.maxDistanceMiles === 'number'
                ? parsed.maxDistanceMiles
                : null,
            workTimeFit: parsed.workTimeFit === true,
            criteria: parsed.criteria && typeof parsed.criteria === 'object' ? parsed.criteria : {},
          });
        } else {
          setJobFitFilters(EMPTY_JOB_FIT_FILTERS);
        }
      })
      .catch(() => {
        if (!cancelled) setJobFitFilters(EMPTY_JOB_FIT_FILTERS);
      })
      .finally(() => {
        if (!cancelled) setJobFitFiltersOwnerId(user.id);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.role, user?.areaCoordinates?.latE2, user?.areaCoordinates?.lngE2]);

  useEffect(() => {
    if (!user || user.role !== 'provider' || jobFitFiltersOwnerId !== user.id) return;
    AsyncStorage.setItem(`@service-app-job-fit:${user.id}`, JSON.stringify(jobFitFilters)).catch(() => undefined);
  }, [jobFitFilters, jobFitFiltersOwnerId, user?.id, user?.role]);

  const jobs: Job[] = useMemo(() => {
    const list = mode === 'firebase'
      ? fbJobs
      : (demoDb?.jobs ?? []).map((job) => ({
          ...job,
          specialRequirements: typeof job.specialRequirements === 'string' ? job.specialRequirements : '',
        }));
    return [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [mode, fbJobs, demoDb]);

  const myOffers: Record<string, JobOffer> = useMemo(() => {
    if (mode === 'firebase') return fbMyOffers;
    if (!user) return {};
    return Object.fromEntries(
      Object.values(demoDb?.offers ?? {}).flat().filter((offer) => offer.providerId === user.id).map((offer) => [offer.jobId, offer]),
    );
  }, [mode, fbMyOffers, demoDb, user]);

  const chats: Chat[] = useMemo(() => {
    const list = mode === 'firebase' ? fbChats : user ? (demoDb?.chats ?? []).filter((c) => c.participants.includes(user.id)) : [];
    return [...list].sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
  }, [mode, fbChats, demoDb, user]);

  const notifications: AppNotification[] = useMemo(() => {
    const list = mode === 'firebase' ? fbNotifs : user ? (demoDb?.notifications ?? []).filter((n) => n.userId === user.id) : [];
    const filtered = user && !user.notifyQuotes ? list.filter((n) => n.kind !== 'quote') : list;
    return [...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [mode, fbNotifs, demoDb, user]);

  const unreadNotificationCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const unreadMessageCount = useMemo(() => {
    if (!user) return 0;
    return chats.filter(
      (c) => c.lastMessageAtMs > (c.lastReadAt[user.id] ?? 0) && c.lastSenderId !== user.id && c.lastSenderId,
    ).length;
  }, [chats, user]);

  const updateDemo = (fn: (d: DemoDb) => DemoDb) => setDemoDb((prev) => (prev ? fn(prev) : prev));

  // Conversations are per customer/provider pair, so a job that changes
  // provider never exposes the first provider's messages to the next one.
  // Older jobs used one chat per job; those are still found here.
  const jobChatId = (job: Job) =>
    chats.find((c) => c.jobId === job.id && (!job.employeeId || c.participants.includes(job.employeeId)))?.id
    ?? chatIdForJob(job.id, job.employeeId ?? '');

  const demoNotify = (
    d: DemoDb,
    userId: string,
    kind: NotificationKind,
    title: string,
    body: string,
    jobId?: string,
    chatId?: string,
  ): DemoDb => ({
    ...d,
    notifications: [
      { id: rid('n'), userId, kind, title, body, jobId, chatId, read: false, createdAtMs: Date.now() },
      ...d.notifications,
    ],
  });

  const fbNotify = async (
    userId: string,
    kind: NotificationKind,
    title: string,
    body: string,
    jobId?: string,
    chatId?: string,
  ) => {
    try {
      const { db } = getFirebase();
      await addDoc(collection(db, 'notifications'), {
        userId,
        kind,
        title,
        body,
        ...(jobId ? { jobId } : {}),
        ...(chatId ? { chatId } : {}),
        read: false,
        createdAtMs: Date.now(),
      });
    } catch {
      // Notifications are best-effort; never block the main action.
    }
  };

  // Push notifications for job lifecycle events are sent by the
  // `sendJobPushNotifications` Cloud Function, which derives them from the job
  // document's own state changes — the client never asks for a push directly.

  // ---- Auth operations ------------------------------------------------------
  const registerWithEmail = async (name: string, email: string, password: string, role: Role, acceptedTerms: boolean) => {
    if (!acceptedTerms) return 'Confirm you are 18 or older and accept the Terms to continue.';
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) return 'Please enter your full name (at least 2 characters).';
    if (hasObjectionableContent(cleanName)) return OBJECTIONABLE_CONTENT_MESSAGE;
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.isValid) return passwordValidation.message;

    if (mode === 'demo') {
      const exists = Object.values(demoDb?.users ?? {}).some((u) => u.email.toLowerCase() === cleanEmail);
      if (exists) return 'An account with this email already exists.';
      const id = rid('user');
      const passwordCredential = createDemoPasswordCredential(password);
      updateDemo((d) => ({
        ...d,
        users: {
          ...d.users,
          [id]: {
            ...newUserDoc(cleanName, cleanEmail, role, true),
            id,
            ...passwordCredential,
          },
        },
        sessionUserId: id,
      }));
      return null;
    }

    setAuthBusy(true);
    docWriteInFlight.current = true;
    try {
      const { auth, db } = getFirebase();
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      try {
        await updateAuthProfile(cred.user, { displayName: cleanName });
      } catch {
        // Display name is cosmetic; continue.
      }
      await writeNewUserDocs(db, cred.user.uid, newUserDoc(cleanName, cleanEmail, role, true));
      await sendEmailVerification(cred.user);
      setEmailVerified(false);
      return null;
    } catch (e) {
      return friendlyError(e);
    } finally {
      docWriteInFlight.current = false;
      setAuthBusy(false);
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (mode === 'demo') {
      const record = Object.values(demoDb?.users ?? {}).find((u) => u.email.toLowerCase() === cleanEmail);
      if (!record || !verifyDemoPassword(password, record)) return 'Incorrect email or password.';
      updateDemo((d) => ({ ...d, sessionUserId: record.id }));
      return null;
    }
    setAuthBusy(true);
    try {
      const { auth } = getFirebase();
      await signInWithEmailAndPassword(auth, cleanEmail, password);
      return null;
    } catch (e) {
      return friendlyError(e);
    } finally {
      setAuthBusy(false);
    }
  };

  const loginWithGoogleIdToken = async (idToken: string, intent: GoogleIntent) => {
    if (mode === 'demo') return 'Google sign-in becomes available once Firebase is connected.';
    setAuthBusy(true);
    googleIntent.current = intent;
    try {
      const { auth } = getFirebase();
      await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
      return null;
    } catch (e) {
      googleIntent.current = null;
      return friendlyError(e);
    } finally {
      setAuthBusy(false);
    }
  };

  // Web-only: uses Firebase signInWithPopup which handles the OAuth redirect
  // internally (no redirect URI configuration needed in Google Cloud Console).
  const loginWithGooglePopup = async (intent: GoogleIntent) => {
    if (mode === 'demo') return 'Google sign-in becomes available once Firebase is connected.';
    setAuthBusy(true);
    googleIntent.current = intent;
    try {
      const { auth } = getFirebase();
      await signInWithPopup(auth, new GoogleAuthProvider());
      return null;
    } catch (e) {
      googleIntent.current = null;
      return friendlyError(e);
    } finally {
      setAuthBusy(false);
    }
  };

  const completeRoleSelection = async (role: Role, acceptedTerms: boolean) => {
    if (!acceptedTerms) return 'Confirm you are 18 or older and accept the Terms to continue.';
    if (mode === 'demo') return null;
    const { auth, db } = getFirebase();
    const u = auth.currentUser;
    if (!u) return 'Your session expired. Please sign in again.';
    docWriteInFlight.current = true;
    try {
      await writeNewUserDocs(db, u.uid, newUserDoc(u.displayName ?? 'New user', u.email ?? '', role, true));
      googleIntent.current = null;
      setNeedsRole(false);
      return null;
    } catch (e) {
      return friendlyError(e);
    } finally {
      docWriteInFlight.current = false;
    }
  };

  const acceptTerms = async () => {
    if (!user) return 'Please sign in first.';
    const accepted = { termsVersion: TERMS_VERSION, termsAcceptedAtMs: Date.now() };
    if (mode === 'demo') {
      updateDemo((d) => ({ ...d, users: { ...d.users, [user.id]: { ...d.users[user.id], ...accepted } } }));
      return null;
    }
    try {
      const { db } = getFirebase();
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', user.id), accepted);
      batch.set(doc(collection(db, 'legalRecords')), legalRecord(user.id, 'terms', {}));
      await batch.commit();
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const resetPassword = async (email: string) => {
    if (mode === 'demo') return 'Password reset becomes available once Firebase is connected.';
    try {
      const { auth } = getFirebase();
      await sendPasswordResetEmail(auth, email.trim().toLowerCase());
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const sendVerificationEmail = async () => {
    if (mode === 'demo') return 'Email verification is available when Firebase is connected.';
    try {
      const { auth } = getFirebase();
      const currentUser = auth.currentUser;
      if (!currentUser) return 'Your session expired. Please sign in again.';
      await sendEmailVerification(currentUser);
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const refreshEmailVerification = async () => {
    if (mode === 'demo') return true;
    try {
      const { auth } = getFirebase();
      const currentUser = auth.currentUser;
      if (!currentUser) return 'Your session expired. Please sign in again.';
      await reload(currentUser);
      // Firestore rules read the verified-email claim from the ID token, not
      // the reloaded user object. Refresh it before routing into the app.
      await currentUser.getIdToken(true);
      const verified = !EMAIL_VERIFICATION_REQUIRED || Boolean(currentUser.emailVerified);
      setEmailVerified(verified);
      return verified;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const deleteAccount = async (password?: string) => {
    if (!user) return 'Please sign in first.';
    if (mode === 'demo') {
      updateDemo((d) => {
        const users = { ...d.users };
        delete users[user.id];
        return { ...d, users, sessionUserId: null };
      });
      return null;
    }

    setAuthBusy(true);
    try {
      const { app, auth } = getFirebase();
      const currentUser = auth.currentUser;
      if (!currentUser) return 'Your session expired. Please sign in again.';

      const usesPassword = currentUser.providerData.some((provider) => provider.providerId === 'password');
      if (usesPassword) {
        if (!password) return 'Enter your current password to delete this account.';
        if (!currentUser.email) return 'Your account does not have an email address for re-authentication.';
        await reauthenticateWithCredential(
          currentUser,
          EmailAuthProvider.credential(currentUser.email, password),
        );
      }
      // Force a fresh ID token after re-authentication so the server can
      // enforce its short recent-login window for every provider.
      await currentUser.getIdToken(true);

      const removeAccount = httpsCallable<{ ok?: boolean }, { ok: boolean }>(
        getFunctions(app),
        'deleteAccount',
      );
      // Keep the profile listener from recreating a document while the
      // callable is removing it. If Auth deletion fails, the user remains
      // authenticated and can retry this same action safely.
      accountDeletionInFlight.current = true;
      await removeAccount();
      await fbSignOut(auth);
      return null;
    } catch (e) {
      const code = String((e as { code?: unknown })?.code ?? '');
      if (code.includes('functions/not-found') || code.includes('functions/unavailable')) {
        return 'Account deletion is not available yet. Publish the Firebase Functions update, then try again.';
      }
      if (code.includes('requires-recent-login')) {
        return 'For your security, sign out and sign in again before deleting your account.';
      }
      if (code.includes('failed-precondition')) {
        return 'For your security, sign out and sign in again before deleting your account.';
      }
      if (code.includes('wrong-password') || code.includes('invalid-credential')) {
        return 'That password is incorrect.';
      }
      return friendlyError(e);
    } finally {
      setAuthBusy(false);
    }
  };

  const signOutUser = async () => {
    if (mode === 'demo') {
      updateDemo((d) => ({ ...d, sessionUserId: null }));
      return;
    }
    try {
      const { auth } = getFirebase();
      // Remove the push token while still signed in (rules require the owner).
      if (auth.currentUser) await clearPushToken(auth.currentUser.uid);
      await fbSignOut(auth);
    } catch {
      // onAuthStateChanged clears local state regardless.
    }
  };

  const demoSignIn = async (role: Role) => {
    if (mode !== 'demo') return;
    updateDemo((d) => ({ ...d, sessionUserId: role === 'employer' ? 'employer-1' : 'provider-1' }));
  };

  // ---- Job operations --------------------------------------------------------
  const addJob = async (input: NewJobInput) => {
    if (!user) return { error: 'Please sign in first.' };
    if (user.role !== 'employer') return { error: 'Only customer accounts can post jobs.' };
    if (!isValidCoarseLocation(input.location.trim())) {
      return { error: 'Location must be a ZIP code or a plain area/neighborhood name — not a street address.' };
    }
    if (input.specialRequirements.trim().length > MAX_SPECIAL_REQUIREMENTS_LENGTH) {
      return { error: `Keep special requirements under ${MAX_SPECIAL_REQUIREMENTS_LENGTH} characters.` };
    }
    if (input.emergency && (input.leaveTimeToEmployee || !input.areaCoordinates)) {
      return { error: 'Urgent requests need a specific future time and your rounded area.' };
    }
    if (hasObjectionableContent(input.title, input.details, input.specialRequirements)) {
      return { error: OBJECTIONABLE_CONTENT_MESSAGE };
    }
    const payload = {
      ...input,
      title: input.title.trim(),
      details: input.details.trim(),
      specialRequirements: input.specialRequirements.trim(),
      // Only the coarse, public area text is ever stored on the job doc
      // itself — see the `location` doc comment on the Job type.
      location: input.location.trim(),
      employerId: user.id,
      employerName: user.name,
      status: input.emergency ? 'emergency_pending' as const : 'open' as const,
      paymentStatus: 'pending' as const,
      employerQuoteAccepted: false,
      employeeQuoteAccepted: false,
      reviewedBy: [] as string[],
      createdAtMs: Date.now(),
    };
    if (mode === 'demo') {
      const jobId = rid('job');
      updateDemo((d) => ({ ...d, jobs: [{ ...payload, id: jobId }, ...d.jobs] }));
      return { jobId };
    }
    try {
      const { db } = getFirebase();
      const accountSnapshot = await getDoc(doc(db, 'users', user.id));
      if (!accountSnapshot.exists()) {
        return { error: 'Your account profile could not be found. Sign out and back in, then try again.' };
      }

      const account = accountSnapshot.data();
      if (account.disabled === true) {
        return { error: 'This account has been disabled and cannot post jobs.' };
      }
      if (account.role !== 'employer') {
        return { error: 'Only customer accounts can post jobs.' };
      }

      const ref = await addDoc(collection(db, 'jobs'), payload);
      return { jobId: ref.id };
    } catch (e) {
      return { error: friendlyError(e) };
    }
  };

  const requestEmergencyMatch = async (jobId: string) => {
    if (!user || user.role !== 'employer') return 'Only the customer can request urgent matching.';
    if (mode === 'demo') {
      updateDemo((d) => {
        const job = d.jobs.find((item) => item.id === jobId);
        if (!job || job.employerId !== user.id || !job.emergency) return d;
        const when = new Date(job.scheduledAt);
        const candidates = Object.values(d.users)
          .filter((candidate) =>
            candidate.role === 'provider'
            && candidate.availableForWork === true
            && candidate.emergencyOptIn === true
            && Boolean(candidate.areaCoordinates)
            && candidate.categories.includes(job.category)
            && when.getTime() > Date.now())
          .sort((a, b) => {
            const da = Math.hypot(a.areaCoordinates!.latE2 - job.areaCoordinates!.latE2, a.areaCoordinates!.lngE2 - job.areaCoordinates!.lngE2);
            const db = Math.hypot(b.areaCoordinates!.latE2 - job.areaCoordinates!.latE2, b.areaCoordinates!.lngE2 - job.areaCoordinates!.lngE2);
            return da - db || a.id.localeCompare(b.id);
          });
        const selected = candidates[0];
        const status = selected ? 'pending' as const : 'no_match' as const;
        let next = { ...d, jobs: d.jobs.map((item) => item.id === jobId ? {
          ...item,
          emergencyRequestStatus: status,
          ...(selected ? { emergencyRequestedProviderId: selected.id, emergencyRequestExpiresAtMs: Date.now() + 15 * 60_000 } : {}),
        } : item) };
        if (selected) {
          next = demoNotify(next, selected.id, 'job', 'Urgent job request', `"${job.title}" needs help nearby. Accept or decline within 15 minutes.`, jobId);
        }
        return next;
      });
      return null;
    }
    try {
      const { app } = getFirebase();
      const callable = httpsCallable<{ jobId: string }, { matched: boolean }>(getFunctions(app), 'requestEmergencyMatch');
      await callable({ jobId });
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const respondToEmergencyRequest = async (jobId: string, response: 'accept' | 'decline') => {
    if (!user || user.role !== 'provider') return { error: 'Only the requested provider can respond.' };
    if (mode === 'demo') {
      const job = jobs.find((item) => item.id === jobId);
      if (!job || job.emergencyRequestedProviderId !== user.id || job.emergencyRequestStatus !== 'pending') {
        return { error: 'This urgent request is no longer available.' };
      }
      if (response === 'decline') {
        updateDemo((d) => ({ ...d, jobs: d.jobs.map((item) => item.id === jobId ? { ...item, emergencyRequestStatus: 'declined' } : item) }));
        return {};
      }
      const chatId = chatIdForJob(jobId, user.id);
      const now = Date.now();
      const text = `${user.name} accepted the urgent request. Discuss details and agree on a quote.`;
      updateDemo((d) => demoNotify(
        demoOpenChat(
          {
            ...d,
            jobs: d.jobs.map((item) => item.id === jobId
              ? { ...item, employeeId: user.id, employeeName: user.name, status: 'negotiating' as const, emergencyRequestStatus: 'accepted' as const }
              : item),
          },
          job, user.id, user.name, user.id, text, now,
        ),
        job.employerId, 'job', 'Urgent request accepted', `${user.name} accepted "${job.title}".`, jobId, chatId,
      ));
      return { chatId };
    }
    try {
      const { app } = getFirebase();
      const callable = httpsCallable<{ jobId: string; response: string }, { chatId?: string }>(getFunctions(app), 'respondToEmergencyRequest');
      const result = await callable({ jobId, response });
      return { chatId: result.data.chatId };
    } catch (e) {
      return { error: friendlyError(e) };
    }
  };

  const updateJobSpecialRequirements = async (jobId: string, value: string) => {
    if (!user) return 'Please sign in first.';
    const trimmed = value.trim();
    if (trimmed.length > MAX_SPECIAL_REQUIREMENTS_LENGTH) {
      return `Keep special requirements under ${MAX_SPECIAL_REQUIREMENTS_LENGTH} characters.`;
    }
    const job = jobs.find((item) => item.id === jobId);
    if (!job || job.employerId !== user.id) return 'Only the customer can edit special requirements.';
    if (job.status !== 'open') return 'Special requirements can only be edited while the job is open.';
    if (mode === 'demo') {
      updateDemo((d) => ({
        ...d,
        jobs: d.jobs.map((item) => item.id === jobId ? { ...item, specialRequirements: trimmed } : item),
      }));
      return null;
    }
    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), { specialRequirements: trimmed });
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  // The exact address (if the employer chooses to provide one beyond the
  // public coarse `location`) is stored separately so it is never included
  // in the marketplace-readable job document. Only the employer and the
  // provider assigned to the job (once one exists) can read it — see
  // firestore.rules `jobs/{jobId}/private/location`.
  const setJobExactAddress = async (jobId: string, address: string) => {
    if (!user) return 'Please sign in first.';
    const trimmed = address.trim();
    if (trimmed.length > 200) return 'Keep the exact address under 200 characters.';
    if (mode === 'demo') {
      updateDemo((d) => {
        const next = { ...d.jobPrivateLocations };
        if (trimmed) next[jobId] = trimmed;
        else delete next[jobId];
        return { ...d, jobPrivateLocations: next };
      });
      return null;
    }
    try {
      const { db } = getFirebase();
      if (trimmed) {
        // Merge so a future `place` (Google Places/geocoding) write on this
        // same subdocument is never clobbered by an address-only update.
        await setDoc(doc(db, 'jobs', jobId, 'private', 'location'), { address: trimmed }, { merge: true });
      } else {
        // Clearing the field must actually remove the stored address, not
        // just reset local UI state — otherwise the old value keeps
        // reading back for the assigned provider after a reload.
        await setDoc(doc(db, 'jobs', jobId, 'private', 'location'), { address: deleteField() }, { merge: true });
      }
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const getJobExactAddress = async (jobId: string) => {
    if (!user) return null;
    if (mode === 'demo') {
      return demoDb?.jobPrivateLocations?.[jobId] ?? null;
    }
    try {
      const { db } = getFirebase();
      const snap = await getDoc(doc(db, 'jobs', jobId, 'private', 'location'));
      if (!snap.exists()) return null;
      const address = snap.data()?.address;
      return typeof address === 'string' ? address : null;
    } catch {
      // Most commonly: the caller isn't a participant on this job yet, so
      // the rules deny the read. Treat that the same as "not set".
      return null;
    }
  };

  const getJobPhotos = async (jobId: string): Promise<JobPhotos> => {
    if (!user) return EMPTY_JOB_PHOTOS;
    if (mode === 'demo') {
      return demoDb?.jobPhotos?.[jobId] ?? EMPTY_JOB_PHOTOS;
    }
    try {
      const { db } = getFirebase();
      const snap = await getDoc(doc(db, 'jobs', jobId, 'private', 'photos'));
      if (!snap.exists()) return EMPTY_JOB_PHOTOS;
      const data = snap.data();
      const before = Array.isArray(data?.beforePhotoUrls) ? data.beforePhotoUrls.filter((u: unknown) => typeof u === 'string') : [];
      const after = Array.isArray(data?.afterPhotoUrls) ? data.afterPhotoUrls.filter((u: unknown) => typeof u === 'string') : [];
      return { beforePhotoUrls: before, afterPhotoUrls: after };
    } catch {
      // Most commonly: the caller isn't a participant on this job, so the
      // rules deny the read. Treat that the same as "no photos".
      return EMPTY_JOB_PHOTOS;
    }
  };

  // Uploads each local file to Storage under a job- and kind-scoped path
  // (mirrors saveAvatar's pattern) and returns the resulting download URLs.
  const uploadJobPhotos = async (jobId: string, kind: 'before' | 'after', localUris: string[]): Promise<string[]> => {
    const { storage } = getFirebase();
    const urls: string[] = [];
    for (const uri of localUris) {
      const response = await fetch(uri);
      const blob = await response.blob();
      const fileRef = storageRef(storage, `jobPhotos/${jobId}/${kind}/${user!.id}-${Date.now()}-${urls.length}.jpg`);
      await uploadBytes(fileRef, blob);
      urls.push(await getDownloadURL(fileRef));
    }
    return urls;
  };

  // Customer-only: attaches "before" photos showing the work that needs to
  // be done. Appends to any existing set (capped at MAX_JOB_PHOTOS) rather
  // than replacing it, so re-adding photos after the first save doesn't
  // silently drop earlier ones.
  const addBeforePhotos = async (jobId: string, localUris: string[]): Promise<string | null> => {
    if (!user) return 'Please sign in first.';
    if (localUris.length === 0) return null;
    if (mode === 'demo') {
      updateDemo((d) => {
        const existing = d.jobPhotos[jobId] ?? EMPTY_JOB_PHOTOS;
        const beforePhotoUrls = [...existing.beforePhotoUrls, ...localUris].slice(0, MAX_JOB_PHOTOS);
        return { ...d, jobPhotos: { ...d.jobPhotos, [jobId]: { ...existing, beforePhotoUrls } } };
      });
      return null;
    }
    try {
      const existing = await getJobPhotos(jobId);
      if (existing.beforePhotoUrls.length >= MAX_JOB_PHOTOS) return `You can attach up to ${MAX_JOB_PHOTOS} before photos.`;
      const room = MAX_JOB_PHOTOS - existing.beforePhotoUrls.length;
      const uploaded = await uploadJobPhotos(jobId, 'before', localUris.slice(0, room));
      const { db } = getFirebase();
      const beforePhotoUrls = [...existing.beforePhotoUrls, ...uploaded];
      await setDoc(doc(db, 'jobs', jobId, 'private', 'photos'), { beforePhotoUrls }, { merge: true });
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  // Assigned-provider-only, once the employer has accepted them: attaches
  // "after" photos showing the finished result.
  const addAfterPhotos = async (jobId: string, localUris: string[]): Promise<string | null> => {
    if (!user) return 'Please sign in first.';
    if (localUris.length === 0) return null;
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return 'This job no longer exists.';
    if (job.employeeId !== user.id) return 'Only the assigned provider can add completion photos.';
    if (job.status !== 'accepted' && job.status !== 'completed') return 'Completion photos can be added once the job is accepted.';
    if (mode === 'demo') {
      updateDemo((d) => {
        const existing = d.jobPhotos[jobId] ?? EMPTY_JOB_PHOTOS;
        const afterPhotoUrls = [...existing.afterPhotoUrls, ...localUris].slice(0, MAX_JOB_PHOTOS);
        return { ...d, jobPhotos: { ...d.jobPhotos, [jobId]: { ...existing, afterPhotoUrls } } };
      });
      return null;
    }
    try {
      const existing = await getJobPhotos(jobId);
      if (existing.afterPhotoUrls.length >= MAX_JOB_PHOTOS) return `You can attach up to ${MAX_JOB_PHOTOS} after photos.`;
      const room = MAX_JOB_PHOTOS - existing.afterPhotoUrls.length;
      const uploaded = await uploadJobPhotos(jobId, 'after', localUris.slice(0, room));
      const { db } = getFirebase();
      const afterPhotoUrls = [...existing.afterPhotoUrls, ...uploaded];
      await setDoc(doc(db, 'jobs', jobId, 'private', 'photos'), { afterPhotoUrls }, { merge: true });
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  /** Demo mode: opens (or reuses) the conversation for a matched pair. */
  const demoOpenChat = (
    d: DemoDb, job: Job, providerId: string, providerName: string, senderId: string, text: string, now: number,
  ): DemoDb => {
    const chatId = chatIdForJob(job.id, providerId);
    const message: ChatMessage = {
      id: rid('m'), senderId, senderName: senderId === providerId ? providerName : job.employerName, text, kind: 'system', createdAtMs: now,
    };
    if (d.chats.some((c) => c.id === chatId)) return demoChatUpdate(d, chatId, message);
    return {
      ...d,
      chats: [
        {
          id: chatId,
          jobId: job.id,
          jobTitle: job.title,
          participants: [job.employerId, providerId],
          participantNames: { [job.employerId]: job.employerName, [providerId]: providerName },
          lastMessage: text,
          lastMessageAtMs: now,
          lastSenderId: senderId,
          lastReadAt: { [senderId]: now },
          createdAtMs: now,
          messages: [message],
        },
        ...d.chats,
      ],
    };
  };

  const submitOffer = async (jobId: string, breakdown: QuoteBreakdown, note: string) => {
    if (!user) return 'Please sign in first.';
    if (user.role !== 'provider') return 'Only service providers can send quotes.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job || job.status !== 'open') return 'This job is no longer taking quotes.';
    if (job.employerId === user.id) return 'You cannot quote on your own job.';
    if (requiresLicense(job.category) && user.licenseStatus !== 'licensed') {
      return `${job.category} work needs a license in most states. Add your license in Edit profile to quote on this job.`;
    }
    const amounts = [breakdown.labor, breakdown.materials, breakdown.expectedHours, breakdown.extraFees];
    if (amounts.some((n) => !Number.isFinite(n) || n < 0)) return 'Amounts must be zero or more.';
    const price = quoteTotal(breakdown);
    if (price <= 0) return 'The quote total must be greater than zero.';
    if (price > 1_000_000) return 'That total is too large. Check the amounts.';
    const cleanNote = note.trim();
    if (cleanNote.length > MAX_OFFER_NOTE_LENGTH) return `Keep your note under ${MAX_OFFER_NOTE_LENGTH} characters.`;
    if (hasObjectionableContent(cleanNote)) return OBJECTIONABLE_CONTENT_MESSAGE;

    const now = Date.now();
    const offer = {
      jobId,
      providerId: user.id,
      providerName: user.name,
      price,
      breakdown,
      note: cleanNote,
      createdAtMs: myOffers[jobId]?.createdAtMs ?? now,
      updatedAtMs: now,
    };
    if (mode === 'demo') {
      updateDemo((d) => {
        const others = (d.offers[jobId] ?? []).filter((item) => item.providerId !== user.id);
        const offers = [...others, { ...offer, id: user.id }];
        return demoNotify(
          { ...d, offers: { ...d.offers, [jobId]: offers }, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, offerCount: offers.length } : j)) },
          job.employerId, 'quote', 'New quote received', `${user.name} quoted ${formatUsd(price)} for "${job.title}".`, jobId,
        );
      });
      return null;
    }
    try {
      const { db } = getFirebase();
      await setDoc(doc(db, 'jobs', jobId, 'offers', user.id), offer);
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const withdrawOffer = async (jobId: string) => {
    if (!user) return 'Please sign in first.';
    if (mode === 'demo') {
      updateDemo((d) => {
        const offers = (d.offers[jobId] ?? []).filter((item) => item.providerId !== user.id);
        return { ...d, offers: { ...d.offers, [jobId]: offers }, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, offerCount: offers.length } : j)) };
      });
      return null;
    }
    try {
      const { db } = getFirebase();
      await deleteDoc(doc(db, 'jobs', jobId, 'offers', user.id));
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const hireProvider = async (jobId: string, offer: JobOffer) => {
    if (!user) return { error: 'Please sign in first.' };
    const job = jobs.find((j) => j.id === jobId);
    if (!job || job.employerId !== user.id) return { error: 'Only the customer can hire for this job.' };
    if (job.status !== 'open') return { error: 'This job already has a provider.' };

    const now = Date.now();
    const text = `${user.name} accepted ${offer.providerName}'s quote. Job confirmed at ${formatUsd(offer.price)}.`;
    const match = {
      employeeId: offer.providerId,
      employeeName: offer.providerName,
      status: 'accepted' as const,
      proposedPrice: offer.price,
      agreedPrice: offer.price,
      quoteBreakdown: offer.breakdown,
      quoteBy: offer.providerId,
      employerQuoteAccepted: true,
      employeeQuoteAccepted: true,
      platformFee: round2(offer.price * PLATFORM_FEE_RATE),
    };
    if (mode === 'demo') {
      const demoChat = chatIdForJob(jobId, offer.providerId);
      updateDemo((d) => demoNotify(
        demoOpenChat({ ...d, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, ...match } : j)) }, job, offer.providerId, offer.providerName, user.id, text, now),
        offer.providerId, 'job', 'You got the job', `${user.name} accepted your quote for "${job.title}".`, jobId, demoChat,
      ));
      return { chatId: demoChat };
    }
    try {
      const { db } = getFirebase();
      const existing = chats.find((c) => c.jobId === jobId && c.participants.includes(offer.providerId));
      const chatId = existing?.id ?? chatIdForJob(jobId, offer.providerId);
      const batch = writeBatch(db);
      batch.update(doc(db, 'jobs', jobId), match);
      if (!existing) {
        batch.set(doc(db, 'chats', chatId), {
          jobId,
          jobTitle: job.title,
          participants: [job.employerId, offer.providerId],
          participantNames: { [job.employerId]: job.employerName, [offer.providerId]: offer.providerName },
          lastMessage: text,
          lastMessageAtMs: now,
          lastSenderId: user.id,
          lastReadAt: { [user.id]: now },
          createdAtMs: now,
        });
      }
      await batch.commit();
      await sendChatUpdate(chatId, { senderId: user.id, senderName: user.name, text, kind: 'system', createdAtMs: now }).catch(() => undefined);
      return { chatId };
    } catch (e) {
      return { error: friendlyError(e) };
    }
  };

  const releaseJob = async (jobId: string) => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job || (job.employerId !== user.id && job.employeeId !== user.id)) return 'Only the people on this job can end it.';
    if (job.status !== 'negotiating' && job.status !== 'accepted') return 'This job cannot be reopened.';
    if (job.paymentStatus === 'paid') return 'This job is marked paid. Mark it refunded first if the payment was returned.';

    const now = Date.now();
    const chatId = jobChatId(job);
    const status = job.emergency ? 'emergency_pending' as const : 'open' as const;
    const text = `${user.name} ended this match. The job is open again.`;
    if (mode === 'demo') {
      updateDemo((d) => {
        const next = {
          ...d,
          jobs: d.jobs.map((j) => (j.id === jobId ? {
            ...j,
            status,
            paymentStatus: 'pending' as const,
            releasedBy: user.id,
            employeeId: undefined,
            employeeName: undefined,
            proposedPrice: undefined,
            agreedPrice: undefined,
            quoteBreakdown: undefined,
            quoteBy: undefined,
            platformFee: undefined,
            employerQuoteAccepted: false,
            employeeQuoteAccepted: false,
            ...(j.emergency ? { emergencyRequestStatus: 'declined' as const, emergencyRequestedProviderId: undefined, emergencyRequestExpiresAtMs: undefined } : {}),
          } : j)),
        };
        return demoChatUpdate(next, chatId, { id: rid('m'), senderId: user.id, senderName: user.name, text, kind: 'system', createdAtMs: now });
      });
      return null;
    }
    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), {
        status,
        paymentStatus: 'pending',
        releasedBy: user.id,
        employeeId: deleteField(),
        employeeName: deleteField(),
        proposedPrice: deleteField(),
        agreedPrice: deleteField(),
        quoteBreakdown: deleteField(),
        quoteBy: deleteField(),
        platformFee: deleteField(),
        employerQuoteAccepted: false,
        employeeQuoteAccepted: false,
        ...(job.emergency
          ? { emergencyRequestStatus: 'declined', emergencyRequestedProviderId: deleteField(), emergencyRequestExpiresAtMs: deleteField() }
          : {}),
      });
      // The match is already ended; a failed chat note must not look like an error.
      await sendChatUpdate(chatId, { senderId: user.id, senderName: user.name, text, kind: 'system', createdAtMs: now }).catch(() => undefined);
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const cancelJob = async (jobId: string) => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job || job.employerId !== user.id) return 'Only the customer can cancel this job.';
    if (job.status === 'completed' || job.status === 'cancelled') return 'This job is already closed.';
    if (job.paymentStatus === 'paid') return 'This job is marked paid. Mark it refunded first if the payment was returned.';

    const now = Date.now();
    const text = `${user.name} cancelled this job.`;
    if (mode === 'demo') {
      updateDemo((d) => {
        const next = { ...d, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, status: 'cancelled' as const, cancelledAtMs: now } : j)) };
        if (!job.employeeId) return next;
        return demoNotify(
          demoChatUpdate(next, jobChatId(job), { id: rid('m'), senderId: user.id, senderName: user.name, text, kind: 'system', createdAtMs: now }),
          job.employeeId, 'job', 'Job cancelled', `${user.name} cancelled "${job.title}".`, jobId,
        );
      });
      return null;
    }
    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), { status: 'cancelled', cancelledAtMs: now });
      if (job.employeeId) {
        await sendChatUpdate(jobChatId(job), { senderId: user.id, senderName: user.name, text, kind: 'system', createdAtMs: now }).catch(() => undefined);
      }
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const toggleSaved = async (jobId: string) => {
    if (!user) return;
    const saved = user.savedJobIds.includes(jobId);
    if (mode === 'demo') {
      updateDemo((d) => {
        const record = d.users[user.id];
        if (!record) return d;
        const savedJobIds = saved ? record.savedJobIds.filter((id) => id !== jobId) : [...record.savedJobIds, jobId];
        return { ...d, users: { ...d.users, [user.id]: { ...record, savedJobIds } } };
      });
      return;
    }
    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'users', user.id), {
        savedJobIds: saved ? arrayRemove(jobId) : arrayUnion(jobId),
      });
    } catch {
      // Non-critical.
    }
  };

  const toggleSavedProvider = async (providerId: string) => {
    if (!user) return;
    const existingIds: string[] = user.savedProviderIds ?? [];
    const saved = existingIds.includes(providerId);
    if (mode === 'demo') {
      updateDemo((d) => {
        const record = d.users[user.id];
        if (!record) return d;
        const currentIds: string[] = record.savedProviderIds ?? [];
        const savedProviderIds = saved
          ? currentIds.filter((id) => id !== providerId)
          : [...currentIds, providerId];
        return { ...d, users: { ...d.users, [user.id]: { ...record, savedProviderIds } } };
      });
      return;
    }
    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'users', user.id), {
        savedProviderIds: saved ? arrayRemove(providerId) : arrayUnion(providerId),
      });
    } catch {
      // Non-critical.
    }
  };

  const sendChatUpdate = async (chatId: string, message: Omit<ChatMessage, 'id'>) => {
    const { db } = getFirebase();
    await addDoc(collection(db, 'chats', chatId, 'messages'), { ...message });
    await updateDoc(doc(db, 'chats', chatId), {
      lastMessage: message.text,
      lastMessageAtMs: message.createdAtMs,
      lastSenderId: message.senderId,
      [`lastReadAt.${message.senderId}`]: message.createdAtMs,
    });
  };

  const demoChatUpdate = (d: DemoDb, chatId: string, message: ChatMessage): DemoDb => ({
    ...d,
    chats: d.chats.map((c) =>
      c.id === chatId
        ? {
            ...c,
            messages: [...(c.messages ?? []), message],
            lastMessage: message.text,
            lastMessageAtMs: message.createdAtMs,
            lastSenderId: message.senderId,
            lastReadAt: { ...c.lastReadAt, [message.senderId]: message.createdAtMs },
          }
        : c,
    ),
  });

  const proposeQuote = async (jobId: string, breakdown: QuoteBreakdown) => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return 'This job no longer exists.';
    if (job.employerId !== user.id && job.employeeId !== user.id) return 'Only the job participants can send a quote.';
    if (job.status === 'accepted') return 'A quote was already agreed. Decline it first to renegotiate.';
    if (job.status !== 'negotiating') return 'This job is not open for a new quote.';
    const total = quoteTotal(breakdown);
    if (total <= 0) return 'The quote total must be greater than zero.';

    const isEmployer = job.employerId === user.id;
    const now = Date.now();
    const chatId = jobChatId(job);
    const quoteMessage: ChatMessage = {
      id: rid('m'),
      senderId: user.id,
      senderName: user.name,
      text: `Proposed a quote: ${formatUsd(total)}`,
      kind: 'quote',
      createdAtMs: now,
    };
    const otherId = isEmployer ? job.employeeId : job.employerId;

    if (mode === 'demo') {
      updateDemo((d) => {
        let next: DemoDb = {
          ...d,
          jobs: d.jobs.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  status: 'negotiating' as const,
                  proposedPrice: total,
                  quoteBreakdown: breakdown,
                  quoteBy: user.id,
                  employerQuoteAccepted: false,
                  employeeQuoteAccepted: false,
                  agreedPrice: undefined,
                  platformFee: undefined,
                }
              : j,
          ),
        };
        next = demoChatUpdate(next, chatId, quoteMessage);
        if (otherId) {
          next = demoNotify(next, otherId, 'quote', 'New quote received', `${user.name} proposed ${formatUsd(total)} for "${job.title}".`, jobId, chatId);
        }
        return next;
      });
      return null;
    }

    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), {
        status: 'negotiating',
        proposedPrice: total,
        quoteBreakdown: breakdown,
        quoteBy: user.id,
        employerQuoteAccepted: false,
        employeeQuoteAccepted: false,
        agreedPrice: deleteField(),
        platformFee: deleteField(),
      });
      await sendChatUpdate(chatId, {
        senderId: user.id,
        senderName: user.name,
        text: quoteMessage.text,
        kind: 'quote',
        createdAtMs: now,
      });
      if (otherId) {
        await fbNotify(otherId, 'quote', 'New quote received', `${user.name} proposed ${formatUsd(total)} for "${job.title}".`, jobId, chatId);
      }
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const acceptQuote = async (jobId: string) => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job || !job.proposedPrice) return 'There is no quote to accept yet.';
    if (job.employerId !== user.id && job.employeeId !== user.id) return 'Only the job participants can accept a quote.';
    if (job.status === 'completed') return 'This job is already completed.';

    const isEmployer = job.employerId === user.id;
    const employerAccepted = isEmployer ? true : Boolean(job.employerQuoteAccepted);
    const employeeAccepted = isEmployer ? Boolean(job.employeeQuoteAccepted) : true;
    const bothAccepted = employerAccepted && employeeAccepted;
    const agreedPrice = job.proposedPrice;
    const platformFee = round2(agreedPrice * PLATFORM_FEE_RATE);
    const now = Date.now();
    const chatId = jobChatId(job);
    const otherId = isEmployer ? job.employeeId : job.employerId;
    const sysText = bothAccepted
      ? `Quote accepted by both sides. Job confirmed at ${formatUsd(agreedPrice)}.`
      : `${user.name} accepted the quote of ${formatUsd(agreedPrice)}. Waiting for the other side to confirm.`;

    if (mode === 'demo') {
      updateDemo((d) => {
        let next: DemoDb = {
          ...d,
          jobs: d.jobs.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  employerQuoteAccepted: employerAccepted,
                  employeeQuoteAccepted: employeeAccepted,
                  ...(bothAccepted ? { status: 'accepted' as const, agreedPrice, platformFee } : {}),
                }
              : j,
          ),
        };
        next = demoChatUpdate(next, chatId, {
          id: rid('m'),
          senderId: user.id,
          senderName: user.name,
          text: sysText,
          kind: 'system',
          createdAtMs: now,
        });
        if (otherId) {
          next = demoNotify(
            next,
            otherId,
            bothAccepted ? 'job' : 'quote',
            bothAccepted ? 'Job confirmed' : 'Quote accepted',
            bothAccepted
              ? `"${job.title}" is confirmed at ${formatUsd(agreedPrice)}.`
              : `${user.name} accepted the quote for "${job.title}".`,
            jobId,
            chatId,
          );
        }
        return next;
      });
      return null;
    }

    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), {
        employerQuoteAccepted: employerAccepted,
        employeeQuoteAccepted: employeeAccepted,
        ...(bothAccepted ? { status: 'accepted', agreedPrice, platformFee } : {}),
      });
      await sendChatUpdate(chatId, {
        senderId: user.id,
        senderName: user.name,
        text: sysText,
        kind: 'system',
        createdAtMs: now,
      });
      if (otherId) {
        await fbNotify(
          otherId,
          bothAccepted ? 'job' : 'quote',
          bothAccepted ? 'Job confirmed' : 'Quote accepted',
          bothAccepted ? `"${job.title}" is confirmed at ${formatUsd(agreedPrice)}.` : `${user.name} accepted the quote for "${job.title}".`,
          jobId,
          chatId,
        );
      }
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const declineQuote = async (jobId: string) => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job || !job.proposedPrice) return 'There is no quote to decline.';
    if (job.employerId !== user.id && job.employeeId !== user.id) return 'Only the job participants can decline a quote.';
    if (job.status === 'accepted' || job.status === 'completed') return 'This quote was already agreed.';

    const now = Date.now();
    const chatId = jobChatId(job);
    const sysText = `${user.name} declined the quote. Discuss and send an updated one.`;
    const otherId = job.employerId === user.id ? job.employeeId : job.employerId;

    if (mode === 'demo') {
      updateDemo((d) => {
        let next: DemoDb = {
          ...d,
          jobs: d.jobs.map((j) =>
            j.id === jobId
              ? {
                  ...j,
                  proposedPrice: undefined,
                  quoteBreakdown: undefined,
                  quoteBy: undefined,
                  employerQuoteAccepted: false,
                  employeeQuoteAccepted: false,
                }
              : j,
          ),
        };
        next = demoChatUpdate(next, chatId, {
          id: rid('m'),
          senderId: user.id,
          senderName: user.name,
          text: sysText,
          kind: 'system',
          createdAtMs: now,
        });
        if (otherId) next = demoNotify(next, otherId, 'quote', 'Quote declined', `${user.name} declined the quote for "${job.title}".`, jobId, chatId);
        return next;
      });
      return null;
    }

    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), {
        proposedPrice: deleteField(),
        quoteBreakdown: deleteField(),
        quoteBy: deleteField(),
        employerQuoteAccepted: false,
        employeeQuoteAccepted: false,
      });
      await sendChatUpdate(chatId, { senderId: user.id, senderName: user.name, text: sysText, kind: 'system', createdAtMs: now });
      if (otherId) {
        await fbNotify(otherId, 'quote', 'Quote declined', `${user.name} declined the quote for "${job.title}".`, jobId, chatId);
      }
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const updatePayment = async (jobId: string, status: 'paid' | 'refunded') => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return 'This job no longer exists.';
    if (job.employerId !== user.id) return 'Only the customer can update payment.';

    const now = Date.now();
    const chatId = jobChatId(job);
    const label = status === 'paid' ? 'paid' : 'refunded';
    const sysText = `Payment marked as ${label}${job.agreedPrice ? ` (${formatUsd(job.agreedPrice)})` : ''}.`;

    if (mode === 'demo') {
      updateDemo((d) => {
        let next: DemoDb = { ...d, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, paymentStatus: status } : j)) };
        if (next.chats.some((c) => c.id === chatId)) {
          next = demoChatUpdate(next, chatId, {
            id: rid('m'),
            senderId: user.id,
            senderName: user.name,
            text: sysText,
            kind: 'system',
            createdAtMs: now,
          });
        }
        if (job.employeeId) next = demoNotify(next, job.employeeId, 'payment', `Payment ${label}`, `${user.name} marked "${job.title}" as ${label}.`, jobId, chatId);
        return next;
      });
      return null;
    }

    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), { paymentStatus: status });
      if (chats.some((c) => c.id === chatId)) {
        await sendChatUpdate(chatId, { senderId: user.id, senderName: user.name, text: sysText, kind: 'system', createdAtMs: now });
      }
      if (job.employeeId) {
        await fbNotify(job.employeeId, 'payment', `Payment ${label}`, `${user.name} marked "${job.title}" as ${label}.`, jobId, chatId);
      }
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const completeJob = async (jobId: string) => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return 'This job no longer exists.';
    if (job.employerId !== user.id) return 'Only the customer can mark a job complete.';
    if (job.status !== 'accepted') return 'A job can be completed only after a quote is agreed.';

    const now = Date.now();
    const chatId = jobChatId(job);
    const sysText = 'Job marked as completed. Both sides can now leave a review.';

    if (mode === 'demo') {
      updateDemo((d) => {
        let next: DemoDb = { ...d, jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, status: 'completed' as const } : j)) };
        if (next.chats.some((c) => c.id === chatId)) {
          next = demoChatUpdate(next, chatId, {
            id: rid('m'),
            senderId: user.id,
            senderName: user.name,
            text: sysText,
            kind: 'system',
            createdAtMs: now,
          });
        }
        if (job.employeeId) next = demoNotify(next, job.employeeId, 'job', 'Job completed', `${user.name} marked "${job.title}" as completed. Leave a review!`, jobId, chatId);
        return next;
      });
      return null;
    }

    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'jobs', jobId), { status: 'completed' });
      if (chats.some((c) => c.id === chatId)) {
        await sendChatUpdate(chatId, { senderId: user.id, senderName: user.name, text: sysText, kind: 'system', createdAtMs: now });
      }
      if (job.employeeId) {
        await fbNotify(job.employeeId, 'job', 'Job completed', `${user.name} marked "${job.title}" as completed. Leave a review!`, jobId, chatId);
      }
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const submitReview = async (jobId: string, input: ReviewInput) => {
    if (!user) return 'Please sign in first.';
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return 'This job no longer exists.';
    if (job.status !== 'completed') return 'Reviews open after the job is completed.';
    if (job.employerId !== user.id && job.employeeId !== user.id) return 'Only the job participants can leave a review.';
    if (job.reviewedBy.includes(user.id)) return 'You already reviewed this job.';
    if (input.rating < 1 || input.rating > 5) return 'Please choose a star rating.';
    if (hasObjectionableContent(input.comment)) return OBJECTIONABLE_CONTENT_MESSAGE;

    const isEmployer = job.employerId === user.id;
    const targetUserId = isEmployer ? job.employeeId : job.employerId;
    if (!targetUserId) return 'There is no one to review on this job yet.';

    const review: Review = {
      id: rid('rev'),
      jobId,
      jobTitle: job.title,
      reviewerId: user.id,
      reviewerName: user.name,
      targetUserId,
      rating: input.rating,
      ...(input.communication ? { communication: input.communication } : {}),
      ...(input.quality ? { quality: input.quality } : {}),
      ...(input.punctuality ? { punctuality: input.punctuality } : {}),
      tags: input.tags,
      comment: input.comment?.trim() || '',
      createdAtMs: Date.now(),
    };

    if (mode === 'demo') {
      updateDemo((d) => {
        const target = d.users[targetUserId];
        let next: DemoDb = {
          ...d,
          jobs: d.jobs.map((j) => (j.id === jobId ? { ...j, reviewedBy: [...j.reviewedBy, user.id] } : j)),
        };
        if (target) {
          const ratingCount = target.ratingCount + 1;
          const ratingAvg = round2((target.ratingAvg * target.ratingCount + review.rating) / ratingCount);
          next = {
            ...next,
            users: {
              ...next.users,
              [targetUserId]: {
                ...target,
                ratingAvg,
                ratingCount,
                recentReviews: [review, ...target.recentReviews].slice(0, 5),
              },
            },
          };
        }
        return demoNotify(next, targetUserId, 'review', 'New review received', `${user.name} rated you ${review.rating}★ on "${job.title}".`, jobId);
      });
      return null;
    }

    try {
      const { db } = getFirebase();
      // Per spec: employer's review of the provider → jobs/{id}/review/{reviewerId};
      // provider's review of the employer → jobs/{id}/employerReview/{reviewerId}.
      const sub = isEmployer ? 'review' : 'employerReview';
      // The rules allow only the review fields; the document ID (the
      // reviewer's uid) already identifies it, so the local `id` is not stored.
      const { id: _localId, ...reviewDoc } = review;
      const batch = writeBatch(db);
      batch.set(doc(db, 'jobs', jobId, sub, user.id), reviewDoc);
      batch.update(doc(db, 'jobs', jobId), { reviewedBy: arrayUnion(user.id) });
      await batch.commit();
      await fbNotify(targetUserId, 'review', 'New review received', `${user.name} rated you ${review.rating}★ on "${job.title}".`, jobId);
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  // ---- Chat operations --------------------------------------------------------
  const sendMessage = async (chatId: string, text: string) => {
    const clean = text.trim();
    if (!clean || !user) return null;
    if (clean.length > 2000) return 'Keep messages under 2,000 characters.';
    if (hasObjectionableContent(clean)) return OBJECTIONABLE_CONTENT_MESSAGE;
    const message: ChatMessage = {
      id: rid('m'),
      senderId: user.id,
      senderName: user.name,
      text: clean,
      kind: 'text',
      createdAtMs: Date.now(),
    };
    if (mode === 'demo') {
      updateDemo((d) => demoChatUpdate(d, chatId, message));
      return null;
    }
    try {
      await sendChatUpdate(chatId, {
        senderId: message.senderId,
        senderName: message.senderName,
        text: message.text,
        kind: 'text',
        createdAtMs: message.createdAtMs,
      });
      return null;
    } catch (e) {
      const code = String((e as { code?: unknown })?.code ?? '');
      return code.includes('permission-denied') ? 'This person is not accepting messages from you.' : friendlyError(e);
    }
  };

  const markChatRead = (chatId: string) => {
    if (!user) return;
    const now = Date.now();
    if (mode === 'demo') {
      updateDemo((d) => ({
        ...d,
        chats: d.chats.map((c) => (c.id === chatId ? { ...c, lastReadAt: { ...c.lastReadAt, [user.id]: now } } : c)),
      }));
      return;
    }
    const { db } = getFirebase();
    updateDoc(doc(db, 'chats', chatId), { [`lastReadAt.${user.id}`]: now }).catch(() => undefined);
  };

  // ---- People -------------------------------------------------------------------
  const getUserProfile = async (userId: string): Promise<PublicProfile | null> => {
    if (mode === 'demo') {
      const record = demoDb?.users[userId];
      return record ? toPublicProfile(record) : null;
    }
    try {
      const { db } = getFirebase();
      const snap = await getDoc(doc(db, 'publicProfiles', userId));
      return snap.exists() ? toPublicProfile(mapUser(snap.id, snap.data())) : null;
    } catch {
      return null;
    }
  };

  const reportUser = async (input: { userId: string; jobId?: string; reason: string; message: string }) => {
    if (!user) return 'Please sign in first.';
    const payload = {
      reporterId: user.id,
      reportedUserId: input.userId,
      ...(input.jobId ? { jobId: input.jobId } : {}),
      reason: input.reason,
      message: input.message.trim(),
      createdAtMs: Date.now(),
    };
    if (mode === 'demo') {
      updateDemo((d) => ({ ...d, reports: [{ ...payload, id: rid('rep') }, ...d.reports] }));
      return null;
    }
    try {
      const { db } = getFirebase();
      await addDoc(collection(db, 'reports'), payload);
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const setBlocked = async (userId: string, blocked: boolean) => {
    if (!user) return;
    if (mode === 'demo') {
      updateDemo((d) => {
        const record = d.users[user.id];
        if (!record) return d;
        const blockedUserIds = blocked
          ? [...new Set([...record.blockedUserIds, userId])]
          : record.blockedUserIds.filter((id) => id !== userId);
        return { ...d, users: { ...d.users, [user.id]: { ...record, blockedUserIds } } };
      });
      return;
    }
    try {
      const { db } = getFirebase();
      await updateDoc(doc(db, 'users', user.id), {
        blockedUserIds: blocked ? arrayUnion(userId) : arrayRemove(userId),
      });
    } catch {
      // Non-critical.
    }
  };

  const blockUser = (userId: string) => setBlocked(userId, true);
  const unblockUser = (userId: string) => setBlocked(userId, false);

  const searchProviders = async (params: { name?: string; category?: string; workArea?: string }): Promise<PublicProfile[]> => {
    const { name, category, workArea } = params;
    if (mode === 'demo') {
      let results = Object.values(demoDb?.users ?? {}).filter((u) => u.role === 'provider');
      if (name) {
        const q = name.toLowerCase();
        results = results.filter((u) => u.name.toLowerCase().includes(q));
      }
      if (category) results = results.filter((u) => u.categories.includes(category));
      if (workArea) {
        const q = workArea.toLowerCase();
        results = results.filter((u) => u.workArea.toLowerCase().includes(q));
      }
      return results.map(toPublicProfile).sort((a, b) => b.ratingAvg - a.ratingAvg);
    }
    try {
      const { db } = getFirebase();
      // Single-field queries only — no composite index required.
      const q = category
        ? query(collection(db, 'publicProfiles'), where('role', '==', 'provider'), where('categories', 'array-contains', category), limit(60))
        : query(collection(db, 'publicProfiles'), where('role', '==', 'provider'), limit(60));
      const snap = await getDocs(q);
      let results = snap.docs.map((d) => toPublicProfile(mapUser(d.id, d.data())));
      if (name) {
        const nq = name.toLowerCase();
        results = results.filter((u) => u.name.toLowerCase().includes(nq));
      }
      if (workArea) {
        const wq = workArea.toLowerCase();
        results = results.filter((u) => u.workArea.toLowerCase().includes(wq));
      }
      return results.sort((a, b) => b.ratingAvg - a.ratingAvg);
    } catch {
      return [];
    }
  };

  const directChatId = (a: string, b: string) => `direct-${[a, b].sort().join('-')}`;

  const startDirectChat = async (providerId: string): Promise<{ chatId?: string; error?: string }> => {
    if (!user) return { error: 'Please sign in first.' };
    // Only customers may initiate direct chats with providers.
    if (user.role !== 'employer') return { error: 'Only customers can message providers directly.' };
    // Prevent self-chat.
    if (providerId === user.id) return { error: 'Cannot start a chat with yourself.' };
    // Respect blocked users.
    if (user.blockedUserIds.includes(providerId)) return { error: 'You have blocked this user.' };

    const chatId = directChatId(user.id, providerId);

    if (mode === 'demo') {
      const providerRecord = demoDb?.users[providerId];
      // Validate target exists and is a provider.
      if (!providerRecord) return { error: 'Provider not found.' };
      if (providerRecord.role !== 'provider') return { error: 'You can only message service providers.' };
      const exists = demoDb?.chats.find((c) => c.id === chatId);
      if (!exists) {
        const providerName = providerRecord.name;
        updateDemo((d) => ({
          ...d,
          chats: [
            ...d.chats,
            {
              id: chatId,
              jobId: '',
              jobTitle: 'Direct message',
              participants: [user.id, providerId],
              participantNames: { [user.id]: user.name, [providerId]: providerName },
              lastMessage: '',
              lastMessageAtMs: Date.now(),
              lastSenderId: undefined,
              lastReadAt: {},
              createdAtMs: Date.now(),
              messages: [],
            },
          ],
        }));
      }
      return { chatId };
    }

    try {
      const { db } = getFirebase();
      // Validate target exists and is a provider before creating the chat.
      const providerSnap = await getDoc(doc(db, 'publicProfiles', providerId));
      if (!providerSnap.exists()) return { error: 'Provider not found.' };
      const providerData = providerSnap.data();
      if (providerData?.role !== 'provider') return { error: 'You can only message service providers.' };
      const providerName: string = providerData?.name ?? 'Provider';

      const chatRef = doc(db, 'chats', chatId);
      const snap = await getDoc(chatRef);
      if (!snap.exists()) {
        await setDoc(chatRef, {
          jobId: '',
          jobTitle: 'Direct message',
          participants: [user.id, providerId],
          participantNames: { [user.id]: user.name, [providerId]: providerName },
          lastMessage: '',
          lastMessageAtMs: Date.now(),
          lastReadAt: {},
          createdAtMs: Date.now(),
        });
      }
      return { chatId };
    } catch (e) {
      return { error: friendlyError(e) };
    }
  };

  // ---- Notifications & profile -----------------------------------------------
  const markNotificationsRead = async () => {
    if (!user) return;
    if (mode === 'demo') {
      updateDemo((d) => ({
        ...d,
        notifications: d.notifications.map((n) => (n.userId === user.id ? { ...n, read: true } : n)),
      }));
      return;
    }
    try {
      const { db } = getFirebase();
      const unread = fbNotifs.filter((n) => !n.read);
      if (unread.length === 0) return;
      const batch = writeBatch(db);
      unread.forEach((n) => batch.update(doc(db, 'notifications', n.id), { read: true }));
      await batch.commit();
    } catch {
      // Non-critical.
    }
  };

  const updateProfile = async (patch: ProfilePatch) => {
    if (!user) return 'Please sign in first.';
    const clean: Record<string, unknown> = {};
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (name.length < 2) return 'Name must be at least 2 characters.';
      clean.name = name;
    }
    if (patch.workArea !== undefined) clean.workArea = patch.workArea.trim();
    if (patch.bio !== undefined) clean.bio = patch.bio.trim();
    if (patch.categories !== undefined) clean.categories = patch.categories;
    if (patch.priceRange !== undefined) clean.priceRange = patch.priceRange.trim();
    if (patch.companyInfo !== undefined) clean.companyInfo = patch.companyInfo.trim();
    if (patch.avatarUrl !== undefined) clean.avatarUrl = patch.avatarUrl;
    if (patch.notifyQuotes !== undefined) clean.notifyQuotes = patch.notifyQuotes;
    if (patch.availableForWork !== undefined) clean.availableForWork = patch.availableForWork;
    if (patch.emergencyOptIn !== undefined) clean.emergencyOptIn = patch.emergencyOptIn;
    if (patch.availability !== undefined) clean.availability = patch.availability.trim();
    if (
      patch.availableForWork !== undefined
      || patch.emergencyOptIn !== undefined
      || patch.availability !== undefined
      || patch.areaCoordinates !== undefined
    ) {
      clean.availabilityUpdatedAtMs = Date.now();
      clean.availabilityTimezoneOffsetMinutes = new Date().getTimezoneOffset();
    }
    const credentialsChanged = patch.licenseStatus !== undefined || patch.insured !== undefined;
    if (credentialsChanged) {
      const licensed = patch.licenseStatus === 'licensed';
      clean.licenseStatus = patch.licenseStatus;
      clean.licenseNumber = licensed ? (patch.licenseNumber ?? '').trim() : '';
      clean.licenseState = licensed ? (patch.licenseState ?? '').trim().toUpperCase() : '';
      clean.insured = Boolean(patch.insured);
      clean.credentialsCertifiedAtMs = Date.now();
    }
    if (user.role === 'provider' && (credentialsChanged || patch.categories !== undefined)) {
      const proposed = { ...user, ...clean } as SessionUser;
      const problem = credentialsError(proposed, proposed.categories);
      if (problem) return problem;
    }
    if (hasObjectionableContent(patch.name, patch.workArea, patch.bio, patch.companyInfo, patch.priceRange, patch.availability)) {
      return OBJECTIONABLE_CONTENT_MESSAGE;
    }
    if (patch.areaCoordinates !== undefined) {
      clean.areaCoordinates = patch.areaCoordinates ?? deleteField();
    }

    if (isProfileComplete(user)) {
      const proposed = { ...user, ...clean } as SessionUser;
      if (!isProfileComplete(proposed)) {
        return 'These changes would leave your profile incomplete. Please fill out all required fields.';
      }
    }

    if (Object.keys(clean).length === 0) return null;

    if (mode === 'demo') {
      updateDemo((d) => {
        const record = d.users[user.id];
        if (!record) return d;
        if (patch.areaCoordinates === null) {
          const { areaCoordinates: _removed, ...withoutCoordinates } = record;
          const { areaCoordinates: _sentinel, ...otherChanges } = clean;
          return { ...d, users: { ...d.users, [user.id]: { ...withoutCoordinates, ...otherChanges } } };
        }
        return { ...d, users: { ...d.users, [user.id]: { ...record, ...clean } } };
      });
      return null;
    }
    try {
      const { db } = getFirebase();
      const publicKeys = new Set([
        'name',
        'workArea',
        'bio',
        'categories',
        'priceRange',
        'companyInfo',
        'avatarUrl',
        'availableForWork',
        'emergencyOptIn',
        'availabilityUpdatedAtMs',
        'availabilityTimezoneOffsetMinutes',
        'availability',
        'areaCoordinates',
        'licenseStatus',
        'licenseNumber',
        'licenseState',
        'insured',
        'credentialsCertifiedAtMs',
      ]);
      const publicChanges = Object.fromEntries(Object.entries(clean).filter(([key]) => publicKeys.has(key)));
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', user.id), clean);
      if (Object.keys(publicChanges).length > 0) {
        // set(..., merge) also repairs the public profile of accounts created
        // before this privacy split was introduced.
        batch.set(doc(db, 'publicProfiles', user.id), { ...publicProfileDoc(user), ...publicChanges }, { merge: true });
      }
      if (credentialsChanged) {
        batch.set(doc(collection(db, 'legalRecords')), legalRecord(user.id, 'credentials', {
          licenseStatus: clean.licenseStatus,
          licenseNumber: clean.licenseNumber,
          licenseState: clean.licenseState,
          insured: clean.insured,
        }));
      }
      await batch.commit();
      return null;
    } catch (e) {
      return friendlyError(e);
    }
  };

  const saveAvatar = async (localUri: string) => {
    if (!user) return 'Please sign in first.';
    if (mode === 'demo') {
      return updateProfile({ avatarUrl: localUri });
    }
    try {
      const { storage } = getFirebase();
      const response = await fetch(localUri);
      const blob = await response.blob();
      const fileRef = storageRef(storage, `avatars/${user.id}-${Date.now()}.jpg`);
      await uploadBytes(fileRef, blob);
      const url = await getDownloadURL(fileRef);
      return updateProfile({ avatarUrl: url });
    } catch (e) {
      return friendlyError(e);
    }
  };

  const value = useMemo<ServiceAppContextValue>(
    () => ({
      mode,
      ready,
      authBusy,
      user,
      emailVerified: mode === 'demo' || !EMAIL_VERIFICATION_REQUIRED ? true : emailVerified,
      hasPasswordAuth,
      needsRole,
      needsTerms: Boolean(user && user.termsVersion !== TERMS_VERSION),
      jobs,
      myOffers,
      jobFitFilters,
      setJobFitFilters,
      clearJobFitFilters: () => setJobFitFilters(EMPTY_JOB_FIT_FILTERS),
      chats,
      notifications,
      demoOffers: demoDb?.offers ?? {},
      unreadNotificationCount,
      unreadMessageCount,
      registerWithEmail,
      loginWithEmail,
      loginWithGoogleIdToken,
      loginWithGooglePopup,
      completeRoleSelection,
      acceptTerms,
      resetPassword,
      sendVerificationEmail,
      refreshEmailVerification,
      deleteAccount,
      signOutUser,
      demoSignIn,
      addJob,
      updateJobSpecialRequirements,
      setJobExactAddress,
      getJobExactAddress,
      getJobPhotos,
      addBeforePhotos,
      addAfterPhotos,
      submitOffer,
      withdrawOffer,
      hireProvider,
      releaseJob,
      cancelJob,
      requestEmergencyMatch,
      respondToEmergencyRequest,
      toggleSaved,
      toggleSavedProvider,
      proposeQuote,
      acceptQuote,
      declineQuote,
      updatePayment,
      completeJob,
      submitReview,
      sendMessage,
      markChatRead,
      getUserProfile,
      searchProviders,
      startDirectChat,
      reportUser,
      blockUser,
      unblockUser,
      markNotificationsRead,
      updateProfile,
      saveAvatar,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, ready, authBusy, user, needsRole, jobs, myOffers, jobFitFilters, chats, notifications, unreadNotificationCount, unreadMessageCount, demoDb, fbNotifs],
  );

  return <ServiceAppContext.Provider value={value}>{children}</ServiceAppContext.Provider>;
}

export function useServiceApp() {
  const context = useContext(ServiceAppContext);
  if (!context) throw new Error('useServiceApp must be used inside ServiceAppProvider');
  return context;
}

/**
 * Quotes on one job, cheapest first. Only the job's customer may read them all,
 * so pass `enabled: false` for everyone else.
 */
export function useJobOffers(jobId: string | undefined, enabled: boolean) {
  const { mode, demoOffers } = useServiceApp();
  const [remote, setRemote] = useState<JobOffer[]>([]);
  const [loading, setLoading] = useState(mode === 'firebase');

  useEffect(() => {
    if (mode !== 'firebase' || !jobId || !enabled) {
      setRemote([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { db } = getFirebase();
    return onSnapshot(
      collection(db, 'jobs', jobId, 'offers'),
      (snap) => {
        setRemote(snap.docs.map((d) => mapOffer(d.id, d.data())));
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [mode, jobId, enabled]);

  const offers = mode === 'demo' ? (enabled && jobId ? demoOffers[jobId] ?? [] : []) : remote;
  return { offers: [...offers].sort((a, b) => a.price - b.price), loading };
}

/**
 * Live messages for one chat. In Firebase mode this subscribes to the
 * messages subcollection; in demo mode it reads from local state.
 */
export function useChatMessages(chatId: string | undefined) {
  const { mode, chats } = useServiceApp();
  const [remote, setRemote] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(mode === 'firebase');

  useEffect(() => {
    if (mode !== 'firebase' || !chatId) return;
    const { db } = getFirebase();
    const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAtMs', 'asc'), limit(500));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRemote(snap.docs.map((d) => mapMessage(d.id, d.data())));
        setLoading(false);
      },
      () => setLoading(false),
    );
    return unsub;
  }, [mode, chatId]);

  if (mode === 'demo') {
    const chat = chats.find((c) => c.id === chatId);
    return { messages: chat?.messages ?? [], loading: false };
  }
  return { messages: remote, loading };
}
