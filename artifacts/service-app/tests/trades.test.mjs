import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  credentialsError, credentialsLabel, hireWarning, isInUnitedStates, LICENSE_REQUIRED_CATEGORIES, requiresLicense,
} from '../lib/trades.ts';
import { legalDocuments, missingOperatorDetails } from '../lib/legal.ts';

test('regulated trades need a license number and issuing state', () => {
  assert.match(credentialsError({}, ['Cleaning']), /whether you hold/);
  assert.equal(credentialsError({ licenseStatus: 'unlicensed' }, ['Cleaning', 'Handyman']), null);
  assert.match(credentialsError({ licenseStatus: 'unlicensed' }, ['Plumbing', 'Electrical']), /Plumbing and Electrical/);
  assert.match(credentialsError({ licenseStatus: 'licensed', licenseNumber: '12' }, ['Plumbing']), /license number/);
  assert.match(credentialsError({ licenseStatus: 'licensed', licenseNumber: '12345', licenseState: 'ZZ' }, []), /state/);
  assert.equal(credentialsError({ licenseStatus: 'licensed', licenseNumber: 'M-12345', licenseState: 'TX' }, ['Plumbing']), null);
});

test('credentials are labelled as self-reported and never as verified', () => {
  const label = credentialsLabel({ licenseStatus: 'licensed', licenseNumber: 'M-1', licenseState: 'TX' });
  assert.equal(label, 'TX license #M-1 (self-reported)');
  assert.equal(credentialsLabel({ licenseStatus: 'unlicensed' }), 'Not a licensed contractor');
  assert.doesNotMatch(label, /verified/i);
});

test('large unlicensed home-improvement hires carry a warning', () => {
  assert.ok(hireWarning('Handyman', 500, { licenseStatus: 'unlicensed' }));
  assert.equal(hireWarning('Handyman', 499, { licenseStatus: 'unlicensed' }), null);
  assert.equal(hireWarning('Cleaning', 5000, { licenseStatus: 'unlicensed' }), null);
  assert.equal(hireWarning('Handyman', 5000, { licenseStatus: 'licensed' }), null);
});

test('locations are limited to the United States', () => {
  for (const [lat, lng] of [[30.27, -97.74], [61.2, -149.9], [21.3, -157.86], [18.47, -66.1], [47.6, -122.3]]) {
    assert.equal(isInUnitedStates(lat, lng), true, `${lat},${lng}`);
  }
  for (const [lat, lng] of [[24.45, 54.38], [51.5, -0.12], [19.43, -99.13]]) assert.equal(isInUnitedStates(lat, lng), false);
});

test('security rules enforce the same regulated categories as the app', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const listed = rules.match(/licenseRequiredCategories\(\)\s*\{\s*return \[([^\]]*)\]/)[1];
  assert.deepEqual(listed.split(',').map((item) => item.trim().replaceAll("'", '')), [...LICENSE_REQUIRED_CATEGORIES]);
  assert.equal(requiresLicense('Cleaning'), false);
});

test('legal documents cover what app stores and US law require', () => {
  const operator = {
    legalName: 'Example LLC', contactEmail: 'help@example.test', mailingAddress: '1 Main St', governingState: 'Texas', websiteUrl: 'https://example.test',
  };
  assert.deepEqual(missingOperatorDetails(operator), []);
  const docs = legalDocuments(operator);
  const text = (doc) => JSON.stringify(doc);
  for (const doc of Object.values(docs)) assert.doesNotMatch(text(doc), /not set yet/);
  assert.match(text(docs.terms), /18 years/);
  assert.match(text(docs.terms), /do not verify/i);
  assert.match(text(docs.terms), /honest negative reviews/);
  assert.match(text(docs.privacy), /Do Not Track/);
  assert.match(text(docs.privacy), /delete/i);
});
