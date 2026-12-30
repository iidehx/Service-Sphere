# Launch checklist (United States)

Written December 30, 2026. This is research, not legal advice. Have a US attorney
review the documents and the items marked "attorney" before a public launch.

Run `pnpm --filter @workspace/service-app run check:launch` to see what the code
still needs.

## 1. Before anyone outside your test group uses it

- [ ] **Form a company** (usually an LLC) and get general liability and cyber
      insurance. Without a company, a lawsuit is against you personally.
- [ ] **Fill in `OPERATOR` in `artifacts/service-app/lib/legal.ts`**: legal name,
      public contact email, mailing address and governing state. Use a business
      address and email, because these are published. The website will not deploy
      until they are set.
- [ ] **Attorney review** of the Terms, Privacy Policy and the job categories.
      The app is built to act as a referral marketplace: providers set their own
      prices, the customer hires and pays them directly, and the app takes no cut.
      California's referral agency rule depends on that and leaves out some work,
      such as janitorial, moving and most construction.
      [Labor Code 2777](https://california.public.law/codes/labor_code_section_2777)
- [ ] **Name check.** A quick search found no "Service Sphere" conflict, but it
      was not a full search. Search [USPTO](https://www.uspto.gov/trademarks/search).
- [ ] **Register a DMCA agent** ($6, renew every 3 years), because members upload
      photos. [Copyright Office](https://www.copyright.gov/dmca-directory/)
- [ ] **Make yourself an admin** so reports reach you: in the Firebase console, add
      a document to `admins` whose ID is your user ID. Reports promise a review
      within 24 hours.
- [ ] **Turn on email verification** (`EMAIL_VERIFICATION_REQUIRED` in
      `artifacts/service-app/lib/firebase.ts`).
- [ ] **Start in one city.** Licensing differs by state, and a marketplace feels
      empty when it is spread thin.

## 2. Put this version live

Run these one at a time in `artifacts/service-app`. If a command offers to delete
indexes it does not recognize, answer **No**. Installed copies of the old app stop
working once the rules are live, so give testers the new build at the same time.

```powershell
firebase deploy --only firestore:indexes --project myapp1-f4fc1
```

```powershell
firebase deploy --only functions --project myapp1-f4fc1
```

```powershell
firebase deploy --only firestore:rules --project myapp1-f4fc1
```

After section 1 is filled in:

```powershell
firebase deploy --only hosting --project myapp1-f4fc1
```

## 3. Before the App Store and Google Play

- [ ] **Age signals: check on real phones.** Texas law is in effect while an
      appeal continues, and California's starts January 1, 2027. The app now asks
      Apple or Google for an age range when it opens and stays closed to minors.
      This only runs in a store or test build, so try it on an iPhone (iOS 26.2 or
      newer) and an Android phone before launch.
      [How Google's works](https://developer.android.com/google/play/age-signals/request-age-signals),
      [how Expo's works](https://docs.expo.dev/versions/v58.0.0/sdk/age-range/),
      [California AB 1856 analysis](https://billtexts.s3.amazonaws.com/ca/ca-analysishttps-leginfo-legislature-ca-gov-faces-billAnalysisClient-xhtml-bill-id-202520260AB1856-ca-analysis-405548.pdf),
      [Texas SB 2420](https://texasdatalaw.com/tracker/sb-2420/),
      [other states](https://www.wiley.law/alert-Key-Developments-With-State-App-Store-Accountability-Acts-as-Texas-Act-Takes-Effect)
- [ ] **Android push.** Add `google-services.json` for `com.serviceapp.marketplace`
      and upload the FCM V1 key to EAS.
- [ ] **EAS environment variables.** Add the `EXPO_PUBLIC_FIREBASE_*` values to the
      `preview` and `production` environments. Without them the app shows a
      configuration message instead of starting.
- [ ] **Test on real phones.** So far it has been tested in a browser, and the
      Android and iPhone bundles compile on Expo SDK 58. SDK 58 needs a new
      build on every phone; older installs cannot load it.
- [ ] **Store forms:** 18+ rating, United States only, privacy and data safety
      answers that match the Privacy Policy, a demo login for reviewers, and the
      `/privacy`, `/support` and `/delete-account` web links.
      [Apple guidelines](https://developer.apple.com/app-store/review/guidelines/),
      [Google account deletion](https://support.google.com/googleplay/android-developer/answer/13327111)
- [ ] **Google closed test.** New personal developer accounts need 12 testers for
      14 days. [Google](https://support.google.com/googleplay/android-developer/answer/14151465)

## 4. Things not to do without advice

- **Do not charge a percentage of jobs** or take payments in the app without an
  attorney. It can affect the referral marketplace position, taxes and licensing.
- **Do not say "trusted", "vetted", "verified" or "background checked"** unless you
  really do it. [Care.com paid $8.5M](https://www.ftc.gov/news-events/news/press-releases/2024/08/ftc-takes-action-against-carecom-deceiving-caregivers-about-wages-availability-jobs-its-site),
  [HomeAdvisor up to $7.2M](https://techcrunch.com/2023/01/23/the-ftc-fines-homeadvisor-up-to-7-2m-for-lying-about-lead-quality-and-other-matters) and
  [Angi's Handy $2.95M](https://ag.ny.gov/press-release/2025/attorney-general-james-and-ftc-secure-295-million-angi-services-misleading)
  over misleading claims.
- **Do not add moving trucks.** Arranging interstate household moves for pay needs
  federal broker registration and a $75,000 bond. The category is labor only.
  [FMCSA](https://www.fmcsa.dot.gov/faq/how-do-i-register-fmcsa-broker)
- **Do not add child care, elder care, rides or medical help.** Each has its own laws.
- **Do not text or email ads** without consent and an unsubscribe option.

## Known gaps, not blockers

- Licenses are self-reported. The app shows them as such and does not check them.
- Firebase App Check is off, so automated abuse is only limited by the rules.
- A member with technical skills could send a fake "system" line inside a chat or
  notification they are already part of.
- The unused Replit API server and Postgres package are still in the repository.
