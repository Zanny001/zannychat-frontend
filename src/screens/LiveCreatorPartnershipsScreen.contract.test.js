import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveCreatorPartnershipsScreen.js',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../navigation/AppNavigator.js',import.meta.url),'utf8');
test('Creator Partnerships media kit uses authenticated server creator metrics',()=>{
 assert.match(screen,/backendFetch\('\\/live\\/creators\\/me\\/profile'/);
 assert.match(screen,/impact\.impact_score/);
 assert.match(screen,/impact\.total_reactions/);
 assert.match(screen,/summary\.followers/);
 assert.match(app,/name="LiveCreatorPartnerships"/);
});
test('Media kit sharing is explicit and does not invent sponsorship contracts',()=>{
 assert.match(screen,/Share\.share\(/);
 assert.match(screen,/Brand discovery, campaign negotiation, contract signing and sponsorship payouts are not enabled/);
});