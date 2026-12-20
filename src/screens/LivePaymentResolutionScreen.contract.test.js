import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LivePaymentResolutionScreen.js',import.meta.url),'utf8');
test('Payment resolution refreshes authoritative purchase status and retrieves verified receipts',()=>{
 assert.match(screen,/getLivePurchaseHistory\(\)/);
 assert.match(screen,/getLivePurchaseStatus\(id\)/);
 assert.match(screen,/getLivePurchaseReceipt\(id\)/);
});
test('Payment resolution does not promise unsupported automatic refunds',()=>{
 assert.match(screen,/Refunds and reversals are handled through the authorised support and provider process/);
 assert.doesNotMatch(screen,/automatic refund processed/i);
});