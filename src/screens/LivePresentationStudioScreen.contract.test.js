import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LivePresentationStudioScreen.js',import.meta.url),'utf8');
const native=fs.readFileSync(new URL('./LiveStreamScreen.js',import.meta.url),'utf8');
const web=fs.readFileSync(new URL('./LiveStreamScreen.web.js',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../navigation/AppNavigator.js',import.meta.url),'utf8');
test('Presentation Studio is reachable from native and web broadcast menus only in publisher video contexts',()=>{
 assert.match(native,/onOpenPresentation\(\{ screenShareEnabled \}\)/);
 assert.match(web,/label="Presentation Studio"/);
 assert.match(app,/name="LivePresentationStudio"/);
});
test('Presentation Studio requires confirmed screen-share state and keeps iOS unavailable',()=>{
 assert.match(screen,/screenShareEnabled === true/);
 assert.match(screen,/Platform\.OS !== 'ios'/);
 assert.match(screen,/iOS presentation sharing is not enabled yet/);
});
test('Presentation Studio selects local media and does not upload private files to backend storage',()=>{
 assert.match(screen,/DocumentPicker\.getDocumentAsync/);
 assert.match(screen,/Sharing\.shareAsync/);
 assert.match(screen,/The file is selected locally/);
 assert.doesNotMatch(screen,/backendFetch|uploadToStorage|supabase\.storage/);
});