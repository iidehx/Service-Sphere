import { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { TERMS_VERSION } from '../lib/legal';
import type { Credentials } from '../lib/trades';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export type Role = 'employer' | 'provider';
export type JobStatus = 'open' | 'emergency_pending' | 'negotiating' | 'accepted' | 'completed' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';
export type NotificationKind = 'job' | 'quote' | 'payment' | 'review' | 'message' | 'system';
export type EmergencyRequestStatus = 'pending' | 'accepted' | 'declined' | 'expired';
export type MessageKind = 'text' | 'system' | 'quote';

export type AreaCoordinates = {
  /** Latitude multiplied by 100; integer storage enforces coarse precision. */
  latE2: number;
  /** Longitude multiplied by 100; integer storage enforces coarse precision. */
  lngE2: number;
};

export type JobFitFilters = {
  category: string | null;
  maxDistanceMiles: number | null;
  workTimeFit: boolean;
  /** Reserved for additive filters without changing the browse-state contract. */
  criteria: Record<string, boolean | number | string>;
};

export const EMPTY_JOB_FIT_FILTERS: JobFitFilters = {
  category: null,
  maxDistanceMiles: null,
  workTimeFit: false,
  criteria: {},
};

export type QuoteBreakdown = {
  labor: number;
  materials: number;
  expectedHours: number;
  extraFees: number;
};

/**
 * Normalized place data a future Google Places/geocoding integration can
 * attach to a job. Nothing writes this today — the shape exists so that
 * work can slot in later without a schema migration. Lives only in the
 * job's private, participant-restricted subdocument (see
 * `JobPrivateLocation`) since a precise label + coordinate pair is exactly
 * as sensitive as an exact street address.
 */
export type JobLocationPlace = {
  label: string;
  lat: number;
  lng: number;
};

/**
 * Precise location data for a job, stored at
 * `jobs/{jobId}/private/location` — never on the public job document.
 * Readable only by the employer and the assigned provider (once one
 * exists). Both fields are optional and independent: an employer may add a
 * free-text exact address, a future Google Places integration may attach
 * `place`, or both.
 */
export type JobPrivateLocation = {
  address?: string;
  place?: JobLocationPlace;
};

/**
 * Before/after job photo URLs, stored at `jobs/{jobId}/private/photos` —
 * never on the public job document, since browsing providers who haven't
 * been assigned to a job should not see photos of someone's home. Readable
 * only by the employer and the job's assigned provider (see
 * `isJobParticipant` in firestore.rules). The employer may add "before"
 * photos when posting or later editing a job; the assigned provider may add
 * "after" photos once the job has been accepted.
 */
export type JobPhotos = {
  beforePhotoUrls: string[];
  afterPhotoUrls: string[];
};

export const EMPTY_JOB_PHOTOS: JobPhotos = { beforePhotoUrls: [], afterPhotoUrls: [] };

/** Cap on how many photos can be attached per before/after set. */
export const MAX_JOB_PHOTOS = 6;

/**
 * One provider's quote on an open job, stored at
 * `jobs/{jobId}/offers/{providerId}`. Visible only to that provider and the
 * customer, so providers never see or undercut each other's prices.
 */
export type JobOffer = {
  /** Same as providerId: a provider has at most one live quote per job. */
  id: string;
  jobId: string;
  providerId: string;
  providerName: string;
  price: number;
  breakdown: QuoteBreakdown;
  note: string;
  createdAtMs: number;
  updatedAtMs: number;
};

export const MAX_OFFER_NOTE_LENGTH = 600;

export type Review = {
  id: string;
  jobId: string;
  jobTitle: string;
  reviewerId: string;
  reviewerName: string;
  targetUserId: string;
  rating: number;
  communication?: number;
  quality?: number;
  punctuality?: number;
  tags: string[];
  comment?: string;
  createdAtMs: number;
};

/**
 * True for a public, coarse location: either a 5-digit ZIP code, or a plain
 * area/neighborhood name using only letters, spaces, and hyphens (3-40
 * chars). Deliberately rejects anything containing digits mixed with
 * letters, commas, or street-address punctuation, so it cannot hold a
 * precise street address. Mirrored by `validLocationValue` in
 * firestore.rules — keep both in sync.
 */
export function isValidCoarseLocation(value: string): boolean {
  return /^[0-9]{5}$/.test(value) || /^[A-Za-z][A-Za-z .,'-]{2,39}$/.test(value);
}
export type Job = {
  id: string;
  title: string;
  category: string;
  details: string;
  /**
   * Public pre-acceptance notes about permits, certifications, building
   * access, parking, or other job requirements. Legacy jobs map to ''.
   */
  specialRequirements: string;
  priceOffer: number;
  employerId: string;
  employerName: string;
  employeeId?: string;
  employeeName?: string;
  status: JobStatus;
  scheduledAt: string;
  /**
   * Public, coarse area text entered by the employer, e.g. "North Austin" or
   * "78704". Not verified against any mapping service. This is stored on the
   * job document itself, which every signed-in active user can read while
   * browsing the marketplace — so it must never contain a precise street
   * address. Legacy jobs created before this field existed map to ''.
   *
   * Validated as either a 5-digit ZIP code or a plain area/neighborhood name
   * (letters, spaces, hyphens only — no digits mixed with letters, no
   * commas) so it structurally cannot hold a street address.
   *
   * A separate, precise address or place (if the employer chooses to add
   * one) lives in the job's private `jobs/{jobId}/private/location`
   * subdocument — see `JobPrivateLocation`, and `setJobExactAddress` /
   * `getJobExactAddress` in ServiceAppContext. Legacy jobs created before
   * this field existed map to ''.
   */
  location: string;
  /**
   * Optional centroid for the public coarse area, never an exact address.
   * A trusted geocoding process may populate this later.
   */
  areaCoordinates?: AreaCoordinates;
  leaveTimeToEmployee: boolean;
  emergency: boolean;
  emergencyRequestStatus?: EmergencyRequestStatus | 'no_match';
  emergencyRequestedProviderId?: string;
  emergencyRequestExpiresAtMs?: number;
  proposedPrice?: number;
  quoteBreakdown?: QuoteBreakdown;
  quoteBy?: string;
  employerQuoteAccepted?: boolean;
  employeeQuoteAccepted?: boolean;
  agreedPrice?: number;
  platformFee?: number;
  paymentStatus: PaymentStatus;
  reviewedBy: string[];
  createdAtMs: number;
  /** Live quotes on an open job; maintained by the server. */
  offerCount?: number;
  /** Customer chose to let providers see the "before" photos while quoting. */
  sharePhotos?: boolean;
  /** Who last ended a confirmed match and returned the job to the open list. */
  releasedBy?: string;
  cancelledAtMs?: number;
};

export type ChatMessage = {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: MessageKind;
  createdAtMs: number;
};

export type Chat = {
  id: string;
  jobId: string;
  jobTitle: string;
  participants: string[];
  participantNames: Record<string, string>;
  lastMessage: string;
  lastMessageAtMs: number;
  lastSenderId?: string;
  lastReadAt: Record<string, number>;
  createdAtMs: number;
  /** Demo mode only: messages held inline. Firebase mode streams a subcollection. */
  messages?: ChatMessage[];
};

export type AppNotification = {
  id: string;
  userId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  jobId?: string;
  chatId?: string;
  read: boolean;
  createdAtMs: number;
};

export type PublicProfile = {
  id: string;
  name: string;
  role: Role;
  workArea: string;
  /** Optional centroid for the provider's public service area. */
  areaCoordinates?: AreaCoordinates;
  categories: string[];
  priceRange?: string;
  companyInfo?: string;
  bio?: string;
  avatarUrl?: string;
  ratingAvg: number;
  ratingCount: number;
  recentReviews: Review[];
  verified?: boolean;
  availableForWork?: boolean;
  emergencyOptIn?: boolean;
  availabilityUpdatedAtMs?: number;
  availabilityTimezoneOffsetMinutes?: number;
  availability?: string;
  createdAtMs: number;
} & Credentials;

export type SessionUser = PublicProfile & {
  email: string;
  savedJobIds: string[];
  savedProviderIds: string[];
  blockedUserIds: string[];
  notifyQuotes: boolean;
  availableForWork?: boolean;
  /** Version of the Terms this member last accepted. */
  termsVersion?: string;
  termsAcceptedAtMs?: number;
};

export type Report = {
  id: string;
  reporterId: string;
  reportedUserId: string;
  jobId?: string;
  reason: string;
  message: string;
  createdAtMs: number;
};

export const CATEGORIES = [
  'Cleaning',
  'Plumbing',
  'Electrical',
  'Painting',
  'Landscaping',
  'Moving',
  'Pest Control',
  'Handyman',
  'Carpentry',
  'Other',
] as const;

export const CATEGORY_ICONS: Record<string, IconName> = {
  Cleaning: 'sparkles',
  Plumbing: 'water',
  Electrical: 'flash',
  Painting: 'color-palette',
  Landscaping: 'leaf',
  Moving: 'cube',
  'Pest Control': 'bug',
  Handyman: 'construct',
  Carpentry: 'hammer',
  Other: 'ellipsis-horizontal-circle',
};

export const REVIEW_TAGS = [
  'Professional',
  'On time',
  'Great value',
  'Friendly',
  'Clean work',
  'Clear communication',
  'Would hire again',
  'Went above & beyond',
];

export const REPORT_REASONS = [
  'Inappropriate behavior',
  'Harassment or discrimination',
  'No-show or cancellation',
  'Payment issue',
  'Spam or scam',
  'Unlicensed work or false credentials',
  'Safety concern',
  'Other',
];

/**
 * Customers pay providers directly and the app cannot collect a fee, so none is
 * charged or shown. Before changing this, note that California Labor Code 2777
 * protects referral platforms only when nothing is deducted from the provider's
 * rate, and that a new fee needs members' express consent.
 */
export const PLATFORM_FEE_RATE = 0;
export const MAX_SPECIAL_REQUIREMENTS_LENGTH = 1000;

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** "$110" for whole dollars, "$104.50" when there are cents. */
export const formatUsd = (n: number | null | undefined) => {
  const value = round2(n ?? 0);
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
};

export const quoteTotal = (b: QuoteBreakdown) => round2(b.labor + b.materials + b.extraFees);

/** One conversation per customer/provider pair on a job. */
export const chatIdForJob = (jobId: string, providerId: string) => `chat-${jobId}-${providerId}`;

/** Stored category keys never change; some need a clearer label. */
export const categoryLabel = (category: string) => (category === 'Moving' ? 'Moving help' : category);

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function timeAgo(ms: number): string {
  const diff = Date.now() - ms;
  if (diff < 60_000) return 'Just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDay(ms);
}

export function formatClock(ms: number): string {
  const d = new Date(ms);
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDay(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatMonthYear(ms: number): string {
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatScheduledAt(value: string): string {
  // New jobs store an ISO timestamp so the selected day/time is unambiguous.
  // Keep showing the legacy human-readable values already stored in Firestore.
  if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const dateLabel = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const timeLabel = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${dateLabel} · ${timeLabel}`;
}

export function greetingForNow(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// ---------------------------------------------------------------------------
// Demo mode seed data (used when Firebase env vars are not configured)
// ---------------------------------------------------------------------------

export type DemoUserRecord = SessionUser & {
  password?: string;
  passwordSalt?: string;
  passwordVerifier?: string;
};

export type DemoDb = {
  users: Record<string, DemoUserRecord>;
  jobs: Job[];
  chats: Chat[];
  notifications: AppNotification[];
  reports: Report[];
  sessionUserId: string | null;
  /**
   * Precise addresses keyed by job id, mirroring the Firestore
   * `jobs/{jobId}/private/location` subdocument. Kept separate from `jobs`
   * so demo mode matches the same employer/assigned-provider-only exposure
   * model as the real backend, even though demo mode has no real
   * per-account security boundary.
   */
  jobPrivateLocations: Record<string, string>;
  /**
   * Before/after job photo URLs keyed by job id, mirroring the Firestore
   * `jobs/{jobId}/private/photos` subdocument. Kept separate from `jobs` so
   * demo mode matches the same employer/assigned-provider-only exposure
   * model as the real backend, even though demo mode has no real
   * per-account security boundary.
   */
  jobPhotos: Record<string, JobPhotos>;
  /** Quotes keyed by job id, mirroring `jobs/{jobId}/offers`. */
  offers: Record<string, JobOffer[]>;
};

export const DEMO_STORAGE_KEY = '@service-app-state-v3';

export function makeSeedDb(): DemoDb {
  const now = Date.now();
  const h = 3_600_000;
  const d = 24 * h;

  const employer1: DemoUserRecord = {
    id: 'employer-1',
    termsVersion: TERMS_VERSION,
    name: 'Alex Morgan',
    email: 'alex@demo.serviceapp',
    password: 'password',
    role: 'employer',
    workArea: 'Austin, TX',
    categories: [],
    companyInfo: 'Morgan Property Group — small residential landlord.',
    bio: 'I manage a handful of rental homes and always pay promptly.',
    ratingAvg: 4.9,
    ratingCount: 12,
    recentReviews: [
      {
        id: 'seed-rev-e1',
        jobId: 'job-old-1',
        jobTitle: 'Gutter cleaning',
        reviewerId: 'provider-1',
        reviewerName: 'Jordan Lee',
        targetUserId: 'employer-1',
        rating: 5,
        tags: ['Clear communication', 'Friendly'],
        comment: 'Clear instructions and quick payment. Great to work with.',
        createdAtMs: now - 12 * d,
      },
    ],
    savedJobIds: [],
    savedProviderIds: [],
    blockedUserIds: [],
    notifyQuotes: true,
    verified: false,
    availability: 'Weekdays',
    createdAtMs: now - 220 * d,
  };

  const provider1: DemoUserRecord = {
    id: 'provider-1',
    termsVersion: TERMS_VERSION,
    licenseStatus: 'unlicensed',
    name: 'Jordan Lee',
    email: 'jordan@demo.serviceapp',
    password: 'password',
    role: 'provider',
    workArea: 'Austin, TX',
    areaCoordinates: { latE2: 3027, lngE2: -9774 },
    categories: ['Cleaning', 'Handyman', 'Painting'],
    priceRange: '$40–$80 / hour',
    bio: 'Detail-focused handyman and painter with 6 years of experience.',
    ratingAvg: 4.8,
    ratingCount: 38,
    recentReviews: [
      {
        id: 'seed-rev-p1',
        jobId: 'job-old-2',
        jobTitle: 'Bathroom repaint',
        reviewerId: 'employer-2',
        reviewerName: 'Taylor Brooks',
        targetUserId: 'provider-1',
        rating: 5,
        communication: 5,
        quality: 5,
        punctuality: 4,
        tags: ['Clean work', 'Professional'],
        comment: 'Crisp lines, zero mess left behind. Booking again.',
        createdAtMs: now - 9 * d,
      },
    ],
    savedJobIds: ['job-1'],
    savedProviderIds: [],
    blockedUserIds: [],
    notifyQuotes: true,
    verified: false,
    availableForWork: true,
    availability: 'M-F 8am-6pm',
    createdAtMs: now - 400 * d,
  };

  const employer2: DemoUserRecord = {
    id: 'employer-2',
    termsVersion: TERMS_VERSION,
    name: 'Taylor Brooks',
    email: 'taylor@demo.serviceapp',
    password: 'password',
    role: 'employer',
    workArea: 'Austin, TX',
    categories: [],
    companyInfo: '',
    bio: 'Looking for reliable help.',
    ratingAvg: 4.6,
    ratingCount: 5,
    recentReviews: [],
    savedJobIds: [],
    savedProviderIds: [],
    blockedUserIds: [],
    notifyQuotes: true,
    verified: false,
    availability: 'Flexible',
    createdAtMs: now - 90 * d,
  };

  const provider2: DemoUserRecord = {
    id: 'provider-2',
    termsVersion: TERMS_VERSION,
    licenseStatus: 'licensed',
    licenseNumber: 'DEMO-0002',
    licenseState: 'TX',
    insured: true,
    name: 'Maria Santos',
    email: 'maria@demo.serviceapp',
    password: 'password',
    role: 'provider',
    workArea: 'Austin, TX',
    categories: ['Cleaning', 'Pest Control'],
    priceRange: '$35–$60 / hour',
    bio: 'Professional cleaner and pest control technician with 8 years of residential experience. Eco-friendly products on request.',
    ratingAvg: 4.9,
    ratingCount: 61,
    recentReviews: [
      {
        id: 'seed-rev-p2',
        jobId: 'job-old-3',
        jobTitle: 'Move-out deep clean',
        reviewerId: 'employer-1',
        reviewerName: 'Alex Morgan',
        targetUserId: 'provider-2',
        rating: 5,
        communication: 5,
        quality: 5,
        punctuality: 5,
        tags: ['Professional', 'On time', 'Would hire again'],
        comment: 'Maria left the place spotless. Incredibly thorough.',
        createdAtMs: now - 3 * d,
      },
    ],
    savedJobIds: [],
    savedProviderIds: [],
    blockedUserIds: [],
    notifyQuotes: true,
    verified: false,
    availableForWork: true,
    availability: 'Weekends only',
    createdAtMs: now - 500 * d,
  };

  const provider3: DemoUserRecord = {
    id: 'provider-3',
    termsVersion: TERMS_VERSION,
    licenseStatus: 'licensed',
    licenseNumber: 'DEMO-0003',
    licenseState: 'TX',
    insured: true,
    name: 'Carlos Reyes',
    email: 'carlos@demo.serviceapp',
    password: 'password',
    role: 'provider',
    workArea: 'Round Rock, TX',
    categories: ['Plumbing', 'Electrical', 'Handyman'],
    priceRange: '$65–$120 / hour',
    bio: 'Licensed plumber and electrician. Fast turnaround on emergency calls. 12 years in the trade.',
    ratingAvg: 4.7,
    ratingCount: 29,
    recentReviews: [
      {
        id: 'seed-rev-p3',
        jobId: 'job-old-4',
        jobTitle: 'Fix leaking faucet',
        reviewerId: 'employer-2',
        reviewerName: 'Taylor Brooks',
        targetUserId: 'provider-3',
        rating: 5,
        tags: ['Professional', 'Great value'],
        comment: 'Fixed the leak same day. Reasonable price.',
        createdAtMs: now - 7 * d,
      },
    ],
    savedJobIds: [],
    savedProviderIds: [],
    blockedUserIds: [],
    notifyQuotes: true,
    verified: false,
    availableForWork: false,
    availability: 'Evenings and Weekends',
    createdAtMs: now - 310 * d,
  };

  const provider4: DemoUserRecord = {
    id: 'provider-4',
    termsVersion: TERMS_VERSION,
    licenseStatus: 'unlicensed',
    name: 'Sam Park',
    email: 'sam@demo.serviceapp',
    password: 'password',
    role: 'provider',
    workArea: 'Austin, TX',
    categories: ['Landscaping', 'Moving'],
    priceRange: '$50–$90 / hour',
    bio: 'Lawn care specialist and moving crew lead. I have a truck and a team ready for larger moves.',
    ratingAvg: 4.5,
    ratingCount: 14,
    recentReviews: [],
    savedJobIds: [],
    savedProviderIds: [],
    blockedUserIds: [],
    notifyQuotes: true,
    verified: false,
    availableForWork: true,
    availability: 'M, W, F mornings',
    createdAtMs: now - 60 * d,
  };

  const jobs: Job[] = [
    {
      id: 'job-1',
      title: 'Deep clean before move-in',
      category: 'Cleaning',
      details:
        'Two bedroom apartment needs a detailed kitchen, bathroom, and floor clean before Friday. Supplies can be provided if needed.',
      specialRequirements: 'Use the loading zone for parking and check in with the front desk for elevator access.',
      priceOffer: 180,
      employerId: 'employer-2',
      employerName: 'Taylor Brooks',
      status: 'open',
      scheduledAt: 'Tomorrow · 10:00 AM',
      location: '78704',
      areaCoordinates: { latE2: 3024, lngE2: -9777 },
      leaveTimeToEmployee: false,
      emergency: false,
      paymentStatus: 'pending',
      reviewedBy: [],
      createdAtMs: now - 5 * h,
    },
    {
      id: 'job-2',
      title: 'Patch and paint living room',
      category: 'Painting',
      details:
        'Repair three small nail holes and apply two coats of warm white paint to one accent wall. Paint already purchased.',
      specialRequirements: '',
      priceOffer: 260,
      employerId: 'employer-1',
      employerName: 'Alex Morgan',
      status: 'open',
      scheduledAt: 'Sat, Aug 15 · Flexible',
      location: 'South Congress',
      areaCoordinates: { latE2: 3025, lngE2: -9777 },
      leaveTimeToEmployee: true,
      emergency: false,
      paymentStatus: 'pending',
      reviewedBy: [],
      createdAtMs: now - 1 * d,
    },
    {
      id: 'job-3',
      title: 'Install smart doorbell',
      category: 'Handyman',
      details: 'Install and connect a wired smart doorbell. Existing chime and wiring are in place.',
      specialRequirements: 'Provider must be comfortable working with low-voltage wiring.',
      priceOffer: 125,
      employerId: 'employer-1',
      employerName: 'Alex Morgan',
      employeeId: 'provider-1',
      employeeName: 'Jordan Lee',
      status: 'accepted',
      scheduledAt: 'Tue, Aug 18 · 2:00 PM',
      location: 'Rainey Street District',
      leaveTimeToEmployee: false,
      emergency: false,
      proposedPrice: 145,
      quoteBreakdown: { labor: 120, materials: 15, expectedHours: 2, extraFees: 10 },
      quoteBy: 'provider-1',
      employerQuoteAccepted: true,
      employeeQuoteAccepted: true,
      agreedPrice: 145,
      platformFee: 0,
      paymentStatus: 'paid',
      reviewedBy: [],
      createdAtMs: now - 6 * d,
    },
  ];

  const chats: Chat[] = [
    {
      id: 'chat-job-3-provider-1',
      jobId: 'job-3',
      jobTitle: 'Install smart doorbell',
      participants: ['employer-1', 'provider-1'],
      participantNames: { 'employer-1': 'Alex Morgan', 'provider-1': 'Jordan Lee' },
      lastMessage: 'Sounds good. I accepted your quote.',
      lastMessageAtMs: now - 5 * d,
      lastSenderId: 'employer-1',
      lastReadAt: { 'employer-1': now - 5 * d, 'provider-1': now - 5 * d },
      createdAtMs: now - 6 * d,
      messages: [
        {
          id: 'm-0',
          senderId: 'provider-1',
          senderName: 'Jordan Lee',
          text: 'Jordan Lee accepted the job. Discuss details and agree on a quote.',
          kind: 'system',
          createdAtMs: now - 6 * d,
        },
        {
          id: 'm-1',
          senderId: 'employer-1',
          senderName: 'Alex Morgan',
          text: 'Hi Jordan, the existing wiring is ready. Let me know if you need anything else.',
          kind: 'text',
          createdAtMs: now - 5 * d - 2 * h,
        },
        {
          id: 'm-2',
          senderId: 'provider-1',
          senderName: 'Jordan Lee',
          text: 'Perfect. I can bring the mounting plate and have it working in about two hours.',
          kind: 'text',
          createdAtMs: now - 5 * d - 90 * 60_000,
        },
        {
          id: 'm-quote',
          senderId: 'provider-1',
          senderName: 'Jordan Lee',
          text: 'Proposed a quote: $145',
          kind: 'quote',
          createdAtMs: now - 5 * d - 80 * 60_000,
        },
        {
          id: 'm-3',
          senderId: 'employer-1',
          senderName: 'Alex Morgan',
          text: 'Sounds good. I accepted your quote.',
          kind: 'text',
          createdAtMs: now - 5 * d,
        },
      ],
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'n-1',
      userId: 'employer-1',
      kind: 'job',
      title: 'Job confirmed',
      body: 'Install smart doorbell is confirmed with Jordan Lee at $145.',
      jobId: 'job-3',
      chatId: 'chat-job-3-provider-1',
      read: false,
      createdAtMs: now - 5 * d,
    },
    {
      id: 'n-2',
      userId: 'provider-1',
      kind: 'payment',
      title: 'Payment marked as paid',
      body: 'Alex Morgan marked Install smart doorbell as paid ($145).',
      jobId: 'job-3',
      read: false,
      createdAtMs: now - 4 * d,
    },
  ];

  return {
    users: { 'employer-1': employer1, 'provider-1': provider1, 'employer-2': employer2, 'provider-2': provider2, 'provider-3': provider3, 'provider-4': provider4 },
    jobs,
    chats,
    notifications,
    reports: [],
    sessionUserId: null,
    jobPrivateLocations: {},
    jobPhotos: {},
    offers: {
      'job-2': [
        {
          id: 'provider-1',
          jobId: 'job-2',
          providerId: 'provider-1',
          providerName: 'Jordan Lee',
          price: 240,
          breakdown: { labor: 220, materials: 20, expectedHours: 5, extraFees: 0 },
          note: 'I can start Saturday morning and bring drop cloths and patching compound.',
          createdAtMs: now - 3 * h,
          updatedAtMs: now - 3 * h,
        },
      ],
    },
  };
}

export function toPublicProfile(u: SessionUser | DemoUserRecord): PublicProfile {
  return {
    id: u.id,
    name: u.name,
    role: u.role,
    workArea: u.workArea,
    categories: u.categories,
    priceRange: u.priceRange,
    companyInfo: u.companyInfo,
    bio: u.bio,
    avatarUrl: u.avatarUrl,
    ratingAvg: u.ratingAvg,
    ratingCount: u.ratingCount,
    recentReviews: u.recentReviews,
    verified: u.verified,
    availableForWork: u.availableForWork,
    emergencyOptIn: u.emergencyOptIn,
    availabilityUpdatedAtMs: u.availabilityUpdatedAtMs,
    availabilityTimezoneOffsetMinutes: u.availabilityTimezoneOffsetMinutes,
    availability: u.availability,
    licenseStatus: u.licenseStatus,
    licenseNumber: u.licenseNumber,
    licenseState: u.licenseState,
    insured: u.insured,
    credentialsCertifiedAtMs: u.credentialsCertifiedAtMs,
    createdAtMs: u.createdAtMs,
  };
}

export function isProfileComplete(user: Partial<PublicProfile>): boolean {
  if (!user) return false;
  const name = user.name?.trim() || '';
  const workArea = user.workArea?.trim() || '';
  const avail = user.availability?.trim() || '';

  const hasShared = name.length >= 2 && workArea.length >= 2;
  if (!hasShared) return false;

  if (user.role === 'provider') {
    const cats = user.categories || [];
    const price = user.priceRange?.trim() || '';
    return avail.length >= 2 && cats.length > 0 && price.length >= 2 && Boolean(user.licenseStatus);
  }
  // Customers only need a name and area, so they can post within a minute.
  return user.role === 'employer';
}
