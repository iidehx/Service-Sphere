// Builds the public website (landing page, legal documents, support and
// account deletion) into site/ from the same text the app shows.
// Runs automatically before `firebase deploy --only hosting`, and stops that
// deploy while the operator's details are missing. `--draft` builds anyway.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { APP_NAME, EFFECTIVE_DATE, legalDocuments, missingOperatorDetails, OPERATOR } from '../lib/legal.ts';

const missing = missingOperatorDetails();
if (missing.length > 0 && !process.argv.includes('--draft')) {
  console.error(`Not built: fill in OPERATOR in lib/legal.ts first (${missing.join(', ')}).`);
  process.exit(1);
}

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}/site`;

const env = existsSync(`${root}/.env`)
  ? Object.fromEntries(
      readFileSync(`${root}/.env`, 'utf8').split(/\r?\n/)
        .map((line) => line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((match) => [match[1], match[2]]),
    )
  : {};
const apiKey = env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '';
const projectId = env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '';

const escape = (text) => String(text)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const email = OPERATOR.contactEmail;
const contact = email ? `<a href="mailto:${escape(email)}">${escape(email)}</a>` : '<em>contact email not set yet</em>';

const NAV = [['/safety', 'Safety'], ['/support', 'Support'], ['/terms', 'Terms'], ['/privacy', 'Privacy']];

const page = (title, description, body, head = '') => `<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<link rel="stylesheet" href="/style.css">${head}
</head>
<body>
<header><a class="brand" href="/">${escape(APP_NAME)}</a><nav aria-label="Main">${NAV.map(([href, label]) => `<a href="${href}">${label}</a>`).join('')}</nav></header>
<main>${body}</main>
<footer>
<p>${escape(APP_NAME)} is a marketplace. Providers are independent businesses. We do not verify licenses, insurance or backgrounds.</p>
<p><a href="/guidelines">Community Guidelines</a> <a href="/delete-account">Delete account</a> ${OPERATOR.legalName ? `© ${escape(OPERATOR.legalName)}` : ''}</p>
</footer>
</body>
</html>
`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const write = (name, content) => writeFileSync(`${out}/${name}`, content);

for (const doc of Object.values(legalDocuments())) {
  const sections = doc.sections.map((section) => `<section><h2>${escape(section.heading)}</h2>${
    (section.paragraphs ?? []).map((text) => `<p>${escape(text)}</p>`).join('')}${
    section.bullets ? `<ul>${section.bullets.map((text) => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}</section>`).join('\n');
  write(`${doc.id}.html`, page(
    `${doc.title} | ${APP_NAME}`, doc.intro.slice(0, 150),
    `<h1>${escape(doc.title)}</h1><p class="muted">Effective ${EFFECTIVE_DATE}</p><p>${escape(doc.intro)}</p>${sections}`,
  ));
}

write('index.html', page(
  `${APP_NAME}: get quotes from local pros`,
  'Post a job free, compare quotes from local pros, and hire directly. No lead fees and no commission for providers.',
  `<div class="hero"><h1>Get it done by someone local</h1>
<p>Post a job free. Compare private quotes, reviews and license details. Hire directly and pay the provider yourself.</p></div>
<div class="columns">
<section><h2>Need something done?</h2><ol><li>Describe the job, your area and your budget.</li><li>Compare quotes side by side.</li><li>Choose one, message the provider, and get it done.</li></ol></section>
<section><h2>Run a service business?</h2><ol><li>List your services and license details.</li><li>Send quotes on jobs that fit your hours and distance.</li><li>Keep everything you earn. No lead fees, no commission.</li></ol></section>
</div>
<p class="muted">Cleaning, plumbing, electrical, painting, landscaping, moving help, pest control, handyman and carpentry. Available in the United States.</p>`,
));

write('support.html', page(
  `Support | ${APP_NAME}`, `How to contact ${APP_NAME}.`,
  `<h1>Support</h1><p>Email us at ${contact}. We usually answer within two business days.</p>
<h2>Report a person or message</h2><p>In the app, open their profile or the conversation and tap Report. We aim to review reports within 24 hours. If you are in danger, call 911.</p>
<h2>Problem with a job</h2><p>Your agreement is with the other person, so contact them first. You can also contact your state contractor licensing board or attorney general. See <a href="/safety">Hiring and working safely</a>.</p>
<h2>Privacy requests</h2><p>To get a copy of your information, correct it or delete it, email us from your account address, or <a href="/delete-account">delete your account</a>.</p>`,
));

