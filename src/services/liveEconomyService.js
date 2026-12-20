import { backendFetch } from './backendClient';

export function createLiveGiftIdempotencyKey() {
  return 'livegift-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14);
}

export function getLiveGiftCatalog() {
  return backendFetch('/live/gifts/catalog');
}

export function getLiveGiftWallet() {
  return backendFetch('/live/gifts/wallet');
}

export function getLiveGiftStreamFeed(streamId) {
  return backendFetch('/live/gifts/stream/' + encodeURIComponent(streamId) + '/recent');
}

export function getLiveGiftCollection() {
  return backendFetch('/live/gifts/collection');
}

export function getLiveGiftHistory(limit = 12) {
  return backendFetch('/live/gifts/history?limit=' + encodeURIComponent(String(limit)));
}

export function sendLiveGift({ streamId, recipientId, giftId, quantity = 1, idempotencyKey = createLiveGiftIdempotencyKey() }) {
  return backendFetch('/live/gifts/send', {
    method: 'POST',
    body: JSON.stringify({
      streamId,
      recipientId,
      giftId,
      quantity,
      idempotencyKey,
    }),
  });
}

export function getLiveTranslationStatus() {
  return backendFetch('/live/captions/status');
}

export function translateLiveTextSegment({ streamId, text, targetLanguage }) {
  return backendFetch('/live/captions/translate', {
    method: 'POST',
    body: JSON.stringify({ streamId, text, targetLanguage }),
  });
}

export function getCurrentLiveBattle(streamId) {
  return backendFetch('/live/battles/stream/' + encodeURIComponent(streamId) + '/current');
}

export function getLiveBattle(battleId) {
  return backendFetch('/live/battles/' + encodeURIComponent(battleId));
}

export function createLiveBattle({ streamId, opponentId, durationSeconds = 300 }) {
  return backendFetch('/live/battles', {
    method: 'POST',
    body: JSON.stringify({ streamId, opponentId, durationSeconds }),
  });
}


export function acceptLiveBattle(battleId) {
  return backendFetch('/live/battles/' + encodeURIComponent(battleId) + '/accept', { method: 'POST' });
}

export function declineLiveBattle(battleId) {
  return backendFetch('/live/battles/' + encodeURIComponent(battleId) + '/decline', { method: 'POST' });
}

export function startLiveBattle(battleId) {
  return backendFetch('/live/battles/' + encodeURIComponent(battleId) + '/start', { method: 'POST' });
}

export function finishLiveBattle(battleId) {
  return backendFetch('/live/battles/' + encodeURIComponent(battleId) + '/finish', { method: 'POST' });
}

export function getLivePurchasePackages(provider = 'paystack') {
  return backendFetch('/live/purchases/packages?provider=' + encodeURIComponent(provider));
}

export function getLiveStoreAccountBinding() {
  return backendFetch('/live/purchases/native/account-binding');
}

export function getLiveAppleStoreAccountBinding() {
  return backendFetch('/live/purchases/apple/account-binding');
}

export function verifyLiveApplePurchase({ signedTransaction }) {
  return backendFetch('/live/purchases/apple/verify', {
    method: 'POST',
    body: JSON.stringify({ signedTransaction }),
  });
}

export function verifyLiveNativePurchase({ packageId, purchaseToken }) {
  return backendFetch('/live/purchases/native/verify', {
    method: 'POST',
    body: JSON.stringify({ packageId, purchaseToken }),
  });
}

export function getLivePurchaseHistory() {
  return backendFetch('/live/purchases/history');
}

export function getLivePurchaseReceipt(purchaseId) {
  return backendFetch('/live/purchases/' + encodeURIComponent(purchaseId) + '/receipt');
}

export function initializeLivePurchase(packageId) {
  return backendFetch('/live/purchases/initialize', {
    method: 'POST',
    body: JSON.stringify({ packageId }),
  });
}

export function getLivePurchaseStatus(purchaseId) {
  return backendFetch('/live/purchases/' + encodeURIComponent(purchaseId));
}

export function getLiveCreatorEarningsSummary() {
  return backendFetch('/live/creator-earnings/summary');
}

export function getLiveCreatorEarningsHistory() {
  return backendFetch('/live/creator-earnings/history');
}

export function getLiveCreatorPayoutEligibility() {
  return backendFetch('/live/creator-payouts/eligibility');
}

export function requestLiveCreatorPayoutVerification() {
  return backendFetch('/live/creator-payouts/verification/request', { method: 'POST' });
}

export function getLiveCreatorPayoutBanks() {
  return backendFetch('/live/creator-payouts/banks');
}

