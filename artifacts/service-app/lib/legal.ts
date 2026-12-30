/**
 * Legal documents shown in the app and published to the website
 * (scripts/build-site.mjs). Pure data with no React Native imports so Node can
 * load it too.
 *
 * Every statement here describes what the app actually does. If behaviour
 * changes (payments, analytics, ads, background checks), update the text and
 * bump TERMS_VERSION so members are asked to accept again.
 *
 * These are working drafts, not legal advice: have a US attorney review them
 * before launch.
 */

export const APP_NAME = 'Service Sphere';

/** Bump when Terms, Privacy Policy or Community Guidelines change materially. */
export const TERMS_VERSION = '2026-12-30';
export const EFFECTIVE_DATE = 'December 30, 2026';

export type Operator = {
  /** The company or person legally responsible for the app. */
  legalName: string | null;
  contactEmail: string | null;
  mailingAddress: string | null;
  /** US state whose law governs the Terms, e.g. "Texas". */
  governingState: string | null;
  websiteUrl: string;
};

// TODO before launch: only the owner can supply these. `pnpm run check:launch`
// fails until every value is set.
export const OPERATOR: Operator = {
  legalName: null,
  contactEmail: null,
  mailingAddress: null,
  governingState: null,
  websiteUrl: 'https://myapp1-f4fc1.web.app',
};

export type LegalSection = { heading: string; paragraphs?: string[]; bullets?: string[] };
export type LegalDocument = { id: LegalDocumentId; title: string; intro: string; sections: LegalSection[] };
export type LegalDocumentId = 'terms' | 'privacy' | 'guidelines' | 'safety';

export function missingOperatorDetails(operator: Operator = OPERATOR): string[] {
  return (['legalName', 'contactEmail', 'mailingAddress', 'governingState'] as const).filter((key) => !operator[key]);
}

const shown = (value: string | null, label: string) => value ?? `[${label} not set yet]`;

