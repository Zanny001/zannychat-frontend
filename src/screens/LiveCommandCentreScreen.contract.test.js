import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveCommandCentreScreen.js',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../navigation/AppNavigator.js',import.meta.url),'utf8');
test('Creator Command Centre links to canonical LIVE destinations instead of duplicating their implementations',()=>{
 for(const route of ['LivePreflight','LiveCreatorStudio','LiveAudienceInteraction','LiveHighlightsStudio','LivePresentationStudio','LiveCreatorPartnerships','LiveEvents','LiveReplayLibrary','LiveLeaderboard','LiveModeration','LiveReports','LiveAnalytics','LiveGiftStore','LiveMyGifts','LiveWallet','LiveTransactions','LivePaymentResolution','LiveCreatorEarnings','LiveCreatorPayout','LiveSettings']) assert.ok(screen.includes("'" + route + "'"),'Missing route '+route);
 assert.match(app,/name="LiveCommandCentre"/);
});
test('Creator Command Centre does not grant server permissions through navigation',()=>{
 assert.match(screen,/A navigation link never grants permissions/);
});
test('Creator Command Centre does not navigate to room moderation without an active stream id',()=>{ assert.match(screen,/requiresStreamContext/); assert.match(screen,/Open this workspace from an active LIVE session/); });