const selfService = apiKey && projectId;
write('delete-account.html', page(
  `Delete your account | ${APP_NAME}`, `How to delete your ${APP_NAME} account and data.`,
  `<h1>Delete your ${escape(APP_NAME)} account</h1>
<h2>In the app</h2><p>Open Profile, tap Delete account, and confirm.</p>
${selfService ? `<h2>On this page</h2>
<p>If you no longer have the app, sign in below to delete your account now. This cannot be undone.</p>
<form id="delete-form" data-key="${escape(apiKey)}" data-project="${escape(projectId)}">
<label for="email">Account email</label><input id="email" type="email" autocomplete="username" required>
<label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required>
<label class="check"><input id="confirm" type="checkbox" required> I understand my account will be permanently deleted</label>
<button type="submit">Delete my account</button>
<p id="status" role="status" aria-live="polite"></p>
</form>` : ''}
<h2>By email</h2><p>Write to ${contact} from your account address with the subject "Delete my account".</p>
<h2>What is deleted</h2><p>Your sign-in, profile, photos, addresses, quotes, open jobs, saved items, notifications and device token, normally within a few minutes.</p>
<h2>What is kept</h2><p>Finished jobs, messages and reviews stay with the other person, with your name removed. Safety reports are kept for up to two years, and records that you accepted our terms or certified your credentials for three years. See the <a href="/privacy">Privacy Policy</a>.</p>`,
  selfService ? '\n<script src="/delete-account.js" defer></script>' : '',
));

write('delete-account.js', `'use strict';
const form = document.getElementById('delete-form');
const status = document.getElementById('status');
const post = async (url, body, token) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
};
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  status.textContent = 'Checking your sign-in…';
  let session;
  try {
    session = await post(
      'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(form.dataset.key),
      { email: form.email.value.trim(), password: form.password.value, returnSecureToken: true },
    );
  } catch {
    status.textContent = 'That email or password is not right. Please try again.';
    button.disabled = false;
    return;
  }
  try {
    status.textContent = 'Deleting your account…';
    await post('https://us-central1-' + form.dataset.project + '.cloudfunctions.net/deleteAccount', { data: {} }, session.idToken);
    form.replaceChildren(status);
    status.textContent = 'Your account has been deleted. Your data is being removed now.';
  } catch {
    status.textContent = 'We could not delete your account. Please try again, or email us.';
    button.disabled = false;
  }
});
`);

write('style.css', `:root{--bg:#f8fafc;--fg:#0f172a;--muted:#475569;--card:#fff;--line:#dde5ef;--brand:#1e3a5f;--on-brand:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#0f172a;--fg:#e2e8f0;--muted:#a8b5c7;--card:#17233a;--line:#2b3a55;--brand:#9cc2ee;--on-brand:#0f172a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header,main,footer{max-width:46rem;margin:0 auto;padding:1rem 1.25rem}header{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line)}
.brand{font-weight:700;font-size:1.15rem;text-decoration:none}nav{display:flex;flex-wrap:wrap;gap:.25rem 1rem}a{color:var(--brand)}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #d97706;outline-offset:2px}
h1{font-size:2rem;line-height:1.2;margin:1.5rem 0 .5rem}h2{font-size:1.2rem;margin:2rem 0 .4rem}li{margin:.35rem 0}.muted,footer{color:var(--muted)}footer{border-top:1px solid var(--line);margin-top:3rem;font-size:.9rem}footer a{margin-right:1rem}
.hero{padding:2.5rem 0 1rem}.hero h1{font-size:2.4rem;max-width:18ch}.hero p{font-size:1.15rem;max-width:38ch}.columns{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(16rem,1fr))}.columns section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:.25rem 1.25rem 1rem}.columns h2{margin-top:1rem}ol{padding-left:1.25rem}
form{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:1.25rem;display:grid;gap:.5rem}input:not([type=checkbox]){font:inherit;padding:.6rem .75rem;border:1px solid var(--muted);border-radius:8px;background:var(--bg);color:var(--fg);width:100%}.check{display:flex;gap:.6rem;align-items:center;margin:.5rem 0}button{font:inherit;font-weight:700;padding:.7rem 1rem;border:0;border-radius:8px;background:#b91c1c;color:#fff;cursor:pointer}button:disabled{opacity:.6}
`);
console.log(`Built site/ (${selfService ? 'self-service deletion enabled' : 'no .env found: deletion by email only'})`);
