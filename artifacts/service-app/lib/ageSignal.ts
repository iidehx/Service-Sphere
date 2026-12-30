/**
 * Decides what an Apple or Google age signal means for an adults-only app.
 *
 * Some states require apps to ask the store for the user's age range. The
 * answer may only be used to apply the age rule: never store it on our servers,
 * and never use it for ads or analytics (Play Age Signals terms).
 */
export const MINIMUM_AGE = 18;

/** Ask again after this long, because a birthday or a parent can change it. */
export const AGE_RECHECK_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * - `adult`: the store says 18 or older.
 * - `minor`: the store says under 18. The app stays closed.
 * - `verify`: the law requires the user to confirm their age in Google Play first.
 * - `unknown`: no signal, so the 18+ statement at sign-up applies on its own.
 */
export type AgeSignal = 'adult' | 'minor' | 'verify' | 'unknown';

export interface AgeRangeModule {
  isEligibleForAgeFeaturesAsync(): Promise<boolean | null>;
  requestAgeSignalsAccessAsync(): Promise<string | null>;
  requestAgeRangeAsync(options: { threshold1: number }): Promise<{ lowerBound?: number | null; upperBound?: number | null }>;
}

export function interpretAgeRange(range: { lowerBound?: number | null; upperBound?: number | null }): AgeSignal {
  const { lowerBound, upperBound } = range;
  if (typeof lowerBound === 'number' && lowerBound >= MINIMUM_AGE) return 'adult';
  // Stores report the top of an under-18 range as 17 or as 18.
  if (typeof upperBound === 'number' && upperBound <= MINIMUM_AGE) return 'minor';
  return 'unknown';
}

export async function requestAgeSignal(platform: string, age: AgeRangeModule): Promise<AgeSignal> {
  try {
    if (platform === 'ios') {
      // Apple says whether a law covers this person. An error means "unknown",
      // so carry on and ask.
      const covered = await age.isEligibleForAgeFeaturesAsync().catch(() => null);
      if (covered === false) return 'unknown';
    } else if (platform === 'android') {
      const status = await age.requestAgeSignalsAccessAsync();
      if (status === 'VERIFICATION_REQUIRED') return 'verify';
      if (status !== 'SHARED') return 'unknown';
    } else {
      return 'unknown';
    }
    return interpretAgeRange(await age.requestAgeRangeAsync({ threshold1: MINIMUM_AGE }));
  } catch {
    // Declined, offline, signed out of the store, or an older phone.
    return 'unknown';
  }
}

/** A saved answer is reused only when it let the person in and is recent. */
export function canReuseAgeSignal(saved: string | null, now: number): boolean {
  if (!saved) return false;
  const [signal, at] = saved.split(':');
  const age = now - Number(at);
  return (signal === 'adult' || signal === 'unknown') && age >= 0 && age < AGE_RECHECK_MS;
}
