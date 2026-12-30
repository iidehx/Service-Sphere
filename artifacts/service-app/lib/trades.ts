/**
 * US trade-licensing rules the app applies before any legal advice is needed.
 * Licensing is set by each state (and some cities), so these are deliberately
 * conservative prompts, not a statement of what any one state requires.
 */

export type LicenseStatus = 'licensed' | 'unlicensed';

export type Credentials = {
  licenseStatus?: LicenseStatus;
  licenseNumber?: string;
  licenseState?: string;
  /** Self-reported general liability insurance. */
  insured?: boolean;
  /** When the provider last certified the above. */
  credentialsCertifiedAtMs?: number;
};

/**
 * Trades licensed for hire in most or all states. A provider must give a
 * license number before quoting on these. Mirrored in firestore.rules and
 * functions/src/trades.ts.
 */
export const LICENSE_REQUIRED_CATEGORIES: readonly string[] = ['Plumbing', 'Electrical', 'Pest Control'];

/** Construction-type work many states license above a dollar threshold. */
const HOME_IMPROVEMENT_CATEGORIES: readonly string[] = [
  'Plumbing', 'Electrical', 'Painting', 'Landscaping', 'Handyman', 'Carpentry', 'Other',
];

/** At or above this, warn about hiring someone without a contractor license. */
export const UNLICENSED_PRICE_WARNING_USD = 500;

export const US_STATES: ReadonlyArray<readonly [string, string]> = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'],
  ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'],
  ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'],
  ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'],
  ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'],
  ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'],
  ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'],
  ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'],
  ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
];

const STATE_CODES = new Set(US_STATES.map(([code]) => code));

export function requiresLicense(category: string): boolean {
  return LICENSE_REQUIRED_CATEGORIES.includes(category);
}

/** Null when the credentials are usable, otherwise what to fix. */
export function credentialsError(credentials: Credentials, categories: readonly string[]): string | null {
  if (!credentials.licenseStatus) return 'Tell customers whether you hold a contractor or trade license.';
  if (credentials.licenseStatus === 'licensed') {
    const number = credentials.licenseNumber?.trim() ?? '';
    if (number.length < 3 || number.length > 40) return 'Enter your license number.';
    if (!STATE_CODES.has(credentials.licenseState ?? '')) return 'Enter the two-letter state that issued your license (e.g. TX).';
    return null;
  }
  const blocked = categories.filter(requiresLicense);
  return blocked.length > 0
    ? `${blocked.join(' and ')} work needs a license in most states. Add your license, or remove ${blocked.length > 1 ? 'those services' : 'that service'}.`
    : null;
}

/** Plain, non-endorsing label. Never says "verified": nobody checks these. */
export function credentialsLabel(credentials: Credentials): string {
  if (credentials.licenseStatus === 'licensed' && credentials.licenseNumber && credentials.licenseState) {
    return `${credentials.licenseState} license #${credentials.licenseNumber} (self-reported)`;
  }
  if (credentials.licenseStatus === 'unlicensed') return 'Not a licensed contractor';
  return 'License status not provided';
}

/** Shown while posting a job or sending a quote in a regulated category. */
export function categoryNotice(category: string | null): string | null {
  switch (category) {
    case 'Plumbing':
    case 'Electrical':
      return 'Most states require a licensed professional for this work, and it often needs a permit. Only providers who list a license number can quote.';
    case 'Pest Control':
      return 'Applying pesticides for hire requires a state-certified applicator. Only providers who list a license number can quote.';
    case 'Moving':
      return 'Moving help is loading, unloading and packing only. Providers may not transport your belongings to another state through this app; use a USDOT-registered mover for that.';
    case 'Painting':
    case 'Carpentry':
    case 'Handyman':
      return 'In homes built before 1978, federal law generally requires an EPA lead-safe certified firm for paid work that disturbs paint. Larger jobs may also need a licensed contractor.';
    case 'Landscaping':
      return 'Some landscaping, tree and pesticide work needs a state license. Ask before you hire.';
    default:
      return null;
  }
}

/** Extra caution before hiring an unlicensed provider for a larger project. */
export function hireWarning(category: string, price: number, credentials: Credentials): string | null {
  if (credentials.licenseStatus === 'licensed') return null;
  if (!HOME_IMPROVEMENT_CATEGORIES.includes(category) || price < UNLICENSED_PRICE_WARNING_USD) return null;
  return 'This provider has not listed a contractor license. Many states require one for projects of this size, and permits, insurance claims and legal remedies can depend on it.';
}

/** Generous boxes around the 50 states, DC and Puerto Rico. */
const US_BOUNDS = [
  { minLat: 24.3, maxLat: 49.5, minLng: -125.1, maxLng: -66.8 },
  { minLat: 51.0, maxLat: 71.6, minLng: -180.0, maxLng: -129.8 },
  { minLat: 18.7, maxLat: 22.4, minLng: -160.6, maxLng: -154.6 },
  { minLat: 17.8, maxLat: 18.6, minLng: -67.4, maxLng: -65.1 },
];

export function isInUnitedStates(latitude: number, longitude: number): boolean {
  return US_BOUNDS.some(
    (box) => latitude >= box.minLat && latitude <= box.maxLat && longitude >= box.minLng && longitude <= box.maxLng,
  );
}
