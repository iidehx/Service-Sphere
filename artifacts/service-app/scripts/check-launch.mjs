// Lists what still blocks a public US launch. Exits 1 while anything is missing.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { missingOperatorDetails } from '../lib/legal.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => (existsSync(`${root}/${path}`) ? readFileSync(`${root}/${path}`, 'utf8') : '');
const app = JSON.parse(read('app.json')).expo;
const packages = JSON.parse(read('package.json'));
const dependencies = { ...packages.dependencies, ...packages.devDependencies };

const checks = [
  [missingOperatorDetails().length === 0, `lib/legal.ts: set OPERATOR ${missingOperatorDetails().join(', ')}`],
  [/EXPO_PUBLIC_FIREBASE_API_KEY=\S/.test(read('.env')), '.env: add the Firebase settings (see .env.example)'],
  [Boolean(app.android?.googleServicesFile), 'app.json: android.googleServicesFile is missing, so Android push notifications cannot work'],
  ['expo-age-range' in dependencies, 'Age signals: California (from Jan 1, 2027) and Texas law expect store apps to request one. Add expo-age-range with the native build'],
  [/EMAIL_VERIFICATION_REQUIRED = true/.test(read('lib/firebase.ts')), 'lib/firebase.ts: email verification is off, so anyone can sign up with an address they do not own'],
];
const open = checks.filter(([done]) => !done);
for (const [, message] of open) console.log(`TODO  ${message}`);
console.log(open.length ? `\n${open.length} item(s) left before launch.` : 'Ready: all automated launch checks pass.');
process.exitCode = open.length ? 1 : 0;
