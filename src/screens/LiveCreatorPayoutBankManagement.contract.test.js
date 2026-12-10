import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./LiveCreatorPayoutScreen.js', import.meta.url), 'utf8');
const service = fs.readFileSync(new URL('../services/liveEconomyService.js', import.meta.url), 'utf8');

test('creators can remove a saved verified bank account through the authenticated backend', () => {
  assert.ok(service.includes("backendFetch('/live/creator-payouts/beneficiaries/' + encodeURIComponent(beneficiaryId)"));
  assert.ok(screen.includes('disableLiveCreatorPayoutBeneficiary(beneficiary.id)'));
  assert.ok(screen.includes("'Remove bank account'"));
  assert.ok(screen.includes("'Remove account'"));
  assert.ok(screen.includes('This does not reverse transfers already submitted.'));
});

test('bank removal requires confirmation and refreshes the server-owned beneficiary list', () => {
  assert.ok(screen.includes("text: 'Keep account', style: 'cancel'"));
  assert.ok(screen.includes("style: 'destructive'"));
  assert.ok(screen.includes('await load();'));
  assert.ok(screen.includes("setSelectedBeneficiaryId('')"));
  assert.ok(screen.includes('accessibilityLabel={\'Remove \' + item.bank_name'));
});

test('payout screen never exposes or retains full bank account details after verification', () => {
  assert.ok(screen.includes("setAccountNumber('')"));
  assert.ok(screen.includes('account_last4'));
  assert.ok(screen.includes('not stored by ZannyChat'));
  assert.ok(!screen.includes('account_number: accountNumber'));
});


test('creators can request payout verification review without submitting identity documents or national ID values', () => {
  assert.ok(service.includes("requestLiveCreatorPayoutVerificationReview"));
  assert.ok(service.includes("'/live/creator-payouts/verification/request'"));
  assert.ok(screen.includes("requestVerificationReview"));
  assert.ok(screen.includes("Request verification review"));
  assert.ok(screen.includes("verificationStatus === 'pending'"));
  assert.ok(screen.includes("Never submit BVN, NIN, passwords, bank credentials or identity documents"));
  assert.ok(screen.includes("authorised reviewer must verify your identity through an approved external process"));
});


test('withdrawal form validates currency precision, cleared balance and minimum before sending', () => {
  assert.ok(screen.includes('no more than two decimal places'));
  assert.ok(screen.includes('available creator earnings could not be confirmed'));
  assert.ok(screen.includes('greater than your available creator earnings'));
  assert.ok(screen.includes('below the current minimum withdrawal'));
  assert.ok(screen.includes('amountMinor > availableMinor'));
  assert.ok(screen.includes('amountMinor < eligibility.minimumWithdrawalMinor'));
});

test('payout history displays provider reference and final transfer outcome details', () => {
  assert.ok(screen.includes('Reference: {item.provider_reference}'));
  assert.ok(screen.includes('{item.failure_message}'));
  assert.ok(screen.includes('Completed: {new Date(item.completed_at).toLocaleString()}'));
});
