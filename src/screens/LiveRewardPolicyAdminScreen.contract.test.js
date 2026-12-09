import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./LiveRewardPolicyAdminScreen.js', import.meta.url), 'utf8');
const payout = fs.readFileSync(new URL('./LiveCreatorPayoutScreen.js', import.meta.url), 'utf8');
const service = fs.readFileSync(new URL('../services/liveEconomyService.js', import.meta.url), 'utf8');
const navigator = fs.readFileSync(new URL('../navigation/AppNavigator.js', import.meta.url), 'utf8');

test('reward policy controls are connected to the server-owned admin API', () => {
  assert.match(service, /getLiveCreatorRewardRules/);
  assert.match(service, /createLiveCreatorRewardRule/);
  assert.match(service, /activateLiveCreatorRewardRule/);
  assert.match(payout, /getLiveCreatorRewardPolicyAccess/);
  assert.match(payout, /canManageRewardPolicy/);
  assert.match(navigator, /name="LiveRewardPolicyAdmin"/);
});

test('policy drafts require explicit commercial inputs and remain inactive until activation', () => {
  assert.match(screen, /creatorShareBps: 7500/);
  assert.match(screen, /clearanceHours/);
  assert.match(screen, /minimumWithdrawalMinor: minimumMinor/);
  assert.match(screen, /Inactive 75% standard reward policy draft created/);
  assert.match(screen, /Save inactive 75% draft/);
});

test('activation requires a deliberate confirmation and warns that existing earnings retain their rule', () => {
  assert.match(screen, /Alert\.alert\(/);
  assert.match(screen, /Activate 75% standard creator policy/);
  assert.match(screen, /Existing earnings keep their recorded rate/);
  assert.match(service, /ACTIVATE_CREATOR_REWARD_RULE/);
});

test('admin UI does not imply that reward policy activation enables withdrawals', () => {
  assert.match(screen, /does not verify identity, reconcile Apple proceeds, enable Paystack transfers/);
});

test('creator revenue tiers are explicitly defined and managed through audited backend endpoints', () => {
  assert.match(service, /getLiveCreatorRewardTiers/);
  assert.match(service, /getLiveCreatorRewardTierAudit/);
  assert.match(service, /setLiveCreatorRewardTier/);
  assert.match(screen, /75%/);
  assert.match(screen, /77%/);
  assert.match(screen, /80%/);
  assert.match(screen, /Internal evidence reference/);
  assert.match(screen, /Tier audit trail/);
  assert.match(screen, /manual|manually/i);
});

test('creator earnings history displays the immutable tier and share snapshot', () => {
  const earnings = fs.readFileSync(new URL('./LiveCreatorEarningsScreen.js', import.meta.url), 'utf8');
  assert.match(earnings, /creator_tier_key/);
  assert.match(earnings, /creator_share_bps/);
  assert.match(earnings, /Share snapshot unavailable/);
});

test('creator reward policy activation is disabled until backend settlement readiness is true', () => {
  assert.match(screen, /activationReady/);
  assert.match(screen, /activationBlockReason/);
  assert.match(screen, /disabled=\{saving \|\| !activationReady\}/);
  assert.match(screen, /applicable tax treatment/);
});