export function getLiveCreatorPayoutBeneficiaries() {
  return backendFetch('/live/creator-payouts/beneficiaries');
}

export function addLiveCreatorPayoutBeneficiary({ bankCode, accountNumber }) {
  return backendFetch('/live/creator-payouts/beneficiaries', {
    method: 'POST',
    body: JSON.stringify({ bankCode, accountNumber }),
  });
}

export function disableLiveCreatorPayoutBeneficiary(beneficiaryId) {
  return backendFetch('/live/creator-payouts/beneficiaries/' + encodeURIComponent(beneficiaryId), { method: 'DELETE' });
}

export function requestLiveCreatorPayout({ beneficiaryId, amountMinor }) {
  return backendFetch('/live/creator-payouts/request', {
    method: 'POST',
    body: JSON.stringify({ beneficiaryId, amountMinor }),
  });
}

export function getLiveCreatorPayoutHistory() {
  return backendFetch('/live/creator-payouts/history');
}

export function getLiveCreatorPayoutReviewAccess() {
  return backendFetch('/live/admin/payout-review/access');
}

export function getLiveCreatorPayoutReviewQueue() {
  return backendFetch('/live/admin/payout-review/queue');
}

export function reviewLiveCreatorPayoutProfile(creatorId, decision) {
  return backendFetch('/live/admin/payout-review/' + encodeURIComponent(creatorId), {
    method: 'POST',
    body: JSON.stringify(decision),
  });
}

export function getLiveCreatorRewardPolicyAccess() {
  return backendFetch('/live/admin/reward-policy/access');
}
export function getLiveCreatorRewardRules() {
  return backendFetch('/live/admin/reward-policy/rules');
}
export function createLiveCreatorRewardRule({ creatorShareBps, clearanceHours, minimumWithdrawalMinor }) {
  return backendFetch('/live/admin/reward-policy/rules', { method: 'POST', body: JSON.stringify({ creatorShareBps, clearanceHours, minimumWithdrawalMinor }) });
}
export function activateLiveCreatorRewardRule(ruleId) {
  return backendFetch('/live/admin/reward-policy/rules/' + encodeURIComponent(ruleId) + '/activate', { method: 'POST', body: JSON.stringify({ confirmation: 'ACTIVATE_CREATOR_REWARD_RULE' }) });
}

export function getLiveCreatorRewardTiers() {
  return backendFetch('/live/admin/reward-policy/tiers');
}

export function getLiveCreatorRewardTierAudit() {
  return backendFetch('/live/admin/reward-policy/tiers/audit');
}

export function setLiveCreatorRewardTier(creatorId, { tierKey, reason, evidenceReference }) {
  return backendFetch('/live/admin/reward-policy/tiers/' + encodeURIComponent(creatorId), {
    method: 'POST',
    body: JSON.stringify({ tierKey, reason, evidenceReference }),
  });
}

export function getLiveSparkCatalogueAdminAccess() {
  return backendFetch('/live/admin/spark-catalogue/access');
}

export function getLiveSparkCatalogueAdminPackages() {
  return backendFetch('/live/admin/spark-catalogue/packages');
}
export function createLiveSparkCatalogueDraft({ provider, packageId, sparks, amountMinor, sortOrder = 0 }) {
  return backendFetch('/live/admin/spark-catalogue/packages', {
    method: 'POST',
    body: JSON.stringify({ provider, packageId, sparks, amountMinor, sortOrder }),
  });
}
export function setLiveSparkCataloguePackageActive(provider, packageId, active) {
  const action = active ? 'activate' : 'deactivate';
  const confirmation = active ? 'ACTIVATE_SPARKS_PACKAGE' : 'DEACTIVATE_SPARKS_PACKAGE';
  return backendFetch('/live/admin/spark-catalogue/packages/' + encodeURIComponent(provider) + '/'
    + encodeURIComponent(packageId) + '/' + action, {
    method: 'POST',
    body: JSON.stringify({ confirmation }),
  });
}


export function getLiveEconomyReconciliation() {
  return backendFetch('/live/admin/economy-reconciliation');
}

export function getLiveCreatorPayoutRequestReviewQueue() {
  return backendFetch('/live/admin/payout-review/payouts/queue');
}

export function reviewLiveCreatorPayoutRequest(payoutId, { decision, reason }) {
  return backendFetch('/live/admin/payout-review/payouts/' + encodeURIComponent(payoutId) + '/decision', {
    method: 'POST',
    body: JSON.stringify({ decision, reason }),
  });
}
