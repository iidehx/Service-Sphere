/** Keep in sync with lib/trades.ts and licenseRequiredCategories() in firestore.rules. */
export const LICENSE_REQUIRED_CATEGORIES: readonly string[] = ["Plumbing", "Electrical", "Pest Control"];

export function requiresLicense(category: string): boolean {
  return LICENSE_REQUIRED_CATEGORIES.includes(category);
}
