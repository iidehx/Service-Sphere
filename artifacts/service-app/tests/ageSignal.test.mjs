import assert from 'node:assert/strict';
import test from 'node:test';
import { AGE_RECHECK_MS, canReuseAgeSignal, interpretAgeRange, requestAgeSignal } from '../lib/ageSignal.ts';

const store = (overrides = {}) => {
  const calls = [];
  const answer = (name, value) => async () => {
    calls.push(name);
    if (value instanceof Error) throw value;
    return value;
  };
  return {
    calls,
    isEligibleForAgeFeaturesAsync: answer('eligible', 'eligible' in overrides ? overrides.eligible : true),
    requestAgeSignalsAccessAsync: answer('access', 'access' in overrides ? overrides.access : 'SHARED'),
    requestAgeRangeAsync: answer('range', overrides.range ?? { lowerBound: 18, upperBound: null }),
  };
};

test('age ranges are read as adult, minor or unknown', () => {
  assert.equal(interpretAgeRange({ lowerBound: 18, upperBound: null }), 'adult');
  assert.equal(interpretAgeRange({ lowerBound: 21 }), 'adult');
  assert.equal(interpretAgeRange({ lowerBound: 16, upperBound: 17 }), 'minor');
  assert.equal(interpretAgeRange({ lowerBound: null, upperBound: 18 }), 'minor');
  assert.equal(interpretAgeRange({ lowerBound: 0, upperBound: 12 }), 'minor');
  assert.equal(interpretAgeRange({ lowerBound: null, upperBound: null }), 'unknown');
  assert.equal(interpretAgeRange({}), 'unknown');
});

test('iPhone users outside covered states are never prompted', async () => {
  const outside = store({ eligible: false });
  assert.equal(await requestAgeSignal('ios', outside), 'unknown');
  assert.deepEqual(outside.calls, ['eligible']);
});

test('iPhone users are asked when a law applies or Apple cannot tell', async () => {
  assert.equal(await requestAgeSignal('ios', store()), 'adult');
  assert.equal(await requestAgeSignal('ios', store({ eligible: null, range: { lowerBound: 13, upperBound: 17 } })), 'minor');
  assert.equal(await requestAgeSignal('ios', store({ eligible: new Error('offline'), range: { upperBound: 17 } })), 'minor');
});

test('Android reads the range only after the user shares it', async () => {
  assert.equal(await requestAgeSignal('android', store()), 'adult');
  assert.equal(await requestAgeSignal('android', store({ range: { lowerBound: 16, upperBound: 17 } })), 'minor');
  for (const [access, expected] of [['NOT_SHARED', 'unknown'], ['VERIFICATION_REQUIRED', 'verify'], [null, 'unknown']]) {
    const phone = store({ access });
    assert.equal(await requestAgeSignal('android', phone), expected);
    assert.deepEqual(phone.calls, ['access']);
  }
});

test('a failed or declined request never locks an adult out', async () => {
  assert.equal(await requestAgeSignal('ios', store({ range: new Error('declined') })), 'unknown');
  assert.equal(await requestAgeSignal('android', store({ access: new Error('no Play Store') })), 'unknown');
  assert.equal(await requestAgeSignal('web', store()), 'unknown');
});

test('only a recent answer that let the person in is reused', () => {
  const now = 1_800_000_000_000;
  assert.equal(canReuseAgeSignal(`adult:${now - 1000}`, now), true);
  assert.equal(canReuseAgeSignal(`unknown:${now - 1000}`, now), true);
  assert.equal(canReuseAgeSignal(`minor:${now - 1000}`, now), false);
  assert.equal(canReuseAgeSignal(`verify:${now - 1000}`, now), false);
  assert.equal(canReuseAgeSignal(`adult:${now - AGE_RECHECK_MS}`, now), false);
  assert.equal(canReuseAgeSignal(`adult:${now + 5000}`, now), false);
  assert.equal(canReuseAgeSignal('garbage', now), false);
  assert.equal(canReuseAgeSignal(null, now), false);
});
