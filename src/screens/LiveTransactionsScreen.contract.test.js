import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveTransactionsScreen.js',import.meta.url),'utf8');
test('Transactions combines server purchase history and sent/received gift collection',()=>{
 assert.match(screen,/getLivePurchaseHistory\(\)/);
 assert.match(screen,/getLiveGiftCollection\(\)/);
 assert.match(screen,/getLivePurchaseReceipt\(/);
 assert.match(screen,/LivePaymentResolution/);
});
test('Transactions preserves the separation between purchases and Sparks gift activity',()=>{
 assert.match(screen,/item\.kind === 'purchase'/);
 assert.match(screen,/item\.kind === 'gift'/);
 assert.match(screen,/Sparks are not cash or creator earnings/);
});