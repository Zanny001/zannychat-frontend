import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const service = fs.readFileSync(new URL('../services/liveEconomyService.js', import.meta.url), 'utf8');
const screen = fs.readFileSync(new URL('./LiveCreatorPayoutScreen.js', import.meta.url), 'utf8');

test('creator can submit a payout verification request through the authenticated backend service', () => {
  assert.match(service, /requestLiveCreatorPayoutVerification/);
  assert.match(service, /live\/creator-payouts\/verification\/request/);
  assert.match(service, /method: 'POST'/);
  assert.match(screen, /requestLiveCreatorPayoutVerification\(\)/);
  assert.match(screen, /Request verification review/);
});

test('verification request is available only for unverified or rejected profiles and reflects pending state', () => {
  assert.match(screen, /\['unverified', 'rejected'\]\.includes\(eligibility\?\.verificationStatus\)/);
  assert.match(screen, /Verification request pending/);
  assert.match(screen, /payout hold active/);
  assert.match(screen, /requestingVerification/);
});

test('creator verification request UI never collects national ID numbers or identity documents', () => {
  assert.match(screen, /Do not send BVN, NIN, passwords or identity documents/);
  assert.doesNotMatch(screen, /name=["'](?:bvn|nin|identity_document)["']/i);
});
