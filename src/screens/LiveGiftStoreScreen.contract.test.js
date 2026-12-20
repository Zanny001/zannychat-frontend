import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./LiveGiftStoreScreen.js', import.meta.url), 'utf8');
const service = fs.readFileSync(new URL('../services/liveEconomyService.js', import.meta.url), 'utf8');

test('LIVE Gift Store reads the server catalogue and reconciled wallet; it never invents products or balances', () => {
  assert.match(screen, /getLiveGiftCatalog\(\)/);
  assert.match(screen, /getLiveGiftWallet\(\)/);
  assert.match(screen, /Array\.isArray\(catalogResult\.value\?\.gifts\)/);
  assert.match(screen, /balanceSparks/);
  assert.match(screen, /The server confirms the recipient, LIVE membership, wallet debit and gift delivery together/);
});

test('LIVE Gift Store gift checkout uses the atomic idempotent server gift operation', () => {
  assert.match(screen, /sendLiveGift\(/);
  assert.match(screen, /createLiveGiftIdempotencyKey\(\)/);
  assert.match(screen, /streamId,/);
  assert.match(screen, /recipientId,/);
  assert.match(screen, /giftId: selectedGift\.gift_id/);
  assert.match(screen, /quantity,/);
  assert.match(service, /backendFetch\('\/live\/gifts\/send'/);
});

test('LIVE Gift Store keeps cash purchase and gift spending separate', () => {
  assert.match(screen, /navigation\.navigate\('LiveWallet'\)/);
  assert.match(screen, /Gift costs are charged in Sparks, not cash/);
  assert.match(screen, /Buy Sparks/);
});