export function legalDocuments(operator: Operator = OPERATOR): Record<LegalDocumentId, LegalDocument> {
  const company = shown(operator.legalName, 'company name');
  const email = shown(operator.contactEmail, 'contact email');
  const address = shown(operator.mailingAddress, 'mailing address');
  const state = shown(operator.governingState, 'state');

  const terms: LegalDocument = {
    id: 'terms',
    title: 'Terms of Service',
    intro: `These terms are an agreement between you and ${company} ("${APP_NAME}", "we", "us"). By creating an account or using the app you accept them. If you do not agree, do not use the app.`,
    sections: [
      {
        heading: '1. Who can use the app',
        bullets: [
          'You must be at least 18 years old and able to enter into a contract.',
          'The app is for services performed in the United States only.',
          'Give accurate information, keep your password private, and use only your own account.',
        ],
      },
      {
        heading: '2. What we are, and what we are not',
        paragraphs: [
          `${APP_NAME} is an online place where customers post jobs and independent service providers send quotes. We are not a contractor, employer, staffing agency, broker, insurer or agent of any member, and we do not perform, offer to perform, supervise or guarantee any service.`,
          'When a customer accepts a quote, the contract for that job is directly between the customer and the provider. We are not a party to it. Providers decide their own prices, hours, methods and which jobs to take.',
          'We do not verify identity, licenses, insurance, skills or criminal history. License and insurance details are reported by providers themselves. Check them yourself with your state licensing board before you hire.',
        ],
      },
      {
        heading: '3. If you are a customer',
        bullets: [
          'Describe the job honestly, including hazards, access limits and whether the home was built before 1978.',
          'Decide for yourself whether a provider is qualified. Confirm any license, permit and insurance the job needs where you live.',
          'Pay the provider the price you agreed. Do not pay in full before the work is done.',
          'Provide a safe place to work.',
        ],
      },
      {
        heading: '4. If you are a service provider',
        paragraphs: ['Each time you update your credentials or send a quote, you confirm that:'],
        bullets: [
          'You run your own independent business. You are not our employee, agent or partner. You may accept or decline any job, work for anyone else, and use competing services.',
          'You hold every license, registration, certification, permit, bond and insurance policy the job requires in the state and city where it is performed, and the license details you list are true and current.',
          'If you are not a licensed contractor you say so, and you do not quote on work that requires a license.',
          'You follow the EPA lead-safe renovation rule in homes and child-occupied buildings built before 1978, and pesticide applicator rules where they apply.',
          'Moving help means labor only: loading, unloading and packing. You may not use the app to arrange or provide transportation of household goods between states.',
          'You use a written contract, and limit deposits, wherever state law requires it.',
          'You set your own prices, supply your own tools, and pay your own taxes. We do not withhold taxes.',
        ],
      },
      {
        heading: '5. Quotes, hiring and cancelling',
        bullets: [
          'A quote is an offer to do the described work at the stated price. It can be changed or withdrawn until a customer accepts it.',
          'Accepting a quote confirms the job at that price. Any later change must be agreed by both of you.',
          'Either side can end a confirmed job in the app before it is marked paid. Cancelling in the app does not cancel obligations you owe each other under your own agreement or state law.',
        ],
      },
      {
        heading: '6. Payments and fees',
        paragraphs: [
          'Customers pay providers directly, outside the app. We do not hold, process, transfer or guarantee any payment, and marking a job "paid" is only a record kept by the customer.',
          'Using the app is currently free for customers and providers. We do not take any part of what a provider earns. If we introduce a fee, we will tell you the amount in advance and will not charge you without your express consent.',
        ],
      },
      {
        heading: '7. Urgent requests are not emergency services',
        paragraphs: [
          'An urgent request asks one nearby provider whether they are available. It is not a public-safety or emergency-response service and we do not promise that anyone will respond. If there is danger to people or property, call 911. For a gas smell, leave and call your gas utility.',
        ],
      },
      {
        heading: '8. Reviews',
        paragraphs: [
          'Reviews may be left only by the two people on a completed job and must reflect a real experience. Do not write fake reviews, review yourself, pay for or trade reviews, or threaten someone over a review.',
          'You are free to post honest negative reviews. We do not remove a review because it is negative, only if it breaks the Community Guidelines or the law.',
        ],
      },
      {
        heading: '9. Your content',
        paragraphs: [
          'You keep ownership of what you post. You give us permission to store, display and share it as needed to run the app. You confirm you have the right to post it, including photos of other people or their property.',
        ],
      },
      {
        heading: '10. Conduct, reports and moderation',
        paragraphs: [
          'You must follow the Community Guidelines. We do not tolerate objectionable content or abusive users. The app filters some content automatically and lets you report and block other members.',
          'We review reports and may remove content, limit features, or suspend or close accounts that break these terms or the law. We may also share information with authorities when the law requires it or when someone may be in danger.',
        ],
      },
      {
        heading: '11. No discrimination',
        paragraphs: [
          'You may not refuse, price or treat anyone differently because of race, color, religion, sex, pregnancy, sexual orientation, gender identity, national origin, ancestry, citizenship, age, disability, genetic information, marital or familial status, veteran status, or any other status protected by law.',
        ],
      },
      {
        heading: '12. Copyright complaints',
        paragraphs: [
          `If you believe something in the app infringes your copyright, email ${email} or write to our copyright agent at ${address}. Include the work, where it appears, your contact details, a statement that you believe in good faith the use is not authorized, a statement under penalty of perjury that your notice is accurate and you are the owner or authorized to act, and your signature. We close the accounts of repeat infringers.`,
        ],
      },
      {
        heading: '13. Closing your account',
        paragraphs: [
          'You can delete your account at any time in Profile, then Delete account, or from our website. The Privacy Policy explains what is deleted and what is kept.',
        ],
      },
      {
        heading: '14. Disclaimers',
        paragraphs: [
          'THE APP IS PROVIDED "AS IS" AND "AS AVAILABLE", WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NON-INFRINGEMENT. WE DO NOT WARRANT THE CONDUCT, QUALIFICATIONS OR WORK OF ANY MEMBER, OR THAT THE APP WILL BE UNINTERRUPTED OR ERROR-FREE.',
          'Some states do not allow certain disclaimers, so parts of this section may not apply to you.',
        ],
      },
      {
        heading: '15. Limits on our liability',
        paragraphs: [
          'TO THE FULLEST EXTENT ALLOWED BY LAW, WE ARE NOT LIABLE FOR INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR FOR PERSONAL INJURY, PROPERTY DAMAGE OR OTHER LOSS ARISING FROM A JOB OR FROM DEALINGS BETWEEN MEMBERS. OUR TOTAL LIABILITY FOR ANY CLAIM ABOUT THE APP IS LIMITED TO THE GREATER OF $100 OR THE AMOUNT YOU PAID US IN THE 12 MONTHS BEFORE THE CLAIM.',
          'Nothing in these terms limits liability that cannot be limited by law, such as for our own fraud, gross negligence or willful misconduct.',
        ],
      },
      {
        heading: '16. Claims caused by you',
        paragraphs: [
          'If someone brings a claim against us because of a job you hired or performed, content you posted, or your breach of these terms or the law, you agree to cover our reasonable losses and legal costs to the extent you caused them.',
        ],
      },
      {
        heading: '17. Disputes and governing law',
        paragraphs: [
          'Disputes about a job are between the customer and the provider. We may help you communicate but are not required to resolve them.',
          `If you have a dispute with us, email ${email} first and give us 30 days to resolve it. These terms are governed by the laws of the State of ${state}, without regard to conflict-of-law rules, and disputes will be heard in the state or federal courts there. Either of us may use small claims court. This does not take away protections your home state gives you that cannot be waived.`,
        ],
      },
      {
        heading: '18. Apple and Google',
        paragraphs: [
          `If you downloaded the app from the Apple App Store or Google Play, these terms are between you and ${company}, not Apple or Google. They are not responsible for the app, its content, support, maintenance, warranty or claims about it. You must also follow the store's own terms. Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them against you.`,
          'You confirm that you are not in a country subject to a US embargo or on a US list of prohibited or restricted parties.',
        ],
      },
      {
        heading: '19. California residents',
        paragraphs: [
          'Under California Civil Code section 1789.3, you may contact the Complaint Assistance Unit of the Division of Consumer Services of the California Department of Consumer Affairs in writing at 1625 North Market Blvd., Suite N 112, Sacramento, CA 95834, or by telephone at (800) 952-5210.',
        ],
      },
      {
        heading: '20. Changes and contact',
        paragraphs: [
          'We may update these terms. If a change is material we will ask you to accept the new version in the app before you continue. If one part of these terms cannot be enforced, the rest still applies.',
          `${company}, ${address}. Email: ${email}.`,
        ],
      },
    ],
  };

  const privacy: LegalDocument = {
    id: 'privacy',
    title: 'Privacy Policy',
    intro: `This policy explains what ${company} ("${APP_NAME}", "we") collects when you use the app and website, why, who sees it, and the choices you have.`,
    sections: [
      {
        heading: 'The short version',
        bullets: [
          'We do not sell your personal information or share it for advertising.',
          'We show no ads and use no advertising or cross-app tracking.',
          'We never receive card or bank details, because payments happen directly between members.',
          'You can delete your account in the app or from our website.',
        ],
      },
      {
        heading: 'What we collect',
        bullets: [
          'Account: name, email address, password (stored only as a secure hash by our sign-in provider), account type, and the date and version of the terms you accepted.',
          'Profile: photo, area you work or live in, availability, short bio, business information, services, rates, and for providers the license number, issuing state and insurance status you report.',
          'Jobs: descriptions, area or ZIP code, schedule, prices, quotes, status, optional exact address and optional photos.',
          'Messages, reviews and reports you write, and people you block or save.',
          'Approximate location, only if you tap "Use current area". Your device location is rounded to about one kilometer before it leaves your phone. The precise location is never stored or sent to us, and we do not track location in the background.',
          'Notification token, if you allow notifications, so we can send job alerts to your device.',
          'Technical data such as IP address, device type and error logs that our hosting providers record to run and secure the service.',
        ],
      },
      {
        heading: 'How we use it',
        bullets: [
          'To run the app: show jobs and profiles, deliver messages and notifications, and match urgent requests by distance.',
          'To keep people safe: filter content, investigate reports, prevent fraud and enforce our terms.',
          'To meet legal duties and keep records the law requires.',
        ],
      },
      {
        heading: 'Who can see it',
        bullets: [
          'Signed-in members can see your profile, ratings and reviews. Provider profiles include services, rates and reported license details. Your email address is never shown.',
          'Providers can see the description, area and price of open jobs. A quote is visible only to you and the customer who posted the job.',
          'Your exact address is shown only to the provider you hire. Job photos are shown to you and the provider you hire and, unless you turn sharing off when you post, to providers viewing your open job.',
          'Companies that run our systems: Google (Firebase sign-in, database, storage, servers, in the United States) and Expo, Apple and Google (delivering notifications). They may use the data only to provide those services to us.',
          'Authorities or others when the law requires it, to protect someone from harm, or to enforce our terms.',
          'A buyer or successor if the business is sold. This policy would continue to protect your data.',
        ],
      },
      {
        heading: 'How long we keep it',
        paragraphs: [
          'We keep your information while your account is open. When you delete your account, we delete your sign-in, profile, photos, open jobs, quotes, saved items, exact addresses, notifications and device token, normally within a few minutes.',
          'Some things stay, with your name removed: finished jobs, and messages and reviews you exchanged with other members, because they are also part of the other person’s records.',
          'We also keep, separately and only as long as needed: reports about safety for up to two years, records that you accepted our terms or certified your credentials for three years, and a deletion marker that stops the account from being recreated.',
        ],
      },
      {
        heading: 'Your choices and rights',
        bullets: [
          'See and correct your information in Profile, then Edit profile.',
          'Delete your account in Profile, then Delete account, or at our website.',
          'Turn notifications or location access off in your device settings at any time. The app still works without them.',
          `Wherever you live in the United States, you may ask us for a copy of your personal information, to correct it, or to delete it, by emailing ${email}. We will verify the request using your account email and answer within 45 days. You may appeal a refusal by replying to our answer. We will not treat you differently for using these rights.`,
        ],
      },
      {
        heading: 'Do Not Track and opt-out signals',
        paragraphs: [
          'We do not track you across other websites or apps and do not sell or share personal information for advertising, so our service works the same whether or not your browser sends a Do Not Track or Global Privacy Control signal. No third party collects information about your activity over time across other sites through our app.',
        ],
      },
      {
        heading: 'Children',
        paragraphs: [
          `${APP_NAME} is for adults. When you open the app we may ask Apple or Google for your age range, as some state laws require. We use the answer only to keep minors out. It stays on your device and is never used for advertising. We do not knowingly collect information from anyone under 18. If you believe a minor has an account, email ${email} and we will delete it.`,
        ],
      },
      {
        heading: 'Security',
        paragraphs: [
          'Data is encrypted in transit and at rest by our hosting provider, and access rules limit who can read each record. No system is perfectly secure. If a breach affects you, we will notify you as the law requires.',
        ],
      },
      {
        heading: 'Changes and contact',
        paragraphs: [
          'If we make a material change we will ask you to review it in the app before it applies to you.',
          `${company}, ${address}. Email: ${email}.`,
        ],
      },
    ],
  };

  const guidelines: LegalDocument = {
    id: 'guidelines',
    title: 'Community Guidelines',
    intro: 'These rules keep the marketplace safe and useful. Breaking them can lead to removed content or a closed account.',
    sections: [
      {
        heading: 'Not allowed',
        bullets: [
          'Harassment, threats, hate speech, or discrimination.',
          'Nudity, sexual content, or sexual requests, including AI-generated images of real people.',
          'Fake jobs, fake reviews, impersonation, spam, or false license or insurance claims.',
          'Asking for gift cards, wire transfers, cryptocurrency, passwords, or verification codes.',
          'Illegal work or goods, weapons, drugs, or jobs involving care of children, patients or other vulnerable people.',
          'Sharing someone else’s private information, or photos of people without permission.',
          'Asking for or offering work that needs a license from someone who does not hold one.',
        ],
      },
      {
        heading: 'Report and block',
        paragraphs: [
          'Tap Report on any profile or conversation. Reports are private. Block stops a person from messaging you. We aim to review every report within 24 hours.',
          `You can also email ${email}. If you are in danger, call 911 first.`,
        ],
      },
    ],
  };

  const safety: LegalDocument = {
    id: 'safety',
    title: 'Hiring and working safely',
    intro: 'We do not run background checks or verify licenses, so take a few minutes to protect yourself.',
    sections: [
      {
        heading: 'Before you hire',
        bullets: [
          'Look up the license number on your state contractor licensing board’s website. Search for your state’s name and "contractor license lookup".',
          'Ask for a current certificate of insurance and call the insurer to confirm it.',
          'Get the scope, price, start date and payment schedule in writing. Many states require a written contract for home improvement work.',
          'Ask who is responsible for permits. Be wary of anyone who asks you to pull the permit for them or says one is not needed.',
          'For homes built before 1978, ask for the firm’s EPA lead-safe certification.',
        ],
      },
      {
        heading: 'Paying',
        bullets: [
          'Never pay the full price up front. Several states cap deposits; California’s limit is 10% or $1,000, whichever is less.',
          'Use a payment method you can trace or dispute. Avoid large cash payments.',
          'Refuse anyone who wants gift cards, wire transfers or cryptocurrency, or who sends you a check and asks for part of it back.',
          'Make the final payment only when the work is finished and you are satisfied.',
        ],
      },
      {
        heading: 'Meeting and working',
        bullets: [
          'Keep messages in the app so there is a record.',
          'Have another adult present if you can, and put valuables away.',
          'Providers: leave if a site is unsafe or is not what was described. You can end the job in the app.',
        ],
      },
      {
        heading: 'If something goes wrong',
        bullets: [
          'Danger to people or property: call 911.',
          'Poor or unfinished work: contact your state contractor board or attorney general’s consumer protection office.',
          'Scams: report them at ReportFraud.ftc.gov and use Report in the app.',
        ],
      },
    ],
  };

  return { terms, privacy, guidelines, safety };
}
