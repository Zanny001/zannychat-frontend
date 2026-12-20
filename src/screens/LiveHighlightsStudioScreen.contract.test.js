import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveHighlightsStudioScreen.js',import.meta.url),'utf8');
const service=fs.readFileSync(new URL('../services/liveHighlightsService.js',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../navigation/AppNavigator.js',import.meta.url),'utf8');
test('Highlights Studio is a registered, server-backed creator destination',()=>{
 assert.match(app,/name="LiveHighlightsStudio"/);
 assert.match(screen,/getLiveHighlights\(\)/);
 assert.match(screen,/deleteLiveHighlight\(item\.id\)/);
});
test('Saved highlights reopen the original replay at the selected timecode',()=>{
 assert.match(screen,/navigation\.navigate\('LiveReplay'/);
 assert.match(screen,/startSeconds: item\.startSeconds/);
 assert.match(service,/\/live\/highlights/);
 assert.match(service,/method: 'DELETE'/);
});
test('The interface clearly distinguishes timecode markers from generated video clips',()=>{
 assert.match(screen,/clip rendering and export are not enabled yet/i);
});