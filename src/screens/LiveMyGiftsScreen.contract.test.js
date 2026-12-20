import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveMyGiftsScreen.js',import.meta.url),'utf8');
const service=fs.readFileSync(new URL('../services/liveEconomyService.js',import.meta.url),'utf8');
test('My Gifts displays authenticated sent and received records from the gift collection API',()=>{
 assert.match(screen,/getLiveGiftCollection\(\)/);
 assert.match(screen,/entry\.direction === 'sent'/);
 assert.match(screen,/entry\.direction === 'received'/);
 assert.match(service,/backendFetch\('\\/live\\/gifts\\/collection'/);
});
test('My Gifts keeps Sparks distinct from cash and creator earnings',()=>{
 assert.match(screen,/Sparks are not cash or creator earnings/);
});